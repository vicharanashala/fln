/**
 * Composes diagnostic papers: draws questions for chosen levels, signs them so
 * the browser can hold an unsaved paper, and checks a paper before it is saved
 * or printed. See types/diagnosticPaper.ts for why items are snapshots.
 */

import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { JWT_SECRET } from '../auth';
import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { dbStore } from '../db';
import {
  MAX_PAPER_NAME, MAX_PAPER_QUESTIONS,
  type DiagnosticPaper, type DiagnosticPaperItem, type DiagnosticPaperSummary, type PaperShortfall, type SignedPaperItem,
} from '../types/diagnosticPaper';
import { getAssessmentMode } from '../config/assessmentMode';
import { ANSWER_BLOCK_TYPES, type LayoutTemplate } from '../types/layoutTemplate';
import { resolveLayoutWithKey } from './layoutTemplateEngine';
import { levelTakesLayouts, stripPreviewMarkup } from './layoutTemplateGeneration';
import { MAX_QUESTIONS_PER_CONCEPT, resolveWorksheetContent, type ResolvedQuestion } from './worksheetContent';

/** Problems the author can fix. Routes send the messages as they are. */
export class PaperError extends Error {
  constructor(public readonly errors: string[]) { super(errors.join(' ')); }
}

// ---------------------------------------------------------------- signing

const signingKey = createHmac('sha256', JWT_SECRET).update('diagnostic-paper-item').digest();

/** JSON with sorted keys, so a round trip through a browser or MongoDB cannot change it. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
const signatureOf = (item: DiagnosticPaperItem) => createHmac('sha256', signingKey).update(canonical(item)).digest('hex');

export function signItem(item: DiagnosticPaperItem): SignedPaperItem {
  return { ...item, signature: signatureOf(item) };
}

/** The item without its signature, or null when this server did not make it exactly as it is. */
export function verifyItem(value: unknown): DiagnosticPaperItem | null {
  if (!value || typeof value !== 'object') return null;
  const { signature, ...item } = value as SignedPaperItem;
  if (typeof signature !== 'string') return null;
  const expected = Buffer.from(signatureOf(item as DiagnosticPaperItem));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? (item as DiagnosticPaperItem) : null;
}

// ---------------------------------------------------------------- drawing questions

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);

function shuffled<T>(list: T[]): T[] {
  return list.map(value => ({ value, order: Math.random() })).sort((a, b) => a.order - b.order).map(x => x.value);
}

/** Shuffled, with one question of every template before a second one of any, so a paper does not lean on one template. */
function spreadOverTemplates(questions: ResolvedQuestion[]): ResolvedQuestion[] {
  const used = new Map<string, number>();
  return shuffled(questions)
    .map(q => {
      const turn = used.get(q.templateId) ?? 0;
      used.set(q.templateId, turn + 1);
      return { q, turn };
    })
    .sort((a, b) => a.turn - b.turn)
    .map(x => x.q);
}

/** `teacherTasks`: start each level that is checked by watching the child with a task for the teacher. */
export interface DrawOptions { teacherTasks?: boolean }

/**
 * Up to `count` different questions for a level: from its approved written
 * layouts first, then from its approved question-bank templates. `taken` holds
 * the keys of questions already in the paper, and is added to.
 */
async function drawForLevel(levelNumber: number, count: number, approved: LayoutTemplate[], taken: Set<string>, opts: DrawOptions): Promise<DiagnosticPaperItem[]> {
  const level = CURRICULUM_MAPPING[levelNumber];
  const base = { conceptId: level.conceptId, levelNumber, levelName: level.levelTitle };
  const items: DiagnosticPaperItem[] = [];
  const take = (questionKey: string): boolean => {
    if (taken.has(questionKey)) return false;
    taken.add(questionKey);
    return true;
  };

  const drawFrom = (layouts: LayoutTemplate[], wanted: number) => {
    for (let i = 0; items.length < wanted && i < wanted * 40 * layouts.length; i++) {
      const template = layouts[i % layouts.length];
      let drawn: ReturnType<typeof resolveLayoutWithKey>;
      try {
        drawn = resolveLayoutWithKey(template, randomUUID(), { loadSvg: false });
      } catch {
        continue; // A layout that validated on save can still fail on a rare draw.
      }
      const questionKey = hash(['layout', drawn.questionKey]);
      if (take(questionKey)) {
        items.push({ ...base, id: randomUUID(), source: 'layout', templateId: template.id, questionKey, content: stripPreviewMarkup(drawn.layout) });
      }
    }
  };
  const teacherTasks = shuffled(approved.filter(l => l.answerFormat === 'observed'));
  // A level the curriculum checks by watching the child starts with a teacher task.
  if (opts.teacherTasks && getAssessmentMode(level.conceptId) === 'observed') drawFrom(teacherTasks, 1);
  drawFrom(shuffled(approved.filter(l => l.answerFormat !== 'observed')), count);

  if (items.length < count) {
    // Ask for as many as allowed: some may be in the paper already, and the resolver always starts at the same template.
    const { questions } = await resolveWorksheetContent([level.conceptId], MAX_QUESTIONS_PER_CONCEPT, { seed: randomUUID() });
    for (const content of spreadOverTemplates(questions)) {
      if (items.length >= count) break;
      const questionKey = hash(['bank', content.question, content.svgAsset ?? null]);
      if (take(questionKey)) items.push({ ...base, id: randomUUID(), source: 'bank', templateId: content.templateId, questionKey, content });
    }
  }
  // Some levels, such as counting aloud, can only be checked by the teacher.
  if (items.length < count) drawFrom(teacherTasks, count);
  return items;
}

/** Questions for the requested levels, in level order, and which levels could not give enough. */
export async function drawItems(
  requests: { levelNumber: number; count: number }[],
  excludeKeys: string[] = [],
  opts: DrawOptions = {},
): Promise<{ items: SignedPaperItem[]; shortfalls: PaperShortfall[] }> {
  const errors: string[] = [];
  if (requests.length === 0) errors.push('Choose at least one level.');
  const seen = new Set<number>();
  for (const { levelNumber, count } of requests) {
    if (!Number.isInteger(levelNumber) || !CURRICULUM_MAPPING[levelNumber] || !levelTakesLayouts(levelNumber)) {
      errors.push(`Level ${levelNumber} does not exist in the curriculum.`);
    }
    if (seen.has(levelNumber)) errors.push(`Level ${levelNumber} is listed twice.`);
    seen.add(levelNumber);
    if (!Number.isInteger(count) || count < 1) errors.push(`Level ${levelNumber} needs a whole number of questions, 1 or more.`);
  }
  const total = excludeKeys.length + requests.reduce((n, r) => n + r.count, 0);
  // One extra, so that a question in a full paper can still be swapped.
  if (errors.length === 0 && total > MAX_PAPER_QUESTIONS + 1) errors.push(`A paper holds at most ${MAX_PAPER_QUESTIONS} questions.`);
  if (errors.length) throw new PaperError(errors);

  // All levels at once: the database is far away, so one request after another takes a second per level.
  const approved = new Map(await Promise.all(requests.map(async ({ levelNumber }) =>
    [levelNumber, await dbStore.getApprovedLayoutTemplatesByConcept(CURRICULUM_MAPPING[levelNumber].conceptId)] as const)));

  const taken = new Set(excludeKeys);
  const items: SignedPaperItem[] = [];
  const shortfalls: PaperShortfall[] = [];
  for (const { levelNumber, count } of [...requests].sort((a, b) => a.levelNumber - b.levelNumber)) {
    const drawn = await drawForLevel(levelNumber, count, approved.get(levelNumber) ?? [], taken, opts);
    items.push(...drawn.map(signItem));
    if (drawn.length < count) {
      shortfalls.push({ levelNumber, levelName: CURRICULUM_MAPPING[levelNumber].levelTitle, requested: count, added: drawn.length });
    }
  }
  // The teacher's tasks go last, so the child's questions are numbered without gaps.
  const isTask = (i: SignedPaperItem) => i.source === 'layout' && !!i.content.teacherTask;
  return { items: [...items.filter(i => !isTask(i)), ...items.filter(isTask)], shortfalls };
}

// ---------------------------------------------------------------- checking a paper

/** The paper's name and verified items. Throws PaperError listing every problem. */
export function checkPaper(body: any, opts: { requireName: boolean }): Pick<DiagnosticPaper, 'name' | 'items'> {
  const errors: string[] = [];
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (opts.requireName && !name) errors.push('Give the paper a name.');
  if (name.length > MAX_PAPER_NAME) errors.push(`The name can be at most ${MAX_PAPER_NAME} characters.`);
  const given: unknown[] = Array.isArray(body?.items) ? body.items : [];
  if (given.length === 0) errors.push('Add at least one question.');
  if (given.length > MAX_PAPER_QUESTIONS) throw new PaperError([...errors, `A paper holds at most ${MAX_PAPER_QUESTIONS} questions.`]);

  const items: DiagnosticPaperItem[] = [];
  const firstAt = new Map<string, number>();
  given.forEach((value, i) => {
    const item = verifyItem(value);
    if (!item) {
      errors.push(`Question ${i + 1} was changed outside the builder. Remove it and add it again.`);
      return;
    }
    const earlier = firstAt.get(item.questionKey);
    if (earlier !== undefined) errors.push(`Question ${i + 1} repeats question ${earlier + 1}.`);
    else firstAt.set(item.questionKey, i);
    items.push(item);
  });
  if (errors.length) throw new PaperError(errors);
  return { name, items };
}

export function summarize(p: DiagnosticPaper): DiagnosticPaperSummary {
  return {
    id: p.id,
    name: p.name,
    questionCount: p.items.length,
    levelNumbers: [...new Set(p.items.map(i => i.levelNumber))].sort((a, b) => a - b),
    updatedAt: p.updatedAt,
  };
}

// ---------------------------------------------------------------- what the answer key says

const letter = (i: number) => String.fromCharCode(65 + i);

/** The answer as the key prints it. A choice shows its letter and its value. */
export function answerForKey(item: DiagnosticPaperItem): string {
  if (item.source === 'bank') {
    const { choices, answer } = item.content;
    if (!choices?.length) return answer;
    let at = choices.indexOf(answer);
    if (at === -1 && /^[A-D]$/i.test(answer)) at = answer.toUpperCase().charCodeAt(0) - 65;
    return at >= 0 && at < choices.length ? `${letter(at)} (${choices[at]})` : answer;
  }
  // One answer per answering block, in reading order. A choice's answer is always its letter.
  const answering = item.content.rows.flatMap(r => r.blocks).filter(b => ANSWER_BLOCK_TYPES.includes(b.type));
  return item.content.answers.map((answer, i) => {
    const block = answering[i];
    const at = answer.charCodeAt(0) - 65;
    const option = block?.type === 'mcq' ? block.options[at] : block?.type === 'pictureChoice' ? block.options[at]?.name : undefined;
    return option === undefined ? answer : `${answer} (${option})`;
  }).join(' | ');
}

export function questionText(item: DiagnosticPaperItem): string {
  return item.source === 'layout' ? item.content.plainText : item.content.question;
}
