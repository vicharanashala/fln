/**
 * The template checker: faults a child or teacher would meet in a question, found before it is
 * printed. Each case here is a question that really came out of the live site.
 *
 * Run: npm run test:template-checker
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { checkQuestion, instructionOf, MAX_QUESTION_WORDS, auditQuestionTemplate, auditLayoutTemplate, summarise } = await import('../src/services/templateChecker');
const { CURRICULUM_MAPPING } = await import('../src/config/curriculumMap');

const at = (levelNumber: number) => ({ levelNumber, levelTitle: CURRICULUM_MAPPING[levelNumber].levelTitle });
const codes = (issues: { code: string }[]) => issues.map(i => i.code);

// ---------------------------------------------------------------- the five questions from the live answer key

test('Q1 (level 19): stars with no picture are an error; with a picture they are fine', () => {
  const q = { text: 'Count the objects: * * * * * * *. How many objects are there? (Circle your answer)', answer: '7', hasPicture: false };
  assert.ok(codes(checkQuestion(q, at(19))).includes('stars-without-picture'));
  assert.equal(codes(checkQuestion({ ...q, hasPicture: true }, at(19))).includes('stars-without-picture'), false);
});

test('Q2 (level 26): "Draw your answer" with the answer "A (triangle)" is an error', () => {
  const issues = checkQuestion({ text: 'Complete the pattern: triangle, star, triangle, star, ___ (Draw your answer)', answer: 'A (triangle)', hasPicture: false }, at(26));
  assert.ok(codes(issues).includes('draw-but-choice'));
  assert.equal(issues.find(i => i.code === 'draw-but-choice')!.severity, 'error');
});

test('Q3 (level 34, Shares Objects Equally): an addition question is flagged for review', () => {
  const issues = checkQuestion({ text: 'Riya has 10 objects and gets 2 more. How many objects does she have now? (Write the answer)', answer: '12', hasPicture: false }, at(34));
  const mismatch = issues.find(i => i.code === 'skill-mismatch');
  assert.ok(mismatch, 'flagged');
  assert.equal(mismatch!.severity, 'review');
  assert.match(mismatch!.message, /Shares Objects Equally/);
});

test('Q4 (level 39, Draws 2D Shapes Freehand): a "how many sides" question is flagged; nothing to circle too', () => {
  const issues = checkQuestion({ text: 'How many sides does a triangle have? (Circle your answer)', answer: '3', hasPicture: false }, at(39));
  assert.ok(codes(issues).includes('skill-mismatch'));
  assert.ok(codes(issues).includes('circle-nothing'));
});

test('Q5 (level 46, Spatial Vocabulary): a good question has no findings', () => {
  assert.deepEqual(checkQuestion({ text: 'The book is inside the desk. Where is the book? (Write the answer)', answer: 'inside', hasPicture: false }, at(46)), []);
});

// ---------------------------------------------------------------- the rules

test('a question that does what its level says passes', () => {
  assert.deepEqual(checkQuestion({ text: 'Share 12 apples equally among 4 children. How many does each child get? (Write the answer)', answer: '3', hasPicture: false }, at(34)), []);
  assert.deepEqual(checkQuestion({ text: 'Draw a triangle. (Draw your answer)', answer: 'a triangle', hasPicture: false }, at(39)), []);
  assert.deepEqual(checkQuestion({ text: 'Which group has more? (Circle your answer)', answer: 'A', choices: ['A', 'B'], hasPicture: true }, at(21)), []);
});

test('a choice letter is told apart from a word that starts with a', () => {
  const draws = (answer: string) => codes(checkQuestion({ text: 'Draw the next shape. (Draw your answer)', answer, hasPicture: false }, at(35)));
  for (const letter of ['A', 'B)', 'C.', 'D (square)', 'A (triangle)']) assert.ok(draws(letter).includes('draw-but-choice'), letter);
  for (const word of ['a triangle', 'a square', 'Another circle', 'big triangle']) assert.equal(draws(word).includes('draw-but-choice'), false, word);
});

test('options written in the question can be circled, so "Circle your answer" is not flagged for them', () => {
  for (const text of ['Which number is fewer: 19 or 9? (Circle your answer)', 'Which one does not belong: marigold, car, lotus, rose? (Circle your answer)']) {
    assert.equal(codes(checkQuestion({ text, answer: '9', hasPicture: false }, at(21))).includes('circle-nothing'), false, text);
  }
});

test('the level title decides which rule applies: a shape level is not judged as place value', () => {
  const issues = checkQuestion({ text: 'Which shape has no sides? (Colour the correct answer)', answer: 'circle', hasPicture: false }, at(27));
  assert.deepEqual(issues, []);
});

test('comparing needs only "than" or a comparing word, and the instruction counts as evidence', () => {
  assert.deepEqual(checkQuestion({ text: 'Which word completes the sentence: "A rope is ___ than a pencil." (Circle your answer)', answer: 'longer', choices: ['longer', 'shorter'], hasPicture: false }, at(25)), []);
  assert.deepEqual(checkQuestion({ text: 'Count the objects. How many are there? (Write the answer)', answer: '5', hasPicture: true }, at(30)), [], '"Write the answer" at Writes Numerals');
});

test('real faults from the repo\'s own Balvatika templates are found', () => {
  // L32 "Takes Away" that produces an addition; L22 "Seriation" that asks which number is more; L39 that asks which shape has no sides.
  const a = checkQuestion({ text: 'Riya has 9 objects and gets 11 more. How many objects does she have now? (Write the answer)', answer: '20', hasPicture: false }, at(32));
  assert.ok(codes(a).includes('skill-mismatch'));
  assert.ok(codes(checkQuestion({ text: 'Which number is more: 19 or 9? (Write the answer)', answer: '19', hasPicture: false }, at(22))).includes('skill-mismatch'));
  assert.ok(codes(checkQuestion({ text: 'Which shape has no sides? (Circle your answer)', answer: 'circle', hasPicture: false }, at(39))).includes('skill-mismatch'));
});

test('a missing answer or wording is an error', () => {
  assert.ok(codes(checkQuestion({ text: 'Count the apples.', answer: '  ', hasPicture: true }, at(5))).includes('answer-missing'));
  assert.ok(codes(checkQuestion({ text: '', answer: '3', hasPicture: false }, at(5))).includes('text-missing'));
});

test('an answer that is not one of the choices is an error; a letter that names a choice is fine', () => {
  assert.ok(codes(checkQuestion({ text: 'Which is longer? (Circle your answer)', answer: 'rope', choices: ['pencil', 'stick'], hasPicture: false }, at(25))).includes('answer-not-in-choices'));
  assert.equal(codes(checkQuestion({ text: 'Which is longer? (Circle your answer)', answer: 'stick', choices: ['pencil', 'stick'], hasPicture: false }, at(25))).includes('answer-not-in-choices'), false);
  assert.equal(codes(checkQuestion({ text: 'Which is longer? (Circle your answer)', answer: 'B', choices: ['pencil', 'stick'], hasPicture: false }, at(25))).includes('answer-not-in-choices'), false);
  assert.ok(codes(checkQuestion({ text: 'Which is longer? (Circle your answer)', answer: 'D', choices: ['pencil', 'stick'], hasPicture: false }, at(25))).includes('answer-not-in-choices'), 'letter D with two choices');
});

test('a very long question is flagged for review at the word limit, not before', () => {
  const make = (n: number) => `${Array.from({ length: n }, (_, i) => `w${i}`).join(' ')} count objects`;
  assert.equal(codes(checkQuestion({ text: make(MAX_QUESTION_WORDS - 3), answer: '3', hasPicture: true }, at(5))).includes('too-long'), false);
  assert.ok(codes(checkQuestion({ text: make(MAX_QUESTION_WORDS + 5), answer: '3', hasPicture: true }, at(5))).includes('too-long'));
});

test('a level with no rule is never flagged for its skill', () => {
  assert.equal(codes(checkQuestion({ text: 'Anything at all here.', answer: '1', hasPicture: false }, { levelNumber: 1, levelTitle: 'Some Unlisted Title' })).includes('skill-mismatch'), false);
});

test('instructionOf reads the bracket at the end only', () => {
  assert.equal(instructionOf('How many? (Circle your answer)'), 'Circle your answer');
  assert.equal(instructionOf('Draw (a circle) and count. Done'), null);
  assert.equal(instructionOf('No instruction here'), null);
});

// ---------------------------------------------------------------- whole templates

const questionTemplate = (over: Record<string, unknown> = {}) => ({
  id: 'qt1', conceptId: CURRICULUM_MAPPING[19].conceptId, levelNumber: 19, levelName: 'Numeral Recognition (1-10)', skills: ['SK08'], subskills: [],
  assessmentMode: 'written', generationIntent: 'The child counts the objects shown and circles the numeral.', questionFamily: 'counting',
  paramMode: 'structured', svgThemeIds: [], stem: '', answerSpec: '', numeralRange: '1-10', digitCount: null, operations: [], maxOperandCount: null,
  carryBehavior: null, borrowBehavior: null, maxSumOrDifference: null, answerType: null, blankCount: null, questionCount: null, subjectCategory: 'no-such-subject',
  tags: [], source: 'form', createdAt: '', deletedAt: null, ...over,
}) as any;

test('a question template whose counting questions print stars is reported with how many samples', () => {
  const r = auditQuestionTemplate(questionTemplate());
  const stars = r.findings.find(f => f.code === 'stars-without-picture');
  assert.ok(stars, 'stars reported');
  assert.equal(stars!.samples, r.sampled, 'every sample had stars');
  assert.equal(stars!.severity, 'error');
});

test('the same template with a picture theme is clean of that error', () => {
  const r = auditQuestionTemplate(questionTemplate({ svgThemeIds: ['fruits'] }));
  assert.equal(r.findings.some(f => f.code === 'stars-without-picture'), false);
});

test('a template that cannot make a question is reported', () => {
  const r = auditQuestionTemplate(questionTemplate({ generationIntent: '', stem: '', answerSpec: '' }));
  assert.ok(r.findings.some(f => f.code === 'cannot-render'));
});

const layoutTemplate = (over: Record<string, unknown> = {}) => ({
  id: 'lt1', name: 'Add fruits', conceptId: CURRICULUM_MAPPING[31].conceptId, levelNumber: 31, levelName: CURRICULUM_MAPPING[31].levelTitle,
  questionFamily: 'operation', answerFormat: 'mcq-4', constraints: [],
  variables: [{ name: 'a', kind: 'int', min: 1, max: 5 }, { name: 'b', kind: 'int', min: 1, max: 4 }],
  rows: [
    { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Add {{a}} and {{b}} together.', size: 'md', bold: false, align: 'left' } }] },
    { id: 'r3', blocks: [{ id: 'b3', type: 'mcq', span: 12, props: { answer: '{{a + b}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
  ],
  status: 'approved', createdBy: 'u', createdByEmail: 'u@x', createdAt: '', updatedAt: '', updatedByEmail: 'u@x', deletedAt: null, ...over,
}) as any;

test('a good layout template has no findings', () => {
  assert.deepEqual(auditLayoutTemplate(layoutTemplate()).findings, []);
});

test('a layout with stars in its text is an error unless it draws pictures', () => {
  const withStars = (picture: boolean) => layoutTemplate({
    conceptId: CURRICULUM_MAPPING[19].conceptId, levelNumber: 19, levelName: CURRICULUM_MAPPING[19].levelTitle,
    variables: [{ name: 'a', kind: 'int', min: 1, max: 6 }, { name: 'pic', kind: 'svg', themeIds: ['fruits'] }],
    rows: [
      { id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Count the numerals: * * * {{a}}', size: 'md', bold: false, align: 'left' } }] },
      ...(picture ? [{ id: 'r2', blocks: [{ id: 'b2', type: 'picture', span: 12, props: { svgVar: 'pic', count: '{{a}}', size: 'sm', perRow: 6 } }] }] : []),
      { id: 'r3', blocks: [{ id: 'b3', type: 'mcq', span: 12, props: { answer: '{{a}}', distractors: [], optionCount: 4, layout: 'inline' } }] },
    ],
  });
  assert.ok(auditLayoutTemplate(withStars(false)).findings.some(f => f.code === 'stars-without-picture'));
  assert.equal(auditLayoutTemplate(withStars(true)).findings.some(f => f.code === 'stars-without-picture'), false);
});

test('a layout template for the wrong skill is flagged for review', () => {
  const r = auditLayoutTemplate(layoutTemplate({ conceptId: CURRICULUM_MAPPING[34].conceptId, levelNumber: 34, levelName: CURRICULUM_MAPPING[34].levelTitle }));
  assert.ok(r.findings.some(f => f.code === 'skill-mismatch' && f.severity === 'review'));
});

test('a layout template that cannot be drawn is reported, not thrown', () => {
  const r = auditLayoutTemplate(layoutTemplate({ rows: [{ id: 'r1', blocks: [{ id: 'b1', type: 'text', span: 12, props: { text: 'Add {{nope}}.', size: 'md', bold: false, align: 'left' } }] }] }));
  assert.ok(r.findings.some(f => f.code === 'cannot-render' && f.severity === 'error'));
});

test('the summary counts each template once and lists the broken ones first', () => {
  const bad = auditQuestionTemplate(questionTemplate({ id: 'bad' }));
  const good = auditLayoutTemplate(layoutTemplate({ id: 'good' }));
  const review = auditLayoutTemplate(layoutTemplate({ id: 'review', conceptId: CURRICULUM_MAPPING[34].conceptId, levelNumber: 34 }));
  const audit = summarise([good, review, bad]);
  assert.deepEqual(audit.summary, { checked: 3, withErrors: 1, needReview: 1, clean: 1 });
  assert.deepEqual(audit.templates.map(t => t.id), ['bad', 'review', 'good']);
});
