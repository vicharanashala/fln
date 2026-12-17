import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fln-cert-role-access-'));
fs.mkdirSync(path.join(scratchDir, 'data'), { recursive: true });
process.chdir(scratchDir);
delete process.env.MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dev-insecure-secret-change-me';

const { dbStore, UserRole } = await import('../src/db.js');
const { JWT_SECRET } = await import('../src/auth.js');
const { canViewStudentCertificate, getCertificateConceptsForClass, registerCertificationRoutes } =
  await import('../src/routes/certification.js');
await dbStore.init();

const express = (await import('express')).default;
const jwtLib = (await import('jsonwebtoken')).default;
const app = express();
app.use(express.json());
registerCertificationRoutes(app);

const server = app.listen(0, '127.0.0.1');
await new Promise<void>((resolve) => server.once('listening', () => resolve()));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Failed to start test server');
const BASE = `http://127.0.0.1:${address.port}`;
after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(scratchDir, { recursive: true, force: true });
});

const authHeader = (email: string) => ({ Authorization: `Bearer ${jwtLib.sign({ email }, JWT_SECRET, { expiresIn: '1h' })}` });

test('per-student certificate access allows teachers and volunteers', () => {
  assert.equal(canViewStudentCertificate(UserRole.TEACHER), true);
  assert.equal(canViewStudentCertificate(UserRole.VOLUNTEER), true);
});

test('per-student certificate access denies school and administrative roles', () => {
  for (const role of [
    UserRole.SCHOOL,
    UserRole.SUPERADMIN,
    UserRole.ADMIN,
    UserRole.DISTRICT_ADMIN,
    UserRole.BLOCK_ADMIN,
  ]) {
    assert.equal(canViewStudentCertificate(role), false, `expected ${role} to be denied`);
  }
});


test('certificate concept metadata uses the Balvatika core concept list and NCF mapping', async () => {
  const concepts = getCertificateConceptsForClass(0);
  const coreIds = concepts.filter((concept) => concept.core).map((concept) => concept.id).sort();

  assert.deepEqual(coreIds, ['S3.1', 'S3.2', 'S3.3', 'S3.4', 'S3.5', 'S3.7']);
  assert.equal(concepts.find((concept) => concept.id === 'S3.1')?.competency, 'Numeral representation');
  assert.equal(concepts.find((concept) => concept.id === 'S3.1')?.competencyCode, 'C-8.5');
  assert.equal(concepts.find((concept) => concept.id === 'S3.8')?.core, false);
});

test('certificate concept metadata covers Class 1 to Class 3 and rejects out-of-scope classes', async () => {

  for (const classNumber of [1, 2, 3]) {
    const concepts = getCertificateConceptsForClass(classNumber);
    assert.ok(concepts.length > 0, `expected curriculum concepts for class ${classNumber}`);
    assert.ok(concepts.every((concept) => typeof concept.id === 'string' && concept.id.length > 0));
  }

  for (const classNumber of [2, 3]) {
    const concepts = getCertificateConceptsForClass(classNumber);
    const missingCoreMappings = concepts.filter((concept) => concept.core && !concept.competencyCode).map((concept) => concept.id);
    assert.deepEqual(missingCoreMappings, [], `all Class ${classNumber} core concepts need a competency group`);
  }

  // Data handling is grouped with mathematical reasoning for certificate display.
  assert.equal(getCertificateConceptsForClass(2).find((concept) => concept.id === 'S5.15')?.competencyCode, 'C-8.13');
  assert.equal(getCertificateConceptsForClass(3).find((concept) => concept.id === 'S6.14')?.competencyCode, 'C-8.13');
  assert.throws(() => getCertificateConceptsForClass(4), RangeError);
});

test('certification HTTP routes enforce authentication, role boundaries, school isolation, and scoped student lookups', async () => {
  const users = await dbStore.getUsers();
  const students = await dbStore.getStudents();

  const teacher = users.find((u) => u.role === UserRole.TEACHER && u.schoolId)!;
  const studentInSchool = students.find((s) => s.schoolId === teacher.schoolId)!;
  const studentOutsideSchool = students.find((s) => s.schoolId !== teacher.schoolId)!;
  assert.ok(teacher && studentInSchool && studentOutsideSchool, 'seeded fixtures exist across two schools');

  const outsideTeacher = users.find((u) => u.role === UserRole.TEACHER && u.schoolId && u.schoolId !== studentInSchool.schoolId)!;
  const schoolPrincipal = users.find((u) => u.role === UserRole.SCHOOL && u.schoolId === studentInSchool.schoolId)
    ?? users.find((u) => u.role === UserRole.SCHOOL)!;
  const superadmin = users.find((u) => u.role === UserRole.SUPERADMIN)!;
  const stateAdmin = users.find((u) => u.role === UserRole.ADMIN)!;
  const assignedVolunteer = users.find(
    (u) => u.role === UserRole.VOLUNTEER && (u.assignedSchools ?? []).includes(studentInSchool.schoolId),
  );
  const unassignedVolunteer = users.find(
    (u) => u.role === UserRole.VOLUNTEER && !(u.assignedSchools ?? []).includes(studentInSchool.schoolId),
  );

  const now = '2026-03-20T00:00:00.000Z';
  await dbStore.addCertification({
    id: 'cert-role-test-own',
    studentId: studentInSchool.id,
    classNumber: 2,
    level: 65,
    status: 'active',
    issuedAt: now,
    certificateId: 'CERT-OWN-1',
    version: 1,
    createdAt: now,
    updatedAt: now,
    decisionSnapshot: {
      outcome: 'eligible',
      evaluatedAt: now,
      classNumber: 2,
      level: 65,
      metTopics: ['Numbers'],
      missingTopics: [],
      unassessedTopics: [],
    },
  });
  await dbStore.addCertification({
    id: 'cert-role-test-other',
    studentId: studentOutsideSchool.id,
    classNumber: 2,
    level: 65,
    status: 'active',
    issuedAt: now,
    certificateId: 'CERT-OTHER-1',
    version: 1,
    createdAt: now,
    updatedAt: now,
    decisionSnapshot: {
      outcome: 'eligible',
      evaluatedAt: now,
      classNumber: 2,
      level: 65,
      metTopics: ['Numbers'],
      missingTopics: [],
      unassessedTopics: [],
    },
  });

  // Unauthenticated callers are rejected across all three certificate endpoints.
  for (const url of [
    `/api/certification/concepts?classNumber=2`,
    `/api/certification/eligibility?studentId=${encodeURIComponent(studentInSchool.id)}`,
    `/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`,
  ]) {
    const res = await fetch(`${BASE}${url}`);
    assert.equal(res.status, 401, `expected 401 on anonymous ${url}`);
  }

  // Validation and missing-student responses.
  const badClassRes = await fetch(`${BASE}/api/certification/concepts?classNumber=4`, {
    headers: authHeader(teacher.email),
  });
  assert.equal(badClassRes.status, 400);

  const missingQueryRes = await fetch(`${BASE}/api/certification/eligibility`, {
    headers: authHeader(teacher.email),
  });
  assert.equal(missingQueryRes.status, 400);

  const missingStudentElig = await fetch(`${BASE}/api/certification/eligibility?studentId=nonexistent-id-840`, {
    headers: authHeader(teacher.email),
  });
  assert.equal(missingStudentElig.status, 404);

  const missingStudentCert = await fetch(`${BASE}/api/certifications?studentId=nonexistent-id-840`, {
    headers: authHeader(teacher.email),
  });
  assert.equal(missingStudentCert.status, 404);

  // Scoped lookup: per-student routes must not scan all students.
  const origGetStudents = dbStore.getStudents.bind(dbStore);
  let getStudentsCalls = 0;
  dbStore.getStudents = async () => {
    getStudentsCalls += 1;
    return origGetStudents();
  };
  try {
    const ownCertRes = await fetch(`${BASE}/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`, {
      headers: authHeader(teacher.email),
    });
    assert.equal(ownCertRes.status, 200);
    const ownCerts = await ownCertRes.json() as Array<{ studentId: string; certificateId: string }>;
    assert.ok(ownCerts.some((c) => c.certificateId === 'CERT-OWN-1'));
    assert.ok(ownCerts.every((c) => c.studentId === studentInSchool.id), 'cannot leak another student record');

    const ownEligRes = await fetch(`${BASE}/api/certification/eligibility?studentId=${encodeURIComponent(studentInSchool.id)}`, {
      headers: authHeader(teacher.email),
    });
    assert.equal(ownEligRes.status, 200);
    assert.equal(getStudentsCalls, 0, 'per-student endpoints must use getStudentById rather than scanning getStudents()');
  } finally {
    dbStore.getStudents = origGetStudents;
  }

  if (assignedVolunteer) {
    const volRes = await fetch(`${BASE}/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`, {
      headers: authHeader(assignedVolunteer.email),
    });
    assert.equal(volRes.status, 200);
  }

  // Cross-school and disallowed role isolation.
  const crossSchoolRes = await fetch(`${BASE}/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`, {
    headers: authHeader(outsideTeacher.email),
  });
  assert.equal(crossSchoolRes.status, 403);

  const crossSchoolElig = await fetch(`${BASE}/api/certification/eligibility?studentId=${encodeURIComponent(studentInSchool.id)}`, {
    headers: authHeader(outsideTeacher.email),
  });
  assert.equal(crossSchoolElig.status, 403);

  if (unassignedVolunteer) {
    const unVolRes = await fetch(`${BASE}/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`, {
      headers: authHeader(unassignedVolunteer.email),
    });
    assert.equal(unVolRes.status, 403);
  }

  for (const deniedUser of [schoolPrincipal, superadmin, stateAdmin]) {
    for (const url of [
      `/api/certifications?studentId=${encodeURIComponent(studentInSchool.id)}`,
      `/api/certification/eligibility?studentId=${encodeURIComponent(studentInSchool.id)}`,
      `/api/certification/concepts?classNumber=2`,
    ]) {
      const res = await fetch(`${BASE}${url}`, { headers: authHeader(deniedUser.email) });
      assert.equal(res.status, 403, `expected ${deniedUser.role} to be denied on ${url}`);
    }
  }
});
