import express from 'express';
import { dbStore } from '../db';
import { canAccessStudent, getAuthUser } from '../auth';
import { renderAnswerKey, renderDiagnosticPaper } from '../diagnosticPaperPdf';
import type { Student } from '../student.types';
import { buildClassDiagnostic } from '../services/classDiagnostic';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { levelTakesLayouts } from '../services/layoutTemplateGeneration';
import { NextPaperError, buildNextPaper, type NextPaper } from '../services/nextPaper';
import { pendingLevelsOf } from '../services/pendingLevels';

type AuthUser = NonNullable<ReturnType<typeof getAuthUser>>;

/**
 * Print the paper, make it the paper "Enter Results" grades, and send both PDFs to the caller.
 * The PDFs are never written to /output: that folder is served without a login and the answer
 * key must not be.
 */
async function deliver(res: express.Response, user: AuthUser, student: Student, paper: NextPaper, what: string) {
  const content = { name: paper.name, items: paper.items, child: { name: student.name, classGroup: student.classGroup, section: student.section } };
  const [paperPdf, keyPdf] = await Promise.all([renderDiagnosticPaper(content), renderAnswerKey(content)]);
  await dbStore.assignDiagnosticPaperToStudent(student.id, paper.questions, paper.paperId);
  await dbStore.addLog({
    id: 'log_' + Date.now(),
    timestamp: new Date().toISOString(),
    schoolId: student.schoolId,
    schoolName: 'GPS',
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    activityType: 'print',
    status: 'Success',
    details: `Built ${what} for ${student.name}: levels ${paper.levels.map(l => l.levelNumber).join(', ')}`,
  });
  res.json({
    studentId: student.id,
    name: paper.name,
    questionCount: paper.questions.length,
    levels: paper.levels,
    shortfalls: paper.shortfalls,
    paperPdfBase64: Buffer.from(paperPdf).toString('base64'),
    keyPdfBase64: Buffer.from(keyPdf).toString('base64'),
  });
}

const levelInfo = (levelNumber: number) => ({ levelNumber, levelName: CURRICULUM_MAPPING[levelNumber]?.levelTitle ?? `Level ${levelNumber}` });

export function registerNextPaperRoutes(app: express.Express) {
  // Where the child stands: the levels they must still clear (mandatory in the next paper), the levels
  // they have cleared, and the levels a teacher may add. No answers, no answer keys.
  app.get('/api/students/:id/assessment-state', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    const records = student.levelRecords ?? {};
    const record = (level: number) => records[String(level)];
    const pending = await pendingLevelsOf(student);
    const cleared = Object.keys(records).map(Number).filter(level => !pending.includes(level)).sort((a, b) => a - b);
    res.json({
      studentId: student.id,
      name: student.name,
      currentLevel: student.currentLevel ?? null,
      pending: pending.map(level => ({ ...levelInfo(level), attempts: record(level)?.attempts ?? 0, fails: record(level)?.fails ?? 0, covered: levelTakesLayouts(level) })),
      cleared: cleared.map(level => ({ ...levelInfo(level), attempts: record(level)!.attempts, lastAt: record(level)!.lastAt })),
      addableLevels: Object.keys(CURRICULUM_MAPPING).map(Number).filter(levelTakesLayouts).filter(level => !pending.includes(level)).sort((a, b) => a - b).map(levelInfo),
    });
  });

  const route = (what: string, build: (student: Student, body: any) => Promise<NextPaper>) =>
    async (req: express.Request, res: express.Response) => {
      const user = getAuthUser(req);
      if (!user) return res.status(401).json({ error: 'Unauthorized' });
      const student = await dbStore.getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: 'Student not found.' });
      if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });
      try {
        await deliver(res, user, student, await build(student, req.body ?? {}), what);
      } catch (e) {
        if (e instanceof NextPaperError) return res.status(400).json({ error: e.message });
        console.error(`Building the ${what} failed:`, e);
        res.status(500).json({ error: `The ${what} could not be built.` });
      }
    };

  // A short diagnostic for the child's class: a few questions, each from a different level of the class.
  app.post('/api/students/:id/class-diagnostic', route('class diagnostic', (student, body) => buildClassDiagnostic(student, body.questions)));

  // The next paper: every pending level (mandatory) plus any extra levels the teacher adds.
  app.post('/api/students/:id/next-paper', route('next paper', (student, body) =>
    buildNextPaper(student, { questionsPerLevel: body.questionsPerLevel, extraLevels: body.extraLevels })));
}
