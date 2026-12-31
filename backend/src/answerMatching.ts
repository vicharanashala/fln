/**
 * Deciding whether a child's written answer matches the expected one.
 *
 * This is the single most consequential comparison in the diagnostic path:
 * its result feeds `recommendedLevel`, so a false negative here does not just
 * lose a mark — it places the child at a lower level and hands them the wrong
 * worksheets. The inputs are OCR'd handwriting, so surface-level variation is
 * the norm rather than the exception.
 *
 * The rule followed here: normalise only differences that are unambiguously
 * *notation*, never differences that could be a genuine misconception. "07"
 * and "7" are the same number written two ways. "2/3" and "0.67" are not
 * obviously the same claim by a seven-year-old, and treating them as equal
 * would erase exactly the evidence the misconception work needs. So numeric
 * equality is applied only when BOTH sides parse as plain numbers, and
 * anything else falls back to a normalised string compare.
 */

/** Lowercase, collapse whitespace, tidy list separators, drop a trailing full stop. */
export function normalizeAnswer(value: unknown): string {
  let s = String(value ?? '').trim().toLowerCase();
  s = s.replace(/\s+/g, ' ');        // "12   apples" -> "12 apples"
  s = s.replace(/\s*,\s*/g, ',');    // "2, 3" -> "2,3"  (multi-blank rows are comma-joined)
  s = s.replace(/\.$/, '');          // "7." -> "7"      (a full stop the child wrote as punctuation)
  return s.trim();
}

/**
 * A plain number, written the way a child writes one. Deliberately narrow:
 * optional sign, digits with optional thousands separators, optional decimal
 * part. No exponents, no fractions, no units — those must not be silently
 * treated as numbers.
 */
const PLAIN_NUMBER = /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

export function asNumber(normalized: string): number | null {
  if (!PLAIN_NUMBER.test(normalized)) return null;
  const n = Number(normalized.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * Whether a submitted answer should be graded correct against the expected one.
 *
 * A blank submission is never correct, even against a blank expected answer —
 * an unanswered question is missing evidence, not a demonstrated skill.
 */
export function answersMatch(submitted: unknown, expected: unknown): boolean {
  const s = normalizeAnswer(submitted);
  const e = normalizeAnswer(expected);
  if (s === '') return false;
  if (s === e) return true;

  // Same number, different notation: "07" vs "7", "2.0" vs "2", "1,000" vs "1000".
  const sn = asNumber(s);
  const en = asNumber(e);
  if (sn !== null && en !== null) return sn === en;

  // Multi-blank rows arrive comma-joined ("2,3"). Compare element-wise so one
  // blank written as "03" does not fail the whole row. Order is significant:
  // the blanks are positional on the printed sheet.
  if (s.includes(',') && e.includes(',')) {
    const sParts = s.split(',');
    const eParts = e.split(',');
    if (sParts.length !== eParts.length) return false;
    return sParts.every((part, i) => {
      if (part === eParts[i]) return part !== '';
      const pn = asNumber(part);
      const qn = asNumber(eParts[i]);
      return pn !== null && qn !== null && pn === qn;
    });
  }

  return false;
}

/** The parts of a question needed to read a lettered answer. */
export interface ChoiceQuestion {
  answer: string;
  choices?: string[];
  answer_type?: string;
}

/**
 * A multiple-choice question is printed as "A. 12  B. 9  C. 14  D. 7" while its
 * stored answer is the text of the right option ("9"). A child who circles or
 * writes the letter ("B", "b.", "(B)") gave the right answer, and a comparison
 * of text alone would mark it wrong, which lowers the child's placement.
 *
 * True only for a choice question, when the answer is one letter A to D that
 * points at an option, and that option is the expected answer. Anything else
 * is left to the caller's own comparison, so this is only ever an addition.
 */
export function matchesChoiceLetter(submitted: unknown, question: ChoiceQuestion): boolean {
  if (question.answer_type !== 'choice' || !Array.isArray(question.choices)) return false;
  const m = /^\(?([a-d])[.)]?$/.exec(String(submitted ?? '').trim().toLowerCase());
  if (!m) return false;
  const picked = question.choices[m[1].charCodeAt(0) - 97];
  return picked !== undefined && answersMatch(picked, question.answer);
}
/**
 * Answer specification for deterministic normalized-text and multiple-choice
 * validation, including accepted equivalent forms per question.
 *
 * Extends ChoiceQuestion so existing callers remain compatible.
 */
export interface AnswerSpec extends ChoiceQuestion {
  /** Optional equivalent forms accepted as correct (e.g. ["twelve", "12"]). */
  acceptedEquivalents?: string[];
}

export interface AnswerSpecValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates that a question's answer specification is well-formed before
 * deterministic scoring runs.
 *
 * Rules:
 * - `answer` must be non-empty after normalization.
 * - Any entry in `acceptedEquivalents` must be non-empty after normalization
 *   and must not duplicate `answer` or an earlier equivalent.
 * - When `answer_type === 'choice'`, `choices` must be a non-empty array of
 *   non-empty strings, have no normalized duplicates, and contain at least one
 *   option matching `answer` (or an accepted equivalent).
 */
export function validateAnswerSpec(spec: AnswerSpec): AnswerSpecValidationResult {
  const errors: string[] = [];

  const canonical = normalizeAnswer(spec.answer);
  if (canonical === '') {
    errors.push('Canonical answer must be non-empty.');
  }

  const seenAccepted = new Set<string>();
  if (canonical !== '') {
    seenAccepted.add(canonical);
  }

  if (spec.acceptedEquivalents !== undefined) {
    if (!Array.isArray(spec.acceptedEquivalents)) {
      errors.push('acceptedEquivalents must be an array of strings.');
    } else {
      for (let i = 0; i < spec.acceptedEquivalents.length; i++) {
        const eq = normalizeAnswer(spec.acceptedEquivalents[i]);
        if (eq === '') {
          errors.push(`acceptedEquivalents[${i}] must be non-empty.`);
        } else if (seenAccepted.has(eq)) {
          errors.push(`acceptedEquivalents[${i}] duplicates an existing accepted answer: "${eq}".`);
        } else {
          seenAccepted.add(eq);
        }
      }
    }
  }

  if (spec.answer_type === 'choice') {
    if (!Array.isArray(spec.choices) || spec.choices.length === 0) {
      errors.push('Choice questions must provide a non-empty choices array.');
    } else {
      const seenChoices = new Set<string>();
      let matchesAnyAccepted = false;

      for (let i = 0; i < spec.choices.length; i++) {
        const opt = normalizeAnswer(spec.choices[i]);
        if (opt === '') {
          errors.push(`choices[${i}] must be non-empty.`);
          continue;
        }
        if (seenChoices.has(opt)) {
          errors.push(`choices[${i}] duplicates an earlier choice: "${opt}".`);
        } else {
          seenChoices.add(opt);
        }

        if (canonical !== '' && answersMatch(spec.choices[i], spec.answer)) {
          matchesAnyAccepted = true;
        } else if (
          Array.isArray(spec.acceptedEquivalents) &&
          spec.acceptedEquivalents.some((eq) => normalizeAnswer(eq) !== '' && answersMatch(spec.choices[i], eq))
        ) {
          matchesAnyAccepted = true;
        }
      }

      if (canonical !== '' && !matchesAnyAccepted) {
        errors.push('Choice questions must include the canonical answer (or an accepted equivalent) in choices.');
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Checks whether a submitted answer matches an AnswerSpec via:
 * 1. Canonical answer match (`answersMatch`).
 * 2. Any accepted equivalent form (`answersMatch`).
 * 3. Choice letter match (`matchesChoiceLetter`) for choice questions.
 */
export function matchesAnswerSpec(submitted: unknown, spec: AnswerSpec): boolean {
  if (normalizeAnswer(submitted) === '') return false;

  if (answersMatch(submitted, spec.answer)) return true;

  if (Array.isArray(spec.acceptedEquivalents)) {
    for (const eq of spec.acceptedEquivalents) {
      if (answersMatch(submitted, eq)) return true;
    }
  }

  if (spec.answer_type === 'choice') {
    if (matchesChoiceLetter(submitted, spec)) return true;
    if (Array.isArray(spec.acceptedEquivalents)) {
      for (const eq of spec.acceptedEquivalents) {
        if (matchesChoiceLetter(submitted, { ...spec, answer: eq })) return true;
      }
    }
  }

  return false;
}