// Domain types: student records and student assessment history.

import type { Question } from './curriculum.types';

/** The child's history on one level: every graded paper that had a question from it. */
export interface LevelRecord {
  attempts: number;
  passes: number;
  fails: number;
  lastResult: 'passed' | 'failed';
  lastAt: string;
}

export interface Student {
  id: string;
  name: string;
  age: number;
  classGroup: string; // "Class 2" | "Class 3" | "Class 4"
  section: string;
  schoolId: string;
  teacherId?: string;
  currentLevel: number | null;
  currentSubLevel?: number | null;
  targetLevel: number | null;
  // Clean numeric ID for teacher-facing display (roster, profile, printed
  // worksheets) — see backend/src/displayId.ts. Derived from the same
  // non-sensitive state/district/block/school/class/sequence hierarchy
  // already encoded in `id`, just reformatted to be readable/printable.
  // Never used as a lookup key — `id` remains the only internal identifier.
  displayId?: string;
  levelHistory: { level: number; subLevel?: number; date: string; reason: string }[];
  assignedDiagnosticQuestions?: Question[];
  /**
   * Set when the assigned paper is a "next paper" built from the child's weak levels.
   * Lets the same-day duplicate check tell this paper's results apart from an earlier one.
   */
  assignedPaperId?: string;
  /**
   * Levels the child has missed and not yet cleared. They stay until a later graded paper has
   * every question at that level right, and they are always part of the child's next paper.
   * Absent on children graded before this existed; services/pendingLevels.ts derives it then.
   */
  pendingLevels?: number[];
  /** How the child has done on each level they were asked about, by level number. */
  levelRecords?: Record<string, LevelRecord>;
  // Extended profile — optional, filled in by the student's own school/teacher.
  // guardianContact and address are PII and are redacted for roles beyond
  // superadmin/school/teacher (§13.2 R-6).
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  guardianName?: string;
  guardianRelation?: string;
  guardianContact?: string;
  address?: string;
  bloodGroup?: string;
  disabilityStatus?: string;
  midDayMealBeneficiary?: boolean;
  busRoute?: string;
  siblingsInSchool?: string;
  teacherNotes?: string;
  streak?: number;
}

export interface TestHistoryEntry {
  id: string;
  teacherId: string;
  teacherEmail: string;
  requestType: 'diagnostic' | 'practice' | 'remedial' | 'midline' | 'endline';
  timestamp: string;
  studentCount: number;
  classId?: string;
  className?: string;
  schoolId?: string;
}
