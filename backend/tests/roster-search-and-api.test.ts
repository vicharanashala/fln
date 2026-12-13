import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate DB from repo files; runs against file-store by default in CI,
// and against MongoDB automatically when MONGODB_URI is provided.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-roster-search-test-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const dbMod = await import('../src/db');
const { dbStore, connectDB, UserRole, SEED_DEMO_PASSWORD_HASH } = dbMod;
const { JWT_SECRET } = await import('../src/auth');
const { registerStudentRoutes } = await import('../src/routes/students');

if (process.env.MONGODB_URI) {
  await connectDB();
}
await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;

const app = express();
app.use(express.json());
registerStudentRoutes(app);

// Seed deterministic test records into active store (MongoDB isolated DB if enabled, else temp file-store)
const mongoDb = dbStore.getDb();

const TEST_SCHOOL_A = 'TEST_SCH_A';
const TEST_SCHOOL_B = 'TEST_SCH_B';
const TEST_SCHOOL_EMPTY = 'TEST_SCH_EMPTY';

const testUsers = [
  { id: 'u_test_super', name: 'Super', email: 'test.super@fln.org', password: SEED_DEMO_PASSWORD_HASH, role: UserRole.SUPERADMIN },
  { id: 'u_test_state', name: 'PB Admin', email: 'test.state@fln.org', password: SEED_DEMO_PASSWORD_HASH, role: UserRole.ADMIN, stateCode: 'PB' },
  { id: 'u_test_teacher_a', name: 'Teacher A', email: 'test.teachera@fln.org', password: SEED_DEMO_PASSWORD_HASH, role: UserRole.TEACHER, schoolId: TEST_SCHOOL_A, stateCode: 'PB', districtCode: 'D1', blockCode: 'B1' },
  { id: 'u_test_teacher_empty', name: 'Teacher Empty', email: 'test.teacherempty@fln.org', password: SEED_DEMO_PASSWORD_HASH, role: UserRole.TEACHER, schoolId: TEST_SCHOOL_EMPTY, stateCode: 'PB', districtCode: 'D1', blockCode: 'B1' },
  { id: 'u_test_vol_a', name: 'Vol A', email: 'test.vola@fln.org', password: SEED_DEMO_PASSWORD_HASH, role: UserRole.VOLUNTEER, assignedSchools: [TEST_SCHOOL_A] },
];
const testSchools = [
  { id: TEST_SCHOOL_A, name: 'GPS A', stateCode: 'PB', districtCode: 'D1', blockCode: 'B1' },
  { id: TEST_SCHOOL_B, name: 'GPS B', stateCode: 'HR', districtCode: 'D2', blockCode: 'B2' },
  { id: TEST_SCHOOL_EMPTY, name: 'GPS Empty', stateCode: 'PB', districtCode: 'D1', blockCode: 'B1' },
];

const testStudents: any[] = [
  {
    id: 's_a_228', displayId: '04-1-1-01-2-228', name: 'Meena Patel', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 6, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: '111122220228', aadhaarTokenId: 'tok_secret_228', aadhaarIdentityId: 'id_secret_228',
    guardianContact: '9876543210', address: 'House 228',
    assignedDiagnosticQuestions: [{ question_id: 'q1', text: 'hidden question' }],
    levelHistory: [{ level: 6, date: '2026-01-01', reason: 'Baseline' }],
  },
  {
    id: 's_a_002', displayId: '04-1-1-01-2-002', name: 'Meena Kumar', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 5, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-0002', guardianContact: '9876543211', address: 'House 2',
    levelHistory: [{ level: 5, date: '2026-01-01', reason: 'Baseline' }],
  },
  {
    id: 'stu-legacy-002', name: 'Rohan Kumar', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 4, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-1002', levelHistory: [{ level: 5, date: '2026-01-01', reason: 'Baseline' }, { level: 4, date: '2026-02-01', reason: 'Midline' }],
  },
  {
    id: 'PBS-1024', name: 'Kavita Devi', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 3, currentSubLevel: 1, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-1024', levelHistory: [],
  },
  {
    id: 's_new_1', name: 'Gurleen Kaur', age: 8,
    classGroup: 'Class 3', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 3, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-1001', levelHistory: null,
  },
  {
    id: 's_a_mixed', displayId: 'AbC-987', name: 'Pooja Verma', age: 8,
    classGroup: 'Class 3', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 2, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-1987', levelHistory: [],
  },
  {
    id: 's_a_stopword', displayId: '04-1-1-01-2-099', name: 'An Sharma', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 2, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-0099', levelHistory: [],
  },
  {
    id: 's_a_single_stop', displayId: '04-1-1-01-2-098', name: 'A Kumar', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 2, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-0098', levelHistory: [],
  },
  {
    id: 's_a_unicode', displayId: '04-1-1-01-2-097', name: 'Āarav Patel-Verma', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 4, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-0097', levelHistory: [],
  },
  {
    id: 's_a_hindi', displayId: '04-1-1-01-2-096', name: 'राम शर्मा', age: 8,
    classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_A, currentLevel: 4, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: 'XXXX-XXXX-0096', levelHistory: [],
  },
];
// Add 76 more Patel + remaining to make 290 total in TEST_SCHOOL_A (77 Patel in School A)
for (let i = 1; i <= 75; i++) {
  testStudents.push({
    id: `s_a_patel_${i}`, displayId: `04-1-1-01-2-${String(300 + i).padStart(3, '0')}`,
    name: `Aarav${i} Patel`, age: 8, classGroup: i <= 60 ? 'Class 2' : 'Class 3', section: 'A',
    schoolId: TEST_SCHOOL_A, currentLevel: 5, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: `XXXX-XXXX-${String(3100 + i)}`, levelHistory: [{ level: 5, date: '2026-01-01', reason: 'Baseline' }],
  });
}
while (testStudents.length < 290) {
  const n = testStudents.length + 1;
  testStudents.push({
    id: `s_a_gen_${n}`, displayId: `04-1-1-01-2-${String(400 + n).padStart(3, '0')}`,
    name: `Student${n} Rao`, age: 8, classGroup: n <= 250 ? 'Class 2' : 'Class 3', section: 'A',
    schoolId: TEST_SCHOOL_A, currentLevel: 2, currentSubLevel: 0, targetLevel: 8,
    aadharMasked: `XXXX-XXXX-${String(4000 + n)}`, levelHistory: [],
  });
}
// Out-of-scope school B student with colliding name/ID token
testStudents.push({
  id: 's_b_meena', displayId: '09-1-1-01-2-228', name: 'Meena Patel', age: 8,
  classGroup: 'Class 2', section: 'A', schoolId: TEST_SCHOOL_B, currentLevel: 7, currentSubLevel: 0, targetLevel: 8,
  aadharMasked: 'XXXX-XXXX-9228', guardianContact: '9111111111', address: 'Outside Address', levelHistory: [],
});

if (mongoDb) {
  await mongoDb.collection('users').deleteMany({});
  await mongoDb.collection('schools').deleteMany({});
  await mongoDb.collection('students').deleteMany({});
  await mongoDb.collection('users').insertMany(testUsers);
  await mongoDb.collection('schools').insertMany(testSchools);
  await mongoDb.collection('students').insertMany(testStudents);
  await dbStore.init();
} else {
  const internal = (dbStore as any).data;
  internal.users = testUsers;
  internal.schools = testSchools;
  internal.students = testStudents;
}

const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', () => resolve()));
const addr = server.address();
if (!addr || typeof addr === 'string') throw new Error('Failed to start HTTP server');
const BASE = `http://127.0.0.1:${addr.port}`;

const tokenFor = (email: string) => `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}`;
const requestJson = async (url: string, email?: string) => {
  const headers: Record<string, string> = email ? { Authorization: tokenFor(email) } : {};
  const res = await fetch(`${BASE}${url}`, { headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, total: res.headers.get('X-Total-Count'), body };
};

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>(r => server.close(() => r()));
  await dbMod.mongoClient?.close().catch(() => {});
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

test('authentication, cross-school rejection, and PII redaction on /api/students', async () => {
  assert.equal((await requestJson('/api/students')).status, 401);
  assert.equal((await requestJson('/api/students/summary')).status, 401);
  assert.equal((await requestJson(`/api/students?schoolId=${TEST_SCHOOL_B}`, 'test.teachera@fln.org')).status, 403);
  assert.equal((await requestJson('/api/students?all=1', 'test.super@fln.org')).status, 400);

  const teacherRes = await requestJson('/api/students?limit=200&q=Meena+Patel+228', 'test.teachera@fln.org');
  assert.equal(teacherRes.status, 200);
  assert.equal(teacherRes.body.length, 1);
  const row = teacherRes.body[0];
  assert.equal(row.guardianContact, '9876543210');
  assert.equal(row.address, 'House 228');
  assert.equal(row.aadharMasked, 'XXXX-XXXX-0228');
  assert.equal(row.aadhaarTokenId, undefined);
  assert.equal(row.aadhaarIdentityId, undefined);
  assert.equal(row.assignedDiagnosticQuestions, undefined);

  const volRes = await requestJson('/api/students?limit=200&q=Meena+Patel+228', 'test.vola@fln.org');
  assert.equal(volRes.status, 200);
  assert.equal(volRes.body[0].guardianContact, undefined);
  assert.equal(volRes.body[0].address, undefined);

  const stateRes = await requestJson('/api/students?limit=200&q=Meena+Patel', 'test.state@fln.org');
  assert.equal(stateRes.status, 200);
  assert.equal(stateRes.body.length, 1);
  assert.equal(stateRes.body[0].schoolId, TEST_SCHOOL_A);
  assert.equal(stateRes.body[0].guardianContact, undefined);
  assert.equal(stateRes.body[0].address, undefined);
});

test('multi-word search, surname search, legacy/visible IDs, stopwords, Unicode, and punctuation parity', async () => {
  const cases: Array<[string, string[]]> = [
    ['Meena', ['s_a_228', 's_a_002']],
    ['Patel', ['s_a_228', 's_a_unicode', ...Array.from({ length: 75 }, (_, i) => `s_a_patel_${i + 1}`)]],
    ['Meena Patel', ['s_a_228']],
    ['Meena Patel 228', ['s_a_228']],
    ['Meena Kumar 002', ['s_a_002']],
    ['qqqzzzxxx', []],
    ['04-1-1-01-2-228', ['s_a_228']],
    ['stu-legacy-002', ['stu-legacy-002']],
    ['PBS-1024', ['PBS-1024']],
    ['pbs-1024', ['PBS-1024']],
    ['s_new_1', ['s_new_1']],
    ['abc-987', ['s_a_mixed']],
    ['An Sharma', ['s_a_stopword']],
    ['Sharma An', ['s_a_stopword']],
    ['A Kumar', ['s_a_single_stop']],
    ['  mEeNa   pAtEl  ', ['s_a_228']],
    ['Meena, Patel!', ['s_a_228']],
    ['Āarav Patel-Verma', ['s_a_unicode']],
    ['राम शर्मा', ['s_a_hindi']],
    ['.*', []],
  ];

  for (const [q, expectedIds] of cases) {
    const res = await requestJson(`/api/students?limit=200&q=${encodeURIComponent(q)}`, 'test.teachera@fln.org');
    assert.equal(res.status, 200, `query ${q} status`);
    const actualIds = res.body.map((s: any) => s.id).sort();
    assert.deepEqual(actualIds, [...expectedIds].sort(), `mismatch for query "${q}"`);
    assert.equal(Number(res.total), expectedIds.length, `X-Total-Count mismatch for "${q}"`);
  }
});

test('pagination across 290 students, clamping invalid limits/offsets, and /api/students/summary metrics', async () => {
  const p1 = await requestJson('/api/students?limit=200&offset=0&sort=latest', 'test.teachera@fln.org');
  const p2 = await requestJson('/api/students?limit=200&offset=200&sort=latest', 'test.teachera@fln.org');
  assert.equal(p1.body.length, 200);
  assert.equal(p2.body.length, 90);
  assert.equal(Number(p1.total), 290);
  const allIds = new Set([...p1.body, ...p2.body].map((s: any) => s.id));
  assert.equal(allIds.size, 290, 'multi-page 290-row fetch must return 290 unique students with no gaps or duplicates');

  const negOffset = await requestJson('/api/students?limit=10&offset=-5', 'test.teachera@fln.org');
  assert.equal(negOffset.status, 200);
  assert.equal(negOffset.body.length, 10);

  const clamped = await requestJson('/api/students?limit=50000', 'test.teachera@fln.org');
  assert.equal(clamped.status, 200);
  assert.equal(clamped.body.length, 290);

  const summaryTeacher = await requestJson('/api/students/summary', 'test.teachera@fln.org');
  assert.equal(summaryTeacher.status, 200);
  assert.equal(summaryTeacher.body.totals.students, 290);
  assert.equal(summaryTeacher.body.byClass['Class 2'].regressed, 1);

  const summaryEmpty = await requestJson('/api/students/summary', 'test.teacherempty@fln.org');
  assert.equal(summaryEmpty.status, 200);
  assert.equal(summaryEmpty.body.totals.students, 0);
});
