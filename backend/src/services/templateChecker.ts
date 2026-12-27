// Checks a question for the faults a teacher or child would run into, before it is printed.
//
// The checks are rules on what the child actually sees (the wording, the answer and the
// instruction, after the template has been turned into a question), not on how the template
// was authored: the same template can make a good question one draw and a wrong one the next.
//
// Two kinds of finding:
//   error   the question is broken (stars where pictures should be, an answer that does not
//           match the instruction, no answer). It should not be printed.
//   review  it may be fine, but a person should look (the wording does not mention what the
//           level is about, it is very long). The rules are keyword rules, so a "review" is
//           a question to a human, never a verdict.

import { CURRICULUM_MAPPING } from '../config/curriculumMap';
import { dbStore } from '../db';
import type { QuestionTemplate } from '../curriculum.types';
import type { LayoutTemplate } from '../types/layoutTemplate';
import { resolveLayoutWithKey } from './layoutTemplateEngine';
import { renderTemplateQuestion } from './questionTemplateRenderer';

export type Severity = 'error' | 'review';

export interface Issue {
  code: string;
  severity: Severity;
  message: string;
}

/** A question as the child meets it. */
export interface CheckedQuestion {
  text: string;
  answer: string;
  choices?: string[];
  /** True when the paper draws pictures for this question. */
  hasPicture: boolean;
}

/** Longest question, in words, that a young child can be expected to hold in mind. */
export const MAX_QUESTION_WORDS = 35;

interface SkillRule {
  /** Matches the level title this rule is for. */
  level: RegExp;
  /** What the question should mention, in a few words, for the message. */
  about: string;
  /** At least one of these should appear in the question. */
  evidence: RegExp;
}

// What a question at a level should talk about. The words are deliberately generous: a wrong
// "review" costs a person a glance, a missed mismatch puts the wrong skill on a child's paper.
const SKILL_RULES: SkillRule[] = [
  { level: /shares? objects equally|equal sharing|^division as equal/i, about: 'sharing or equal groups', evidence: /\b(shar\w*|equal\w*|each|among|between|divid\w*|fair\w*|same number|split)\b/i },
  { level: /\bdraws?\b|freehand/i, about: 'drawing', evidence: /\b(draw\w*|sketch\w*|copy|trace)\b/i },
  { level: /\btraces?\b/i, about: 'tracing', evidence: /\b(trac\w*|draw\w*|copy|outline)\b/i },
  { level: /pattern|repeating/i, about: 'a pattern', evidence: /\b(pattern\w*|next|continue\w*|complet\w*|comes|repeat\w*|rule|missing|create|make)\b/i },
  { level: /seriation/i, about: 'putting things in order by size', evidence: /\b(long\w*|short\w*|tall\w*|big\w*|small\w*|heav\w*|light\w*|order|arrang\w*|size|length|weight|first|last|biggest|smallest|largest|put)\b/i },
  { level: /classification/i, about: 'sorting or grouping', evidence: /\b(group\w*|sort\w*|belong\w*|same|different|odd|kind|alike|together|category|colou?r|shape|which)\b/i },
  { level: /compar(e|ison|ative)|quantity comparison/i, about: 'comparing', evidence: /\b(more|less|fewer|greater|smaller|larger|bigger|longer|shorter|heavier|lighter|same|equal|compar\w*|most|least|taller|biggest|smallest|than)\b|[<>]/i },
  { level: /combines? groups|addition/i, about: 'adding', evidence: /\b(add\w*|plus|more|altogether|total|in all|combin\w*|together|gets?|sum|and)\b|\+/i },
  { level: /takes? away|subtraction/i, about: 'taking away', evidence: /\b(take\w*|away|left|remain\w*|fewer|subtract\w*|minus|gives?|gave|eats?|ate|lost|flew|goes?)\b|[-−–]/i },
  { level: /sequencing|number names|rote verbal/i, about: 'what comes next or in order', evidence: /\b(next|before|after|comes|missing|order|sequence|between|count\w*|say)\b/i },
  { level: /ordinal/i, about: 'positions (1st, 2nd, ...)', evidence: /\b(\d+(st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|position|line|queue)\b/i },
  { level: /days of the week|calendar/i, about: 'days, weeks or months', evidence: /\b(day|days|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|today|tomorrow|yesterday|date|calendar)\b/i },
  { level: /shape|solids|faces|3d|2d/i, about: 'shapes', evidence: /\b(shape\w*|circle\w*|square\w*|triangle\w*|rectangle\w*|sides?|corners?|match\w*|same|solid\w*|cube\w*|ball|sphere\w*|cone\w*|cylinder\w*|flat|faces?|round|curved|edges?)\b/i },
  { level: /spatial/i, about: 'where things are', evidence: /\b(inside|outside|above|below|under|over|left|right|near|far|behind|front|top|bottom|between|beside|next to|on|in|up|down)\b/i },
  { level: /currency|money/i, about: 'money', evidence: /\b(rupee\w*|coins?|notes?|money|price\w*|cost\w*|pay\w*|buy\w*|change|paise|rs)\b|₹/i },
  { level: /\bzero\b/i, about: 'zero (none)', evidence: /\b(zero|none|nothing|no|empty|left|0)\b/i },
  { level: /riddle|puzzle/i, about: 'a riddle', evidence: /\b(i am|who am i|riddle|what number|puzzle|think|guess|clue|am i)\b/i },
  { level: /writes? numerals|reading & writing|numeral recognition/i, about: 'numerals', evidence: /\b(write|written|numeral\w*|digit\w*|read|number\w*|which|point)\b|\d/i },
  { level: /capacity/i, about: 'how much a container holds', evidence: /\b(hold\w*|capacity|full|empty|jug\w*|glass\w*|cup\w*|bottle\w*|vessel\w*|container\w*|fill\w*|water|more|less)\b/i },
  { level: /length|measurement|non-standard|estimation/i, about: 'measuring', evidence: /\b(long\w*|length|measur\w*|how many|paces?|hands?|clips?|units?|tall\w*|short\w*|wide|about)\b/i },
  { level: /telling time|time calculation|\btime\b/i, about: 'time', evidence: /\b(o'clock|clock|time|hours?|half|minutes?|am|pm|past|to)\b/i },
  { level: /fraction|half|quarter/i, about: 'fractions', evidence: /\b(half|halves|quarter\w*|fraction\w*|equal parts?|third\w*|fold\w*|parts?)\b|\d\s*\/\s*\d/i },
  { level: /multiplication|multiples|skip counting/i, about: 'multiplying or skip counting', evidence: /\b(times|multipl\w*|groups? of|each|repeated|product|rows?|tables?|skip|every|twice|double)\b|[×x*]/i },
  { level: /division/i, about: 'dividing', evidence: /\b(divid\w*|shar\w*|equal|each|groups?|split|÷|how many (in|per))\b|÷/i },
  { level: /place value|tens and ones|decomposition|expanded|tens as|placeholder/i, about: 'tens, ones and place value', evidence: /\b(tens?|ones?|hundreds?|place|digit\w*|expanded|bundle\w*|value|make|made)\b|\+/i },
  { level: /data|graph|tally|pictograph/i, about: 'data', evidence: /\b(graph\w*|tally|tallies|chart\w*|table|pictograph\w*|how many|most|least|sort\w*|data|bar)\b/i },
  { level: /subitizing/i, about: 'seeing how many at a glance', evidence: /\b(how many|count\w*|dots?|quick\w*|glance|without counting)\b/i },
  { level: /number line/i, about: 'a number line', evidence: /\b(number line|jump\w*|between|mark\w*|point\w*|hop\w*|next|before|after|line)\b/i },
  { level: /^counting|counts?\b|cardinality|counting objects/i, about: 'counting', evidence: /\b(count\w*|how many|number of|total|picture\w*|objects?)\b|\*/i },
  { level: /time|clock/i, about: 'time', evidence: /\b(clock|time|hour|half)\b/i },
];

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const words = (s: string) => norm(s).split(' ').filter(Boolean);

/** The instruction in brackets at the end of a question, e.g. "Circle your answer". */
export function instructionOf(text: string): string | null {
  const m = /\(\s*((?:circle|draw|write|colou?r|point to|tick|mark|trace|say|tell)[^)]*)\)\s*\.?\s*$/i.exec(norm(text));
  return m ? m[1].trim() : null;
}

/** Faults in one question, as the child meets it, at a level. */
export function checkQuestion(q: CheckedQuestion, level: { levelNumber: number; levelTitle: string }): Issue[] {
  const issues: Issue[] = [];
  const text = norm(q.text);
  const answer = norm(q.answer ?? '');
  const choices = (q.choices ?? []).map(c => norm(String(c)));
  const instruction = instructionOf(text)?.toLowerCase() ?? '';

  if (answer === '') {
    issues.push({ code: 'answer-missing', severity: 'error', message: 'The question has no answer, so it cannot be marked.' });
  }
  if (text === '') {
    issues.push({ code: 'text-missing', severity: 'error', message: 'The question has no wording.' });
  }
  if (/\*/.test(text) && !q.hasPicture) {
    issues.push({ code: 'stars-without-picture', severity: 'error', message: 'The question prints stars (* * *) where pictures should be, and no picture is drawn. Choose a picture for it.' });
  }

  // A choice letter on its own or followed by its text: "A", "B)", "A (triangle)". Not a word that begins with a, like "a triangle".
  const letterAnswer = /^[A-D](?:$|[.):]|\s*\()/.test(answer);
  if (/^draw/.test(instruction) && (choices.length > 0 || letterAnswer)) {
    issues.push({ code: 'draw-but-choice', severity: 'error', message: `It says "${instructionOf(text)}", but the question gives options to pick from (or a choice-letter answer). The instruction and the answer disagree.` });
  }
  if (choices.length > 0 && !choices.includes(answer) && !(letterAnswer && answer.charCodeAt(0) - 65 < choices.length && answer.length <= 1)) {
    issues.push({ code: 'answer-not-in-choices', severity: 'error', message: `The answer "${answer}" is not one of the choices (${choices.join(', ')}).` });
  }
  // Options written into the question ("19 or 9", "marigold, car, lotus, rose") can be circled on the page.
  const optionsInText = /\bor\b/i.test(text) || /[:?]\s*[^,.?]+(,\s*[^,.?]+){2,}/.test(text);
  if (/^circle/.test(instruction) && choices.length === 0 && !q.hasPicture && !optionsInText) {
    issues.push({ code: 'circle-nothing', severity: 'review', message: 'It says "Circle your answer", but there are no options and no pictures to circle.' });
  }

  const count = words(text).length;
  if (count > MAX_QUESTION_WORDS) {
    issues.push({ code: 'too-long', severity: 'review', message: `The question is ${count} words long (more than ${MAX_QUESTION_WORDS}); a young child may lose the thread.` });
  }

  // Does the question mention what the level is about? The first rule that fits the level title decides:
  // titles can match several rules ("Shape Composition & Decomposition"), and the earlier ones are the specific ones.
  const rule = SKILL_RULES.find(r => r.level.test(level.levelTitle));
  if (rule && !rule.evidence.test(text)) {
    issues.push({
      code: 'skill-mismatch',
      severity: 'review',
      message: `Level ${level.levelNumber} is "${level.levelTitle}", but the question does not mention ${rule.about}. It may test a different skill.`,
    });
  }
  return issues;
}

// ---------------------------------------------------------------- whole templates

export interface TemplateFinding extends Issue {
  /** How many of the sample questions had this fault. */
  samples: number;
}

export interface TemplateReport {
  kind: 'question' | 'layout';
  id: string;
  name: string;
  levelNumber: number;
  levelName: string;
  status: string;
  /** Sample questions the findings are based on. */
  sampled: number;
  findings: TemplateFinding[];
}

const SAMPLES = 6;

function collect(perSample: Issue[][]): TemplateFinding[] {
  const merged = new Map<string, TemplateFinding>();
  for (const issues of perSample) {
    for (const issue of issues) {
      const key = `${issue.code}|${issue.message}`;
      const found = merged.get(key);
      if (found) found.samples += 1;
      else merged.set(key, { ...issue, samples: 1 });
    }
  }
  return [...merged.values()].sort((a, b) => (a.severity === b.severity ? b.samples - a.samples : a.severity === 'error' ? -1 : 1));
}

/** Draw sample questions from a question template and check each. */
export function auditQuestionTemplate(t: QuestionTemplate): TemplateReport {
  const level = CURRICULUM_MAPPING[t.levelNumber];
  const levelTitle = level?.levelTitle ?? t.levelName;
  const perSample: Issue[][] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const rendered = renderTemplateQuestion(t, `audit:${t.id}:${i}`);
    if (!rendered) {
      perSample.push([{ code: 'cannot-render', severity: 'error', message: 'The template cannot make a question: it has neither a wording and answer nor an instruction to generate from.' }]);
      continue;
    }
    perSample.push(checkQuestion({
      text: rendered.question,
      answer: rendered.answer,
      choices: rendered.choices,
      hasPicture: Boolean(rendered.svgAsset),
    }, { levelNumber: t.levelNumber, levelTitle }));
  }
  return { kind: 'question', id: t.id, name: t.name || t.generationIntent.slice(0, 60), levelNumber: t.levelNumber, levelName: levelTitle, status: t.status ?? 'approved', sampled: SAMPLES, findings: collect(perSample) };
}

/** Draw sample questions from a layout template and check each. */
export function auditLayoutTemplate(t: LayoutTemplate): TemplateReport {
  const level = CURRICULUM_MAPPING[t.levelNumber];
  const levelTitle = level?.levelTitle ?? t.levelName;
  const perSample: Issue[][] = [];
  for (let i = 0; i < SAMPLES; i++) {
    try {
      const { layout } = resolveLayoutWithKey(t, `audit:${i}`, { loadSvg: false });
      const hasPicture = layout.rows.some(r => r.blocks.some(b => b.type === 'picture'));
      perSample.push(checkQuestion({
        text: layout.plainText,
        answer: layout.answers.join(', '),
        choices: layout.choices,
        hasPicture,
      }, { levelNumber: t.levelNumber, levelTitle }));
    } catch (e) {
      perSample.push([{ code: 'cannot-render', severity: 'error', message: `The layout cannot be drawn: ${(e as Error).message}` }]);
    }
  }
  return { kind: 'layout', id: t.id, name: t.name, levelNumber: t.levelNumber, levelName: levelTitle, status: t.status, sampled: SAMPLES, findings: collect(perSample) };
}

export interface AuditSummary {
  checked: number;
  withErrors: number;
  needReview: number;
  clean: number;
}

export interface Audit {
  generatedAt: string;
  summary: AuditSummary;
  templates: TemplateReport[];
}

/** Every template that is not deleted, checked. Only templates with findings are listed first. */
export function summarise(reports: TemplateReport[]): Audit {
  const has = (r: TemplateReport, s: Severity) => r.findings.some(f => f.severity === s);
  const sorted = [...reports].sort((a, b) => {
    const rank = (r: TemplateReport) => (has(r, 'error') ? 0 : has(r, 'review') ? 1 : 2);
    return rank(a) - rank(b) || a.levelNumber - b.levelNumber || a.name.localeCompare(b.name);
  });
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      checked: reports.length,
      withErrors: reports.filter(r => has(r, 'error')).length,
      needReview: reports.filter(r => !has(r, 'error') && has(r, 'review')).length,
      clean: reports.filter(r => r.findings.length === 0).length,
    },
    templates: sorted,
  };
}


/** Check every question template and layout template that is not deleted. */
export async function auditAllTemplates(): Promise<Audit> {
  const [questionTemplates, layoutTemplates] = await Promise.all([dbStore.getQuestionTemplates(), dbStore.getLayoutTemplates()]);
  return summarise([
    ...questionTemplates.map(auditQuestionTemplate),
    ...layoutTemplates.map(auditLayoutTemplate),
  ]);
}
