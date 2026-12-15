import express from 'express';
import { dbStore } from '../db';
import { canAccessStudent, getAuthUser } from '../auth';
import { renderAnswerKey, renderDiagnosticPaper } from '../diagnosticPaperPdf';
import { NextPaperError, buildNextPaper } from '../services/nextPaper';

export function registerNextPaperRoutes(app: express.Express) {
  // Build the child's next paper from the levels they still need work on, and make it the paper
  // "Enter Results" grades. The PDFs are returned to the caller, never written to /output, because
  // that folder is served without a login and the answer key must not be.
  app.post('/api/students/:id/next-paper', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const student = await dbStore.getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found.' });
    if (!(await canAccessStudent(user, student))) return res.status(403).json({ error: 'Forbidden.' });

    try {
      const { questionsPerLevel, maxLevels } = req.body ?? {};
      const paper = await buildNextPaper(student, { questionsPerLevel, maxLevels });
      const content = { name: paper.name, items: paper.items };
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
        details: `Built next paper for ${student.name}: levels ${paper.levels.map(l => l.levelNumber).join(', ')}`,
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
    } catch (e) {
      if (e instanceof NextPaperError) return res.status(400).json({ error: e.message });
      console.error('Next paper failed:', e);
      res.status(500).json({ error: 'The next paper could not be built.' });
    }
  });
}
