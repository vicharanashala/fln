/**
 * MongoDB regression coverage for the Issue #754 roster search.
 *
 * The roster search contract is:
 *   - name searches match any word (including a surname) through a text index;
 *   - the displayed student identifier is searched through displayId, falling
 *     back to the legacy id field when displayId is absent;
 *   - page queries and count queries share the same filter and simple collation.
 *
 * These Atlas checks skip when MONGODB_URI is not configured.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { MongoClient } from 'mongodb';

async function tryConnect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return null;
  try {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    await client.db(process.env.MONGODB_DB_NAME || 'csfaq_triage').command({ ping: 1 });
    return client;
  } catch {
    return null;
  }
}

const client = await tryConnect();
const dbName = process.env.MONGODB_DB_NAME || 'csfaq_triage';
const students = client?.db(dbName).collection('students');

function buildRosterSearchFilter(search: string) {
  const suffix = String.fromCharCode(0xffff);
  const tokens = search.match(/[\p{L}\p{N}]+/gu) || [];
  const nameTokens = tokens.filter(token => /\p{L}/u.test(token) && !/\p{N}/u.test(token));
  const identifierTokens = tokens.filter(token => /\p{N}/u.test(token));

  if (nameTokens.length > 0) {
    const [firstNameToken] = nameTokens;
    const conditions = [
      ...nameTokens.map(token => ({
        name: {
          $regex: '(?:^|[^\\p{L}\\p{N}])' + token + '(?:$|[^\\p{L}\\p{N}])',
          $options: 'i',
        },
      })),
      ...identifierTokens.map(token => ({
        $or: [
          { displayId: { $regex: token, $options: 'i' } },
          { id: { $regex: token, $options: 'i' } },
        ],
      })),
    ];
    return {
      $text: { $search: firstNameToken },
      ...(conditions.length > 0 ? { $and: conditions } : {}),
    };
  }

  const variants = [...new Set([search, search.toUpperCase(), search.toLowerCase()])];
  return {
    $or: variants.flatMap(prefix => [
      { displayId: { $gte: prefix, $lt: prefix + suffix } },
      { id: { $gte: prefix, $lt: prefix + suffix } },
    ]),
  };
}

test('REGRESSION: surname search is supported by the student name text index', { skip: !client }, async () => {
  const indexes = await students!.indexes();
  const indexNames = new Set(indexes.map((index: any) => index.name));
  assert.ok(indexNames.has('name_text'), 'missing name_text index');

  const sample = await students!.findOne(
    { name: { $type: 'string', $regex: /\s/ } },
    { projection: { _id: 0, id: 1, name: 1 } },
  );
  assert.ok(sample?.name, 'test data must contain a student with a multi-word name');

  const words = String(sample.name).match(/[\p{L}\p{N}]+/gu) || [];
  const surnameToken = [...words].reverse().find(word => word.length >= 3);
  assert.ok(surnameToken, 'sample name must contain a searchable name token');

  const matches = await students!.find({ $text: { $search: surnameToken } })
    .project({ _id: 0, id: 1, name: 1 })
    .toArray();
  assert.ok(
    matches.some((student: any) => student.id === sample.id),
    `surname token "${surnameToken}" should return the sampled student`,
  );
});

test('REGRESSION: the visible identifier can be found when displayId is missing', { skip: !client }, async () => {
  const sample = await students!.findOne(
    { displayId: { $exists: false }, id: { $type: 'string', $ne: '' } },
    { projection: { _id: 0, id: 1 } },
  );
  assert.ok(sample?.id, 'test data must include a legacy record without displayId');

  const visibleId = String(sample.id);
  const rows = await students!.find(buildRosterSearchFilter(visibleId))
    .collation({ locale: 'simple' })
    .limit(100)
    .project({ _id: 0, id: 1 })
    .toArray();
  assert.ok(
    rows.some((student: any) => student.id === visibleId),
    'searching the displayed legacy ID must return its student record',
  );
});

test('REGRESSION: roster search plan uses indexes rather than a collection scan', { skip: !client }, async () => {
  const sample = await students!.findOne(
    { name: { $type: 'string', $regex: /\s/ } },
    { projection: { _id: 0, name: 1 } },
  );
  assert.ok(sample?.name, 'test data must contain a multi-word student name');
  const token = (String(sample.name).match(/[\p{L}\p{N}]+/gu) || []).find(word => word.length >= 3);
  assert.ok(token, 'sample name must contain a searchable token');

  const result = await students!.find(buildRosterSearchFilter(token!))
    .collation({ locale: 'simple' })
    .limit(10)
    .explain('executionStats');
  const plan = JSON.stringify(result.queryPlanner?.winningPlan || {});
  assert.ok(plan.includes('IXSCAN') || plan.includes('TEXT_MATCH'), `expected indexed text/ID search, got ${plan}`);
  assert.ok(!plan.includes('COLLSCAN'), `roster search must not COLLSCAN, got ${plan}`);
});

test('REGRESSION: page search and count use the same match filter', { skip: !client }, async () => {
  const sample = await students!.findOne(
    { displayId: { $type: 'string', $ne: '' } },
    { projection: { _id: 0, displayId: 1 } },
  );
  assert.ok(sample?.displayId, 'test data must contain a displayId');
  const query = String(sample.displayId);
  const filter = buildRosterSearchFilter(query);
  const total = await students!.countDocuments(filter, { collation: { locale: 'simple' } });
  const page = await students!.find(filter)
    .collation({ locale: 'simple' })
    .skip(0)
    .limit(10)
    .toArray();
  assert.ok(total >= page.length, 'count must be at least the size of the first page');
  assert.ok(page.length <= 10, 'page query must respect its limit');
});


test('REGRESSION: multi-word name plus an ID fragment requires every search token', { skip: !client }, async t => {
  const sample = await students!.findOne(
    { name: { $type: 'string', $regex: /\s/ }, id: { $type: 'string', $ne: '' } },
    { projection: { _id: 0, id: 1, displayId: 1, name: 1 } },
  );
  assert.ok(sample?.name && sample.id, 'test data must include a named student with an ID');

  const nameTokens = String(sample.name).match(/[\p{L}\p{N}]+/gu) || [];
  const firstNameToken = nameTokens[0];
  const lastNameToken = [...nameTokens].reverse().find(token => token.toLocaleLowerCase() !== firstNameToken?.toLocaleLowerCase());
  assert.ok(firstNameToken && lastNameToken, 'sample name must contain at least two distinct name tokens');

  const visibleId = String(sample.displayId || sample.id);
  const numericParts = visibleId.match(/\d+/g) || [];
  const idToken = numericParts.length ? numericParts[numericParts.length - 1].slice(-3) : '';
  if (!idToken) {
    t.skip('sample visible identifier does not contain a numeric fragment');
    return;
  }

  const query = firstNameToken + ' ' + lastNameToken + ' ' + idToken;
  const rows = await students!.find(buildRosterSearchFilter(query))
    .collation({ locale: 'simple' })
    .limit(100)
    .project({ _id: 0, id: 1, displayId: 1, name: 1 })
    .toArray();

  assert.ok(
    rows.some((student: any) => student.id === sample.id),
    'combined query "' + query + '" must return the sampled student',
  );
  for (const row of rows as any[]) {
    const rowName = String(row.name || '').toLocaleLowerCase();
    const rowId = [row.displayId, row.id].filter(Boolean).join(' ').toLocaleLowerCase();
    const rowNameTokens: string[] = rowName.split(/[^a-z0-9]+/i).filter(Boolean);
    assert.ok(rowNameTokens.includes(firstNameToken.toLocaleLowerCase()));
    assert.ok(rowNameTokens.includes(lastNameToken.toLocaleLowerCase()));
    assert.ok(rowId.includes(idToken.toLocaleLowerCase()));
  }
});

test.after(async () => {
  if (client) await client.close();
});
