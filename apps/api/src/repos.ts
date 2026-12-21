import { levelRows } from './levels';
import type { Attempt, ClassGroup, LadderSheet, LadderTrack, LevelCounts, LevelRow, PrintedSheet, Question, School, Student, User } from './types';

/**
 * Data access, behind interfaces so the routes never know which store is used.
 * v2 has one real store (MongoDB); the in-memory version is for tests and local demos.
 */
export interface Repos {
  users: {
    byEmail(email: string): Promise<User | undefined>;
    byId(id: string): Promise<User | undefined>;
    list(): Promise<User[]>;
    add(user: Omit<User, 'id'> & { id?: string }): Promise<User>;
    update(id: string, patch: Partial<Pick<User, 'isBanned' | 'name'>>): Promise<User | undefined>;
  };
  schools: {
    byId(id: string): Promise<School | undefined>;
    list(): Promise<School[]>;
    add(school: Omit<School, 'id'>): Promise<School>;
  };
  levels: {
    list(): Promise<LevelRow[]>;
    byNumber(levelNumber: number): Promise<LevelRow | undefined>;
  };
  questions: {
    add(question: Omit<Question, 'id'>): Promise<Question>;
    byId(id: string): Promise<Question | undefined>;
    byLevel(levelNumber: number): Promise<Question[]>;
    /** Every approved question, for coverage reports. */
    approved(): Promise<Question[]>;
    update(id: string, patch: Partial<Omit<Question, 'id'>>): Promise<Question | undefined>;
    /** How many questions each level has in each status. Levels with none are absent. */
    countsByLevel(): Promise<Record<number, LevelCounts>>;
  };
  classes: {
    byId(id: string): Promise<ClassGroup | undefined>;
    list(): Promise<ClassGroup[]>;
    add(cls: Omit<ClassGroup, 'id'>): Promise<ClassGroup>;
  };
  students: {
    byClass(classId: string): Promise<Student[]>;
    add(student: Omit<Student, 'id'>): Promise<Student>;
  };
  attempts: {
    add(attempt: Omit<Attempt, 'id'>): Promise<Attempt>;
    byClass(classId: string): Promise<Attempt[]>;
  };
  printedSheets: {
    add(sheet: Omit<PrintedSheet, 'id'>): Promise<PrintedSheet>;
    byId(id: string): Promise<PrintedSheet | undefined>;
    byClass(classId: string): Promise<PrintedSheet[]>;
  };
  /** The worksheet ladder builder: tracks of ordered worksheet pictures, each tagged with a skill. */
  ladder: {
    tracks(): Promise<LadderTrack[]>;
    addTrack(name: string): Promise<LadderTrack>;
    updateTrack(id: string, patch: Partial<Pick<LadderTrack, 'name' | 'order' | 'rank'>>): Promise<LadderTrack | undefined>;
    /** Removes the track and every sheet in it. */
    removeTrack(id: string): Promise<boolean>;
    sheets(trackId: string): Promise<LadderSheet[]>;
    /** Saves the sheet and puts it at the end of its track; undefined when the track does not exist. */
    addSheet(sheet: Omit<LadderSheet, 'id' | 'hasFull'>, full?: string): Promise<LadderSheet | undefined>;
    updateSheet(id: string, patch: Partial<Pick<LadderSheet, 'skill' | 'design'>>): Promise<LadderSheet | undefined>;
    /** The full-size page of a sheet, or null when none was stored. */
    fullImage(id: string): Promise<string | null | undefined>;
    /** Stores the full-size page; undefined when the sheet does not exist. */
    setFullImage(id: string, image: string): Promise<LadderSheet | undefined>;
    removeSheet(id: string): Promise<boolean>;
  };
}

export interface SeedData {
  users?: User[];
  schools?: School[];
  classes?: ClassGroup[];
  students?: Student[];
  attempts?: Attempt[];
  printedSheets?: PrintedSheet[];
  questions?: Question[];
}

export function memoryRepos(seed: SeedData = {}): Repos {
  const users = [...(seed.users ?? [])];
  const schools = [...(seed.schools ?? [])];
  const classes = [...(seed.classes ?? [])];
  const students = [...(seed.students ?? [])];
  const attempts = [...(seed.attempts ?? [])];
  let nextId = students.length + 1;
  let nextClassId = classes.length + 1;
  let nextAttemptId = attempts.length + 1;
  const printedSheets = [...(seed.printedSheets ?? [])];
  let nextPrintedSheetId = printedSheets.length + 1;
  const levels = levelRows();
  const questions = [...(seed.questions ?? [])];
  let nextQuestionId = questions.length + 1;
  const ladderTracks: LadderTrack[] = [];
  const ladderSheets: LadderSheet[] = [];
  const ladderFull = new Map<string, string>();
  let nextLadderId = 1;
  let nextUserId = users.length + 1;
  let nextSchoolId = schools.length + 1;
  return {
    users: {
      async byEmail(email) { return users.find(u => u.email.toLowerCase() === email.toLowerCase()); },
      async byId(id) { return users.find(u => u.id === id); },
      async list() { return [...users]; },
      async add(user) {
        const created: User = { ...user, id: user.id ?? `u_${nextUserId++}`, email: user.email.toLowerCase() };
        users.push(created);
        return created;
      },
      async update(id, patch) {
        const u = users.find(x => x.id === id);
        if (!u) return undefined;
        Object.assign(u, patch);
        return u;
      },
    },
    schools: {
      async byId(id) { return schools.find(s => s.id === id); },
      async list() { return [...schools]; },
      async add(school) {
        const created: School = { ...school, id: `sch_${nextSchoolId++}` };
        schools.push(created);
        return created;
      },
    },
    levels: {
      async list() { return levels.map(l => ({ ...l })); },
      async byNumber(n) { return levels.find(l => l.levelNumber === n); },
    },
    questions: {
      async add(q) {
        const created: Question = { ...q, id: `q_${nextQuestionId++}` };
        questions.push(created);
        return created;
      },
      async byId(id) { return questions.find(q => q.id === id); },
      async approved() { return questions.filter(q => q.status === 'approved').map(q => ({ ...q })); },
      async byLevel(n) { return questions.filter(q => q.levelNumber === n).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)); },
      async update(id, patch) {
        const q = questions.find(x => x.id === id);
        if (!q) return undefined;
        Object.assign(q, patch);
        return q;
      },
      async countsByLevel() {
        const out: Record<number, LevelCounts> = {};
        for (const q of questions) {
          out[q.levelNumber] ??= { draft: 0, approved: 0, retired: 0, writtenApproved: 0 };
          out[q.levelNumber][q.status]++;
          if (q.status === 'approved' && q.mode === 'written') out[q.levelNumber].writtenApproved++;
        }
        return out;
      },
    },
    classes: {
      async byId(id) { return classes.find(c => c.id === id); },
      async list() { return [...classes]; },
      async add(cls) {
        const created: ClassGroup = { ...cls, id: `cls_${nextClassId++}` };
        classes.push(created);
        return created;
      },
    },
    students: {
      async byClass(classId) { return students.filter(s => s.classId === classId); },
      async add(student) {
        const created: Student = { ...student, id: `stu_${nextId++}` };
        students.push(created);
        return created;
      },
    },
    attempts: {
      async add(attempt) {
        const created: Attempt = { ...attempt, id: `att_${nextAttemptId++}` };
        attempts.push(created);
        return created;
      },
      async byClass(classId) {
        return attempts.filter(a => a.classId === classId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
    },
    printedSheets: {
      async add(sheet) {
        const created: PrintedSheet = { ...sheet, studentIds: [...sheet.studentIds], id: `ps_${nextPrintedSheetId++}` };
        printedSheets.push(created);
        return created;
      },
      async byId(id) { return printedSheets.find(s => s.id === id); },
      async byClass(classId) {
        return printedSheets.filter(s => s.classId === classId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
    },
    ladder: {
      async tracks() { return sortByRank(ladderTracks.map(t => ({ ...t, order: [...t.order] }))); },
      async addTrack(name) {
        const created: LadderTrack = { id: `lt_${nextLadderId++}`, name, order: [] };
        ladderTracks.push(created);
        return { ...created };
      },
      async updateTrack(id, patch) {
        const t = ladderTracks.find(x => x.id === id);
        if (!t) return undefined;
        if (patch.name !== undefined) t.name = patch.name;
        if (patch.order !== undefined) t.order = [...patch.order];
        if (patch.rank !== undefined) t.rank = patch.rank;
        return { ...t, order: [...t.order] };
      },
      async removeTrack(id) {
        const i = ladderTracks.findIndex(x => x.id === id);
        if (i < 0) return false;
        ladderTracks.splice(i, 1);
        for (let k = ladderSheets.length - 1; k >= 0; k--) if (ladderSheets[k].trackId === id) ladderSheets.splice(k, 1);
        return true;
      },
      async sheets(trackId) { return ladderSheets.filter(s => s.trackId === trackId).map(s => ({ ...s })); },
      async addSheet(sheet, full) {
        const t = ladderTracks.find(x => x.id === sheet.trackId);
        if (!t) return undefined;
        const created: LadderSheet = { ...sheet, id: `ls_${nextLadderId++}`, ...(full ? { hasFull: true } : {}) };
        ladderSheets.push(created);
        if (full) ladderFull.set(created.id, full);
        t.order.push(created.id);
        return { ...created };
      },
      async updateSheet(id, patch) {
        const s = ladderSheets.find(x => x.id === id);
        if (!s) return undefined;
        if (patch.skill !== undefined) s.skill = patch.skill;
        if (patch.design !== undefined) s.design = patch.design;
        return { ...s };
      },
      async fullImage(id) {
        if (!ladderSheets.some(x => x.id === id)) return undefined;
        return ladderFull.get(id) ?? null;
      },
      async setFullImage(id, image) {
        const s = ladderSheets.find(x => x.id === id);
        if (!s) return undefined;
        ladderFull.set(id, image);
        s.hasFull = true;
        return { ...s };
      },
      async removeSheet(id) {
        const i = ladderSheets.findIndex(x => x.id === id);
        if (i < 0) return false;
        const [gone] = ladderSheets.splice(i, 1);
        ladderFull.delete(id);
        const t = ladderTracks.find(x => x.id === gone.trackId);
        if (t) t.order = t.order.filter(x => x !== id);
        return true;
      },
    },
  };
}

/** Tracks by rank (lowest first); tracks with no rank follow, in the order they were given (the order they were made). */
export function sortByRank<T extends { rank?: number }>(tracks: T[]): T[] {
  return tracks.map((t, i) => ({ t, i })).sort((a, b) => (a.t.rank ?? Infinity) - (b.t.rank ?? Infinity) || a.i - b.i).map(x => x.t);
}
