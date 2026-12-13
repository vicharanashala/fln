import { afterEach, describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import '../../i18n/i18n';
import i18n from 'i18next';
import { SkillCertificate } from './SkillCertificate';
import { CertificatesPanel } from './CertificatesPanel';
import {
  buildCertificateView,
  type CertificateConcept,
  type CertificateRecord,
} from '../../utils/certificateView';
import { UserRole, type Student, type User } from '../../types';
import hi from '../../i18n/locales/hi/translation.json';

const baseStudent: Student = {
  id: 'stu-c2-1',
  name: 'Aarav Sharma',
  age: 8,
  classGroup: 'Class 2',
  section: 'A',
  schoolId: 'school-1',
  currentLevel: 72,
  targetLevel: 72,
  aadharMasked: 'XXXX-XXXX-1234',
  displayId: '201',
  levelHistory: [],
  streak: 6,
};

const baseTeacher: User = {
  id: 'teacher-1',
  email: 't1@school.test',
  name: 'Meera Verma',
  role: UserRole.TEACHER,
  schoolId: 'school-1',
};

const class2Concepts: CertificateConcept[] = [
  { id: 'S5.1', title: 'Numbers up to 999', core: true, competency: 'Numeral representation', competencyCode: 'C-8.5' },
  { id: 'S5.2', title: 'Counting & Place Value', core: true, competency: 'Orders, classifies & sorts', competencyCode: 'C-8.4' },
  { id: 'S5.3', title: 'Addition of 2-digit numbers', core: true, competency: 'Addition & subtraction', competencyCode: 'C-8.6' },
  { id: 'S5.4', title: 'Subtraction of 2-digit numbers', core: true, competency: 'Addition & subtraction', competencyCode: 'C-8.6' },
  { id: 'S5.8', title: 'Multiplication Tables (2,3,4,5,10)', core: true, competency: 'Multiplication & division', competencyCode: 'C-8.7' },
  { id: 'S5.10', title: '2D and 3D Shapes', core: false, competency: 'Shapes & spatial awareness', competencyCode: 'C-8.8' },
  { id: 'S5.11', title: 'Length, Weight & Capacity', core: false, competency: 'Measurement: length, weight & capacity', competencyCode: 'C-8.9' },
  { id: 'S5.12', title: 'Clock & Calendar Reading', core: false, competency: 'Time & calendar', competencyCode: 'C-8.10' },
  { id: 'S5.13', title: 'Currency & Money', core: false, competency: 'Money', competencyCode: 'C-8.11' },
  { id: 'S5.15', title: 'Simple Data & Pictographs', core: false, competency: 'Mathematical reasoning & problem solving', competencyCode: 'C-8.13' },
];

const completeClass2Record: CertificateRecord = {
  id: 'rec-1',
  studentId: baseStudent.id,
  classNumber: 2,
  level: 72,
  status: 'active',
  certificateId: 'CERT-2026-C2-001',
  issuedAt: '2026-03-25T10:00:00.000Z',
  decisionSnapshot: {
    outcome: 'complete',
    conceptLevels: {
      'S5.1': 'Proficient',
      'S5.2': 'Progressive',
      'S5.3': 'Proficient',
      'S5.4': 'Progressive',
      'S5.8': 'Beginner',
      'S5.10': 'Proficient',
      'S5.11': 'Progressive',
      'S5.12': 'Proficient',
      'S5.13': 'Beginner',
      'S5.15': 'Proficient',
    },
    metTopics: ['Numbers', 'Operations'],
    unassessedConcepts: [],
  },
};

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('SkillCertificate & CertificatesPanel (#840)', () => {
  it('renders all 9 Class 2 competency headings and level badges in Hindi without English fallback or prohibited terms', async () => {
    await i18n.changeLanguage('hi');
    const view = buildCertificateView(completeClass2Record, class2Concepts);
    const html = renderToString(
      <I18nextProvider i18n={i18n}>
        <SkillCertificate
          student={baseStudent}
          teacherName={baseTeacher.name}
          view={view}
          isClassOne={false}
          isClassTwo={true}
          certificateRef={React.createRef<HTMLDivElement>()}
        />
      </I18nextProvider>,
    );

    const expectedHindiHeadings = [
      hi.certificate.competencies.C_8_4,
      hi.certificate.competencies.C_8_5,
      hi.certificate.competencies.C_8_6,
      hi.certificate.competencies.C_8_7,
      hi.certificate.competencies.C_8_8,
      hi.certificate.competencies.C_8_9,
      hi.certificate.competencies.C_8_10,
      hi.certificate.competencies.C_8_11,
      hi.certificate.competencies.C_8_13,
    ];
    for (const heading of expectedHindiHeadings) {
      expect(html).toContain(heading);
    }

    // Raw English headings and competency codes must not leak into rendered Hindi text.
    const visibleText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const englishHeading of [
      'Numeral representation',
      'Orders, classifies & sorts',
      'Addition & subtraction',
      'Multiplication & division',
      'Shapes & spatial awareness',
      'Measurement: length, weight & capacity',
      'Time & calendar',
      'Money',
      'Mathematical reasoning & problem solving',
      'Other',
    ]) {
      expect(visibleText).not.toContain(englishHeading);
    }
    expect(visibleText).not.toMatch(/\bC-8\.\d+\b/);
    expect(visibleText).not.toMatch(/\b(pass|passed|fail|failed|score|mark)\b/i);

    expect(html).toContain(hi.certificate.level.Beginner);
    expect(html).toContain(hi.certificate.level.Progressing);
    expect(html).toContain(hi.certificate.level.Proficient);
    expect(html).toContain(hi.certificate.skill.title);
  });

  it('renders Class 3 longest competency set in Hindi including C-8.3 Fractions', async () => {
    await i18n.changeLanguage('hi');
    const class3Concepts: CertificateConcept[] = [
      ...class2Concepts,
      { id: 'S6.12', title: 'Fractions', core: false, competency: 'Numbers & operations', competencyCode: 'C-8.3' },
    ];
    const class3Record: CertificateRecord = {
      ...completeClass2Record,
      classNumber: 3,
      decisionSnapshot: {
        outcome: 'complete',
        conceptLevels: {
          ...completeClass2Record.decisionSnapshot!.conceptLevels,
          'S6.12': 'Proficient',
        },
        unassessedConcepts: [],
      },
    };
    const view = buildCertificateView(class3Record, class3Concepts);
    const html = renderToString(
      <I18nextProvider i18n={i18n}>
        <SkillCertificate
          student={{ ...baseStudent, classGroup: 'Class 3' }}
          teacherName={baseTeacher.name}
          view={view}
          isClassOne={false}
          isClassTwo={false}
          certificateRef={React.createRef<HTMLDivElement>()}
        />
      </I18nextProvider>,
    );
    expect(view.groups).toHaveLength(10);
    expect(html).toContain(hi.certificate.competencies.C_8_3);
    expect(html).toContain(hi.certificate.concepts.S6_12);
  });

  it('hides skill certificate view for school role and keeps Weekly Recognition + legacy certificate safe when streak is undefined', async () => {
    const studentWithoutStreak = {
      ...baseStudent,
      streak: undefined as unknown as number,
    };

    const schoolAllHtml = renderToString(
      <I18nextProvider i18n={i18n}>
        <CertificatesPanel
          students={[studentWithoutStreak]}
          currentUser={{ ...baseTeacher, role: UserRole.SCHOOL }}
          variant="all"
        />
      </I18nextProvider>,
    );
    expect(schoolAllHtml).not.toContain('Print skill certificate');
    expect(schoolAllHtml).toContain('Certificate issuing is not available for this role.');

    const schoolRankedHtml = renderToString(
      <I18nextProvider i18n={i18n}>
        <CertificatesPanel
          students={[studentWithoutStreak]}
          currentUser={{ ...baseTeacher, role: UserRole.SCHOOL }}
          variant="ranked"
        />
      </I18nextProvider>,
    );
    expect(schoolRankedHtml).toContain('Certificate issuing is not available for this role.');

    const teacherRankedHtml = renderToString(
      <I18nextProvider i18n={i18n}>
        <CertificatesPanel
          students={[studentWithoutStreak]}
          currentUser={baseTeacher}
          variant="ranked"
        />
      </I18nextProvider>,
    );
    expect(teacherRankedHtml).toContain('Weekly Recognition');
    expect(teacherRankedHtml).not.toContain('Top 3 Students');
    expect(teacherRankedHtml).not.toContain('undefined days');

    await i18n.changeLanguage('hi');
    const teacherAllHiHtml = renderToString(
      <I18nextProvider i18n={i18n}>
        <CertificatesPanel
          students={[studentWithoutStreak]}
          currentUser={baseTeacher}
          variant="all"
        />
      </I18nextProvider>,
    );
    expect(teacherAllHiHtml).toContain('Weekly Recognition');
    expect(teacherAllHiHtml).toContain(hi.certificate.skill.printLegacy);
    expect(teacherAllHiHtml).toContain(hi.certificate.skill.notRecorded);
    expect(teacherAllHiHtml).not.toContain('undefined days');
  });
});
