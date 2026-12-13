/**
 * MongoDB & query-builder regression coverage for Issue #754 roster search.
 *
 * Imports the production buildStudentRosterSearchQuery / matchesStudentRosterSearch
 * helpers directly from ../src/db so unit checks always validate the live logic,
 * and exercises index / find / countDocuments verification against an isolated
 * per-run temporary database whenever TEST_MONGODB_URI is configured.
 * General application MONGODB_URI is never used.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Collection, Db } from 'mongodb';
import {
  assertFreshIsolatedDatabase,
  cleanupIsolatedTestDb,
  resolveIsolatedTestMongoSetup,
  TestMongoConfigError,
  validateTestMongoUri,
} from './testMongoGuard';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-search-index-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
process.env.NODE_ENV = 'test';

const mongoTarget = resolveIsolatedTestMongoSetup(process.env, 'search_idx');

const dbMod = await import('../src/db');
const { buildStudentRosterSearchQuery, connectDB, dbStore, matchesStudentRosterSearch } = dbMod;

let db: Db | null = null;
let students: Collection<any> | undefined;

if (mongoTarget.mode === 'mongodb') {
  await connectDB();
  assert.ok(dbMod.mongoClient, 'Expected active MongoClient when TEST_MONGODB_URI is configured');
  db = dbMod.mongoClient.db(mongoTarget.dbName!);
  await assertFreshIsolatedDatabase(db, mongoTarget.dbName!);
  await db.collection('students').insertMany([
    { id: 's_mt_228', displayId: '04-1-1-01-2-228', name: 'Meena Patel', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_mt_002', displayId: '04-1-1-01-2-002', name: 'Meena Kumar', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 'stu-legacy-002', name: 'Rohan Kumar', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 'PBS-1024', name: 'Kavita Devi', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_new_1', name: 'Gurleen Kaur', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_abc', displayId: 'AbC-987', name: 'Pooja Verma', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_stop', displayId: '04-1-1-01-2-099', name: 'An Sharma', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_uni', displayId: '04-1-1-01-2-097', name: 'Āarav Patel-Verma', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
    { id: 's_hi', displayId: '04-1-1-01-2-096', name: 'राम शर्मा', schoolId: 'SCH_IDX', classGroup: 'Class 2', section: 'A', levelHistory: [] },
  ]);
  await dbStore.init();
  assert.equal(dbStore.useMongo, true, 'DBStore.useMongo must be true');
  assert.ok((dbStore as any).mongoDb, 'DBStore.mongoDb must be initialized');
  assert.equal(dbStore.getDb()?.databaseName, mongoTarget.dbName);
  students = dbStore.getDb()!.collection('students');
  console.log(`[students-search-index] Exercising live DBStore.mongoDb on isolated database "${mongoTarget.dbName}"`);
}

after(async () => {
  if (mongoTarget.mode === 'mongodb') {
    await cleanupIsolatedTestDb(db, mongoTarget.dbName);
  }
  await dbMod.mongoClient?.close().catch(() => {});
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

test('SAFETY REGRESSION: students-search-index refuses unsafe MongoDB targets before any write', () => {
  const envCopy: NodeJS.ProcessEnv = { MONGODB_URI: 'mongodb+srv://prod.cluster.example/fln' };
  const target = resolveIsolatedTestMongoSetup(envCopy, 'idx_safe');
  assert.equal(target.mode, 'file');
  assert.equal(envCopy.MONGODB_URI, undefined);
  assert.throws(
    () => validateTestMongoUri('mongodb://127.0.0.1:27017/fln'),
    TestMongoConfigError,
  );
});

test('buildStudentRosterSearchQuery quotes multi-word name terms, skips stopwords for $text, and preserves legacy/prefixed IDs', () => {
  const multi = buildStudentRosterSearchQuery('Meena Patel 228');
  assert.equal(multi.filter.$text.$search, '"Meena" "Patel"');
  assert.deepEqual(multi.collation, { locale: 'simple' });
  assert.equal(multi.filter.$and.length, 3);

  const stopwordFirst = buildStudentRosterSearchQuery('An Sharma');
  assert.equal(stopwordFirst.filter.$text.$search, '"Sharma"');
  assert.equal(stopwordFirst.filter.$and.length, 2);

  const stopwordOnly = buildStudentRosterSearchQuery('An');
  assert.equal(stopwordOnly.filter.$text, undefined);
  assert.equal(stopwordOnly.filter.$and.length, 1);

  const legacyHyphen = buildStudentRosterSearchQuery('stu-legacy-002');
  assert.equal(legacyHyphen.filter.$text, undefined);
  assert.deepEqual(legacyHyphen.collation, { locale: 'en', strength: 2 });
  assert.ok(Array.isArray(legacyHyphen.filter.$or));

  const legacyUnderscore = buildStudentRosterSearchQuery('s_new_1');
  assert.equal(legacyUnderscore.filter.$text, undefined);
  assert.deepEqual(legacyUnderscore.collation, { locale: 'en', strength: 2 });

  const punctuationOnly = buildStudentRosterSearchQuery('.*');
  assert.deepEqual(punctuationOnly.filter, { id: { $in: [] } });
});

test('matchesStudentRosterSearch handles stopwords, legacy IDs without displayId, Unicode, and punctuation safely', () => {
  const sampleRoster: any[] = [
    { id: 's_mt_228', displayId: '04-1-1-01-2-228', name: 'Meena Patel' },
    { id: 's_mt_002', displayId: '04-1-1-01-2-002', name: 'Meena Kumar' },
    { id: 'stu-legacy-002', name: 'Rohan Kumar' },
    { id: 'PBS-1024', name: 'Kavita Devi' },
    { id: 's_new_1', name: 'Gurleen Kaur' },
    { id: 's_abc', displayId: 'AbC-987', name: 'Pooja Verma' },
    { id: 's_stop', displayId: '04-1-1-01-2-099', name: 'An Sharma' },
    { id: 's_uni', displayId: '04-1-1-01-2-097', name: 'Āarav Patel-Verma' },
    { id: 's_hi', displayId: '04-1-1-01-2-096', name: 'राम शर्मा' },
  ];

  const matchIds = (q: string) => sampleRoster.filter(s => matchesStudentRosterSearch(s, q)).map(s => s.id);
  assert.deepEqual(matchIds('Meena'), ['s_mt_228', 's_mt_002']);
  assert.deepEqual(matchIds('Patel'), ['s_mt_228', 's_uni']);
  assert.deepEqual(matchIds('Meena Patel'), ['s_mt_228']);
  assert.deepEqual(matchIds('Meena Patel 228'), ['s_mt_228']);
  assert.deepEqual(matchIds('Meena Kumar 002'), ['s_mt_002']);
  assert.deepEqual(matchIds('qqqzzzxxx'), []);
  assert.deepEqual(matchIds('04-1-1-01-2-228'), ['s_mt_228']);
  assert.deepEqual(matchIds('stu-legacy-002'), ['stu-legacy-002']);
  assert.deepEqual(matchIds('PBS-1024'), ['PBS-1024']);
  assert.deepEqual(matchIds('s_new_1'), ['s_new_1']);
  assert.deepEqual(matchIds('abc-987'), ['s_abc']);
  assert.deepEqual(matchIds('An Sharma'), ['s_stop']);
  assert.deepEqual(matchIds('  mEeNa   pAtEl  '), ['s_mt_228']);
  assert.deepEqual(matchIds('Meena, Patel!'), ['s_mt_228']);
  assert.deepEqual(matchIds('Āarav Patel-Verma'), ['s_uni']);
  assert.deepEqual(matchIds('राम शर्मा'), ['s_hi']);
  assert.deepEqual(matchIds('.*'), []);
});

test('REGRESSION: MongoDB has required roster compound, text, and ID indexes', { skip: mongoTarget.mode !== 'mongodb' }, async () => {
  const indexes = await students!.indexes();
  const names = new Set(indexes.map((ix: any) => ix.name));
  for (const required of [
    'school_latest_roster',
    'school_class_section_latest',
    'school_class_section_count',
    'name_text',
    'displayId_ci',
    'id_ci',
  ]) {
    assert.ok(names.has(required), `missing MongoDB index: ${required}`);
  }
});

test('REGRESSION: MongoDB multi-word name+ID, surname, stopword, legacy ID, Unicode, and countDocuments match JS matcher', { skip: mongoTarget.mode !== 'mongodb' }, async () => {
  const expectedCases: Array<[string, string[]]> = [
    ['Meena', ['s_mt_228', 's_mt_002']],
    ['Patel', ['s_mt_228', 's_uni']],
    ['Meena Patel', ['s_mt_228']],
    ['Meena Patel 228', ['s_mt_228']],
    ['Meena Kumar 002', ['s_mt_002']],
    ['qqqzzzxxx', []],
    ['04-1-1-01-2-228', ['s_mt_228']],
    ['stu-legacy-002', ['stu-legacy-002']],
    ['PBS-1024', ['PBS-1024']],
    ['s_new_1', ['s_new_1']],
    ['abc-987', ['s_abc']],
    ['An Sharma', ['s_stop']],
    ['Āarav Patel-Verma', ['s_uni']],
    ['राम शर्मा', ['s_hi']],
  ];

  const allDocs = await students!.find({}).toArray();
  for (const [q, expectedIds] of expectedCases) {
    const query = buildStudentRosterSearchQuery(q);
    const [docs, count, jsIds] = await Promise.all([
      students!.find(query.filter, { collation: query.collation }).toArray(),
      students!.countDocuments(query.filter, { collation: query.collation }),
      Promise.resolve(allDocs.filter(d => matchesStudentRosterSearch(d as any, q)).map((d: any) => d.id)),
    ]);
    const actualIds = docs.map((d: any) => d.id).sort();
    assert.equal(docs.length, count, `find and countDocuments must agree for "${q}"`);
    assert.deepEqual(actualIds, [...expectedIds].sort(), `MongoDB mismatch for "${q}"`);
    assert.deepEqual(jsIds.sort(), actualIds, `JS matcher vs MongoDB mismatch for "${q}"`);
  }
});
