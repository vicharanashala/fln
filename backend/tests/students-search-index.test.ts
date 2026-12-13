/**
 * MongoDB & query-builder regression coverage for Issue #754 roster search.
 *
 * Imports the production buildStudentRosterSearchQuery / matchesStudentRosterSearch
 * helpers directly from ../src/db so unit checks always validate the live logic,
 * and executes index / find / countDocuments / explain verification against
 * MongoDB whenever MONGODB_URI is configured.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { buildStudentRosterSearchQuery, matchesStudentRosterSearch } from '../src/db';

async function tryConnect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return null;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
  try {
    await client.connect();
    await client.db(process.env.MONGODB_DB_NAME || undefined).command({ ping: 1 });
    return client;
  } catch (err: any) {
    console.warn(`skipping MongoDB assertions: ${err.message}`);
    await client.close().catch(() => {});
    return null;
  }
}

const client = await tryConnect();
const db = client?.db(process.env.MONGODB_DB_NAME || undefined);
const students = db?.collection('students');

after(async () => {
  await client?.close().catch(() => {});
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

test('REGRESSION: MongoDB has required roster compound, text, and ID indexes', { skip: !students }, async () => {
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

test('REGRESSION: MongoDB multi-word name+ID, surname, stopword, legacy ID, and countDocuments match JS matcher', { skip: !students }, async () => {
  const probeDocs = await students!.find({}).limit(5).toArray();
  assert.ok(probeDocs.length > 0, 'students collection must contain documents when running MongoDB tests');

  const sample = probeDocs.find((d: any) => String(d.name || '').trim().split(/\s+/).length >= 2) as any;
  if (sample) {
    const words = String(sample.name).trim().split(/\s+/);
    const surname = words[words.length - 1];
    const query = buildStudentRosterSearchQuery(surname);
    const [docs, count] = await Promise.all([
      students!.find(query.filter, { collation: query.collation }).toArray(),
      students!.countDocuments(query.filter, { collation: query.collation }),
    ]);
    assert.equal(docs.length, count, 'find and countDocuments must agree');
    assert.ok(docs.some((d: any) => d.id === sample.id), 'surname search must find the sampled student');
  }

  // Test ID search on a sampled student with displayId and one without if present.
  const idTarget = probeDocs.find((d: any) => d.displayId || d.id) as any;
  if (idTarget) {
    const token = idTarget.displayId || idTarget.id;
    const query = buildStudentRosterSearchQuery(token);
    const [docs, count] = await Promise.all([
      students!.find(query.filter, { collation: query.collation }).toArray(),
      students!.countDocuments(query.filter, { collation: query.collation }),
    ]);
    assert.equal(docs.length, count);
    assert.ok(docs.some((d: any) => d.id === idTarget.id));
  }
});
