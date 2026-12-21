export type Role = 'superadmin' | 'school' | 'teacher';
export const ROLES: readonly Role[] = ['superadmin', 'school', 'teacher'];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Required for school and teacher accounts; absent for superadmin. */
  schoolId?: string;
  passwordHash: string;
  isBanned?: boolean;
}

export interface School { id: string; name: string }


export interface ClassGroup {
  id: string;
  schoolId: string;
  /** Display name such as "Balvatika" or "Class 1". */
  className: string;
  section: string;
  teacherId: string;
}

export interface Student {
  id: string;
  schoolId: string;
  classId: string;
  name: string;
  currentLevel: number;
}

/** What the API puts in a response; never includes the password hash. */
export type PublicUser = Omit<User, 'passwordHash'>;

export interface AttemptAnswer {
  /** Question number on the sheet, 1 to 5. */
  n: number;
  /** What the child wrote (from a scan or typed by the teacher); null when marked by hand or left blank. */
  given: string | null;
  correct: boolean;
}

/** One child's paper for one concept sheet. Several attempts per child are kept; the newest counts. */
export interface Attempt {
  id: string;
  schoolId: string;
  classId: string;
  studentId: string;
  /** Level number in the legacy question bank (data/questionBank.json). NOT a level of the 109-level curriculum: the two numberings do not match. */
  bankLevel: number | null;
  /** The curriculum level, when the sheet came from approved level questions (exactly one of bankLevel and levelNumber is set). */
  levelNumber: number | null;
  /** Which five-question sheet of the level was used (0 = A, 1 = B ...). */
  set: number;
  answers: AttemptAnswer[];
  score: number;
  band: 'Emerging' | 'Developing' | 'Secure';
  source: 'marks' | 'typed' | 'scan';
  /** Set when the paper was one of a saved print (#904): it was marked against that print's frozen answer key. */
  printedSheetId?: string;
  createdAt: string;
  recordedBy: string;
}

/**
 * Saved when a worksheet is printed (#904): which sheet, for which class and children. Every child's paper carries a
 * QR code naming this record and the child, so a scan can find both by itself.
 */
export interface PrintedSheet {
  /** `ps_...`. This is what the QR code on each paper names. */
  id: string;
  schoolId: string;
  classId: string;
  /** The same sheet identity as an Attempt: exactly one of bankLevel and levelNumber is set. */
  bankLevel: number | null;
  levelNumber: number | null;
  /** Which five-question sheet of the level was printed (0 = A, 1 = B ...). */
  set: number;
  /** The sheet's title as printed, kept so the record reads without the question bank. */
  title: string;
  /**
   * What was actually printed, frozen. A level sheet is "the Nth block of five approved questions", so a question approved or retired
   * later could change what (level, set) means; the ids and the answers recorded here do not change.
   */
  questionIds: string[] | null;
  /** The right answers in question order, so a scan of this paper is marked against what was printed. */
  answerKey: string[];
  /** The children a copy was printed for, in the order printed. */
  studentIds: string[];
  createdAt: string;
  createdBy: string;
}

/** One of the curriculum levels, as stored in the `levels` collection. Filled from @fln/curriculum on every start. */
export interface LevelRow {
  levelNumber: number;
  title: string;
  conceptId: string;
  stage: number;
  ageGroup: string;
  strand: string;
  group: string;
}

export const QUESTION_MODES = ['written', 'observed'] as const;
export type QuestionMode = (typeof QUESTION_MODES)[number];
export const QUESTION_STATUSES = ['draft', 'approved', 'retired'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/**
 * A question written for one curriculum level. Only `approved` questions reach teachers, and an approved
 * question is never edited (retire it and write a new one), so a recorded result always points at the exact wording.
 */
export interface Question {
  id: string;
  levelNumber: number;
  /** Copied from the curriculum at creation so the question stays tied to its concept. */
  conceptId: string;
  mode: QuestionMode;
  /** What the child is asked, or what the teacher watches for. */
  prompt: string;
  /** The correct answer (for a circle question, the text of the correct option). */
  answer: string;
  /** Choices the child circles from; empty for write-in and observed questions. */
  options: string[];
  /** Subskills (like SK05.02) this question checks. Must belong to the level's own skills; at least one is required to approve. */
  subskillIds: string[];
  /** Optional drawing (inline SVG), shown as an image so it cannot run code. */
  svg: string | null;
  teacherNote: string | null;
  status: QuestionStatus;
  source: 'authored' | 'balvatika-review';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

/** Questions per status for one level; `writtenApproved` is what decides whether a worksheet can be printed. */
export interface LevelCounts { draft: number; approved: number; retired: number; writtenApproved: number }

/** One set of worksheets with its own order: one idea of progression (Worksheet ladder builder). */
export interface LadderTrack {
  id: string;
  name: string;
  /** Sheet ids in the order the track teaches them. */
  order: string[];
  /** Where the track sits among the tracks (0 first). Tracks without one come after, in the order they were made. */
  rank?: number;
}

/** One worksheet picture in the ladder builder. `image` is a small JPEG data URI; the full file stays with its owner and is matched by `name`. */
export interface LadderSheet {
  id: string;
  trackId: string;
  /** The original file name, so the print builder can match the sheet to the real file. */
  name: string;
  /** Skill code such as "SK 1.1"; empty until someone tags it. */
  skill: string;
  image: string;
  /** True when a full-size page is stored. The page itself is read on its own (`fullImage`), never listed. */
  hasFull?: boolean;
  /** What the sheet asks for and where its answers are; set in "Try it as a child". */
  design?: SheetDesign;
}

/** What a sheet invites the child to make. Nothing on a sheet is right or wrong: the next sheet follows from what the child made. */
export type MarkKind = 'nothing' | 'scribble' | 'dots' | 'vertical' | 'horizontal' | 'zigzag' | 'slanted' | 'loop' | 'cross' | 'shape' | 'own';
export interface SheetDesign { invites: MarkKind; note: string }
