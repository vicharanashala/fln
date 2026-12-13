import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import i18n from '../../i18n/i18n';
import { StudentFeedbackTab } from './StudentFeedbackTab';
import { StudentProfilePanel } from './StudentProfilePanel';
import { UserRole, type User, type Student } from '../../types';
import { findRestrictedParentTerms, type FeedbackReport } from '../../utils/feedbackView';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

const mockReport: FeedbackReport = {
  studentId: 'stu-1',
  studentName: 'Riya Sharma',
  classGroup: 'Class 1',
  classNumber: 1,
  schoolId: 'sch-1',
  schoolName: 'GPS Model Town',
  cycle: 'Mid-year',
  lastAssessedAt: '2026-08-10T09:30:00.000Z',
  ruleVersions: {
    writtenMastery: 'v1-provisional-2of3',
    combinationPolicy: 'provisional-observed-overrides-written-per-readinessBand',
  },
  competencies: [
    {
      competency: 'C-8.3: Numbers and operations on numbers',
      competencyCode: 'C-8.3',
      competencyName: 'Numbers and operations on numbers',
      level: 'Beginner',
      concepts: [
        {
          id: 'S4.3',
          title: 'Counting Objects to 20',
          levelNumber: 49,
          strand: 'Number Sense',
          level: 'Beginner',
          core: true,
          assessmentMode: 'both',
          evidenceSource: 'both',
          evidenceCompleteness: 'complete',
          missingEvidenceModes: [],
          evidenceConflict: true,
          writtenEvidence: { attempts: 2, correct: 2, rating: 'Proficient', ruleVersion: 'v1-provisional-2of3' },
          observedEvidence: { rating: 'Beginner', observedAt: '2026-08-10T09:30:00.000Z' },
          prerequisitesSatisfied: true,
          blockedByPrerequisites: [],
        },
        {
          id: 'S4.6',
          title: 'Single-Digit Addition',
          levelNumber: 52,
          strand: 'Number Operations',
          level: 'Proficient',
          core: true,
          assessmentMode: 'written',
          evidenceSource: 'written',
          evidenceCompleteness: 'complete',
          missingEvidenceModes: [],
          evidenceConflict: false,
          writtenEvidence: { attempts: 3, correct: 3, rating: 'Proficient', ruleVersion: 'v1-provisional-2of3' },
          observedEvidence: null,
          prerequisitesSatisfied: true,
          blockedByPrerequisites: [],
        },
      ],
    },
  ],
  strengths: ['S4.6'],
  challenges: ['S4.3'],
  suggestions: ['S4.3'],
  notYetAssessed: ['S4.8'],
  conceptCatalog: {
    'S4.3': {
      id: 'S4.3',
      title: 'Counting Objects to 20',
      levelNumber: 49,
      strand: 'Number Sense',
      competency: 'C-8.3: Numbers and operations on numbers',
      core: true,
      assessmentMode: 'both',
      prerequisiteIds: ['S3.6', 'S3.11'],
    },
    'S4.6': {
      id: 'S4.6',
      title: 'Single-Digit Addition',
      levelNumber: 52,
      strand: 'Number Operations',
      competency: 'C-8.3: Numbers and operations on numbers',
      core: true,
      assessmentMode: 'written',
      prerequisiteIds: ['S4.4', 'S3.14'],
    },
    'S4.8': {
      id: 'S4.8',
      title: '3D Shape Properties',
      levelNumber: 54,
      strand: 'Shapes & Spatial',
      competency: 'C-8.8: Shapes and spatial understanding',
      core: true,
      assessmentMode: 'observed',
      prerequisiteIds: ['S2.6', 'S3.20'],
    },
  },
};

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('StudentFeedbackTab & StudentProfilePanel integration (#846)', () => {
  it('renders loading, empty, and error states cleanly', () => {
    const loadingHtml = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialLoading={true}
        disableAutoFetch={true}
      />,
    );
    expect(loadingHtml).toContain('Loading feedback for Riya Sharma');

    const errorHtml = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialError="Feedback reports cover Balvatika through Class 3"
        disableAutoFetch={true}
      />,
    );
    expect(errorHtml).toContain('Feedback report unavailable');
    expect(errorHtml).toContain('Retry');

    const emptyReport: FeedbackReport = {
      ...mockReport,
      competencies: [],
      strengths: [],
      challenges: [],
      suggestions: [],
      notYetAssessed: ['S4.3', 'S4.6'],
    };
    const emptyHtml = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialReport={emptyReport}
        disableAutoFetch={true}
      />,
    );
    expect(emptyHtml).toContain('No completed assessments or observations recorded for this cycle yet.');
    expect(emptyHtml).toContain('Not Yet Assessed');
  });

  it('localizes cycle loading label, Hindi evidence dates, and renders displayId + section when provided', async () => {
    await i18n.changeLanguage('hi');
    const loadingHi = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialCycle="Baseline"
        initialLoading={true}
        disableAutoFetch={true}
      />,
    );
    const loadingVisible = stripHtmlTags(loadingHi);
    expect(loadingVisible).toContain('आधार रेखा');
    expect(loadingVisible).not.toContain('Baseline');

    const teacherHi = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialCycle="Mid-year"
        initialCopyMode="teacher"
        initialReport={{ ...mockReport, displayId: '201', section: 'A' }}
        disableAutoFetch={true}
      />,
    );
    const teacherVisible = stripHtmlTags(teacherHi);
    expect(teacherVisible).toMatch(/\(\s*201\s*\)/);
    expect(teacherVisible).toContain('Class 1 · A');
    expect(teacherVisible).not.toContain('Aug 2026');
    expect(teacherVisible).toContain('10 अग');
    await i18n.changeLanguage('en');
  });

  it('renders Teacher Copy with evidence sources, icons, competencies, strengths, challenges, and starting points', () => {
    const html = renderToString(
      <StudentFeedbackTab
        studentId="stu-1"
        studentName="Riya Sharma"
        studentClassGroup="Class 1"
        initialCycle="Mid-year"
        initialCopyMode="teacher"
        initialReport={mockReport}
        disableAutoFetch={true}
      />,
    );
    expect(html).toContain('Teacher Copy');
    expect(html).toContain('C-8.3: Numbers and operations on numbers');
    expect(html).toContain('Single-Digit Addition');
    expect(html).toContain('Counting Objects to 20');
    expect(html).toContain('S4.8');
    expect(html).toContain('3D Shape Properties');
    expect(html).toContain('Print A4 Report');
    expect(html).toContain('conflict');
    expect(html).toContain('🌸');
    expect(html).toContain('🌱');
  });

  it('renders Parent Copy in EN and HI with ZERO restricted assessment terms anywhere in rendered text', async () => {
    for (const lang of ['en', 'hi'] as const) {
      await i18n.changeLanguage(lang);
      const html = renderToString(
        <StudentFeedbackTab
          studentId="stu-1"
          studentName="Riya Sharma"
          studentClassGroup="Class 1"
          initialCycle="Mid-year"
          initialCopyMode="parent"
          initialReport={mockReport}
          disableAutoFetch={true}
        />,
      );

      // Extract just the rendered printable Parent Copy article
      const articleMatch = html.match(/<article[^>]*data-feedback-print-report="parent"[^>]*>([\s\S]*?)<\/article>/);
      expect(articleMatch).not.toBeNull();
      const articleText = stripHtmlTags(articleMatch![1]);
      expect(findRestrictedParentTerms(articleText)).toEqual([]);

      // Also verify the full tab container in Parent Copy mode has zero restricted words
      const fullVisibleText = stripHtmlTags(html);
      expect(findRestrictedParentTerms(fullVisibleText)).toEqual([]);

      // Verify home activity is rendered for improvement area
      expect(articleText).toContain('Counting Objects to 20');
    }
    await i18n.changeLanguage('en');
  });

  it('preserves all StudentProfilePanel tabs (Overview..Certificate) alongside Feedback and preserves certificate print CSS', async () => {
    const user: User = {
      id: 't1',
      name: 'Teacher One',
      role: UserRole.TEACHER,
      email: 'teacher@school.edu',
      schoolId: 'sch-1',
    };
    const student: Student = {
      id: 'stu-1',
      name: 'Riya Sharma',
      age: 7,
      schoolId: 'sch-1',
      classGroup: 'Class 1',
      section: 'A',
      currentLevel: 49,
      currentSubLevel: 0,
      targetLevel: 50,
      levelHistory: [],
      aadharMasked: 'XXXX-XXXX-1234',
      streak: 0,
    };

    const panelHtml = renderToString(
      <StudentProfilePanel
        students={[student]}
        schools={[{ id: 'sch-1', name: 'GPS Model Town', stateCode: 'PB', districtCode: 'RPR', blockCode: 'RPR-1', teachersCount: 3 }]}
        reportsList={[]}
        worksheetsList={[]}
        currentUser={user}
        token="tok"
        updateStudentLocally={vi.fn()}
      />,
    );

    for (const label of ['Overview', 'Academic Record', 'Personal Details', 'Activity Log', 'Certificate', 'Feedback']) {
      expect(panelHtml).toContain(label);
    }

    // Empty students state renders safely without crashing
    const emptyPanelHtml = renderToString(
      <StudentProfilePanel
        students={[]}
        schools={[]}
        reportsList={[]}
        worksheetsList={[]}
        currentUser={user}
        token="tok"
        updateStudentLocally={vi.fn()}
      />,
    );
    expect(emptyPanelHtml).toContain('No students registered yet.');

    // Verify index.css preserves A4 landscape for existing CertificatesPanel while adding feedback-portrait
    const cssPath = path.resolve(process.cwd(), 'src/index.css');
    const css = fs.readFileSync(cssPath, 'utf-8');
    expect(css).toContain('size: A4 landscape');
    expect(css).toContain('@page feedback-portrait');
    expect(css).toContain('size: A4 portrait');
    expect(css).toContain('body.printing-feedback-report');
    expect(css).not.toMatch(/html\s*,\s*body\.printing-feedback-report/);
  });
});
