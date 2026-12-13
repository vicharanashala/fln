import crypto from 'node:crypto';
import type { Db } from 'mongodb';

export const SAFE_TEST_DB_PREFIX = 'fln_test_';
const ALLOWED_TEST_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', 'mongo', 'mongodb']);

export class TestMongoConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TestMongoConfigError';
  }
}

export interface ValidatedTestMongoTarget {
  mode: 'mongodb' | 'file';
  sanitizedUri: string | null;
  dbName: string | null;
  hostList: string[];
}

export function validateIsolatedTestDbName(dbName: string): void {
  if (!dbName || typeof dbName !== 'string') {
    throw new TestMongoConfigError('Isolated test database name must be a non-empty string.');
  }
  if (!dbName.startsWith(SAFE_TEST_DB_PREFIX)) {
    throw new TestMongoConfigError(
      `Refusing database "${dbName}": test database names must start with "${SAFE_TEST_DB_PREFIX}".`,
    );
  }
  if (dbName.length > 63) {
    throw new TestMongoConfigError(`Database name "${dbName}" exceeds MongoDB's 63-character limit.`);
  }
  if (!/^fln_test_[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new TestMongoConfigError(`Database name "${dbName}" contains unsafe characters.`);
  }
}

export function makeIsolatedTestDbName(suiteSlug: string): string {
  const cleanSlug = suiteSlug.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'suite';
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(4).toString('hex');
  const maxSlugLen = Math.max(1, 63 - `${SAFE_TEST_DB_PREFIX}_${ts}_${process.pid}_${rand}`.length);
  const name = `${SAFE_TEST_DB_PREFIX}${cleanSlug.slice(0, maxSlugLen)}_${ts}_${process.pid}_${rand}`;
  validateIsolatedTestDbName(name);
  return name;
}

/**
 * Strictly validates a dedicated `TEST_MONGODB_URI` so tests can never attach to
 * general/shared/production clusters (Atlas SRV, non-local hosts, or non-test DB paths).
 */
export function validateTestMongoUri(rawUri: string): { sanitizedUri: string; hostList: string[] } {
  const trimmed = String(rawUri ?? '').trim();
  if (!trimmed) {
    throw new TestMongoConfigError('TEST_MONGODB_URI is empty.');
  }
  if (/^mongodb\+srv:\/\//i.test(trimmed)) {
    throw new TestMongoConfigError(
      'Refusing mongodb+srv:// in automated tests; use an isolated local or container mongod.',
    );
  }
  if (!/^mongodb:\/\//i.test(trimmed)) {
    throw new TestMongoConfigError(`Invalid MongoDB URI scheme: expected mongodb://, got "${trimmed}".`);
  }

  const afterScheme = trimmed.slice('mongodb://'.length);
  const slashIdx = afterScheme.indexOf('/');
  const queryIdx = afterScheme.indexOf('?');
  const authAndHostsEnd =
    slashIdx === -1 ? (queryIdx === -1 ? afterScheme.length : queryIdx) : slashIdx;
  const authAndHosts = afterScheme.slice(0, authAndHostsEnd);
  const atIdx = authAndHosts.lastIndexOf('@');
  const hostsRaw = atIdx === -1 ? authAndHosts : authAndHosts.slice(atIdx + 1);
  if (!hostsRaw) {
    throw new TestMongoConfigError('TEST_MONGODB_URI is missing a host.');
  }

  const hostEntries = hostsRaw.split(',').map(h => h.trim()).filter(Boolean);
  if (hostEntries.length === 0) {
    throw new TestMongoConfigError('TEST_MONGODB_URI has no valid hosts.');
  }
  const hostList: string[] = [];
  for (const entry of hostEntries) {
    const hostname = entry.startsWith('[')
      ? entry.slice(0, entry.indexOf(']') + 1).toLowerCase()
      : entry.split(':')[0].toLowerCase();
    if (!ALLOWED_TEST_HOSTS.has(hostname)) {
      throw new TestMongoConfigError(
        `Refusing non-local/shared MongoDB host "${hostname}" in automated tests (allowed: ${Array.from(ALLOWED_TEST_HOSTS).join(', ')}).`,
      );
    }
    hostList.push(hostname);
  }

  let dbPath = '';
  let querySuffix = '';
  if (slashIdx !== -1) {
    const rest = afterScheme.slice(slashIdx + 1);
    const qPos = rest.indexOf('?');
    dbPath = (qPos === -1 ? rest : rest.slice(0, qPos)).trim();
    querySuffix = qPos === -1 ? '' : rest.slice(qPos);
  } else if (queryIdx !== -1) {
    querySuffix = afterScheme.slice(queryIdx);
  }

  if (dbPath.length > 0) {
    validateIsolatedTestDbName(dbPath);
  }

  // Strip any URI database path so `MONGODB_DB_NAME` controls the unique per-run temp DB cleanly.
  const sanitizedUri = `mongodb://${authAndHosts}/${querySuffix}`;
  return { sanitizedUri, hostList };
}

/**
 * Strips general application `MONGODB_URI` / `MONGODB_DB_NAME` unconditionally and
 * resolves an isolated test target ONLY from `TEST_MONGODB_URI`.
 */
export function resolveIsolatedTestMongoSetup(
  env: NodeJS.ProcessEnv,
  suiteSlug: string,
): ValidatedTestMongoTarget {
  delete env.MONGODB_URI;
  delete env.MONGODB_DB_NAME;

  const testUri = typeof env.TEST_MONGODB_URI === 'string' ? env.TEST_MONGODB_URI.trim() : '';
  const requireMongo = env.REQUIRE_MONGODB_TESTS === '1' || env.REQUIRE_MONGODB_TESTS === 'true';

  if (!testUri) {
    if (requireMongo) {
      throw new TestMongoConfigError(
        'REQUIRE_MONGODB_TESTS is enabled, but TEST_MONGODB_URI is not set. Refusing to fall back to general MONGODB_URI or file store.',
      );
    }
    return { mode: 'file', sanitizedUri: null, dbName: null, hostList: [] };
  }

  const { sanitizedUri, hostList } = validateTestMongoUri(testUri);
  const dbName = makeIsolatedTestDbName(suiteSlug);
  env.MONGODB_URI = sanitizedUri;
  env.MONGODB_DB_NAME = dbName;

  return { mode: 'mongodb', sanitizedUri, dbName, hostList };
}

/**
 * Verifies the connected MongoDB handle points exclusively to our freshly generated,
 * empty isolated test database BEFORE any collection write, index creation, or deletion runs.
 */
export async function assertFreshIsolatedDatabase(db: Db, expectedDbName: string): Promise<void> {
  validateIsolatedTestDbName(expectedDbName);
  if (db.databaseName !== expectedDbName) {
    throw new TestMongoConfigError(
      `Connected database "${db.databaseName}" does not match expected isolated test database "${expectedDbName}".`,
    );
  }
  const existing = await db.listCollections().toArray();
  if (existing.length > 0) {
    throw new TestMongoConfigError(
      `Refusing to write to non-empty database "${db.databaseName}" (found ${existing.length} existing collection(s)).`,
    );
  }
}

/**
 * Drops ONLY the unique temporary database created for this test execution.
 */
export async function cleanupIsolatedTestDb(db: Db | null | undefined, expectedDbName: string | null): Promise<void> {
  if (!db || !expectedDbName) return;
  validateIsolatedTestDbName(expectedDbName);
  if (db.databaseName !== expectedDbName) {
    throw new TestMongoConfigError(
      `Refusing to drop database "${db.databaseName}": expected "${expectedDbName}".`,
    );
  }
  await db.dropDatabase();
}
