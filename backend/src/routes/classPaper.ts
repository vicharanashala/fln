// A class's diagnostic paper in one go: the same short paper for every child in the class,
// each child's name, class and section printed on their own copy, one answer key for all.
// Used for Balvatika, whose papers come from the approved Template Builder templates.

import express from 'express';
import { PDFDocument } from 'pdf-lib';
import { canAccessStudent, getAuthUser } from '../auth';
import { dbStore } from '../db';
import { renderAnswerKey, renderDiagnosticPaper } from '../diagnosticPaperPdf';
import { buildClassDiagnostic } from '../services/classDiagnostic';
import { NextPaperError } from '../services/nextPaper';
import type { Student } from '../student.types';

/** Most children one class paper is made for at a time. */
export const MAX_CLASS_PAPER_CHILDREN = 300;

export function registerClassPaperRoutes(app: express.Express) {
  app.post('/api/diagnostic/class-paper', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const classGroup = typeof req.body?.classGroup === 'string' ? req.body.classGroup.trim() : '';
    const ids = req.body?.studentIds;
    if (classGroup !== 'Balvatika') {
      return res.status(400).json({ error: 'Class papers are built for Balvatika. Other classes use the class generator.' });
    }
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_CLASS_PAPER_CHILDREN || ids.some(id => typeof id !== 'string')) {
      return res.status(400).json({ error: `studentIds must be a list of 1 to ${MAX_CLASS_PAPER_CHILDREN} student ids.` });
    }

    // Only children this caller may see, and only the class asked for: a child from another school
    // or class is left out, never given the paper.
    const children: Student[] = [];
    for (const id of new Set<string>(ids)) {
      const student = await dbStore.getStudentById(id);
      if (student && student.classGroup === classGroup && (await canAccessStudent(user, student))) children.push(student);
    }
    if (children.length === 0) return res.status(404).json({ error: `No ${classGroup} children found among those listed.` });

    try {
      const paper = await buildClassDiagnostic({ id: 'class', name: classGroup, classGroup });
      const named = { name: `Diagnostic: ${classGroup}`, items: paper.items };

      // One copy per child, each with their own name on it, in one file to print.
      const combined = await PDFDocument.create();
      for (const child of children) {
        const copy = await PDFDocument.load(await renderDiagnosticPaper({
          ...named,
          child: { name: child.name, classGroup: child.classGroup, section: child.section },
        }));
        for (const page of await combined.copyPages(copy, copy.getPageIndices())) combined.addPage(page);
      }
      const keyPdf = await renderAnswerKey(named);

      for (const child of children) {
        await dbStore.assignDiagnosticPaperToStudent(child.id, paper.questions, paper.paperId);
      }
      await dbStore.addLog({
        id: 'log_' + Date.now(),
        timestamp: new Date().toISOString(),
        schoolId: children[0].schoolId,
        schoolName: 'GPS',
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        activityType: 'print',
        status: 'Success',
        details: `Built the ${classGroup} class diagnostic for ${children.length} children: levels ${paper.levels.map(l => l.levelNumber).join(', ')}`,
      });

      res.json({
        classGroup,
        childCount: children.length,
        questionCount: paper.questions.length,
        levels: paper.levels,
        shortfalls: paper.shortfalls,
        paperPdfBase64: Buffer.from(await combined.save()).toString('base64'),
        keyPdfBase64: Buffer.from(keyPdf).toString('base64'),
      });
    } catch (e) {
      if (e instanceof NextPaperError) return res.status(400).json({ error: e.message });
      console.error('Building the class paper failed:', e);
      res.status(500).json({ error: 'The class paper could not be built.' });
    }
  });
}
