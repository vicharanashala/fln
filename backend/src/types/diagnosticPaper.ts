// A diagnostic paper: questions from several levels put together by a
// Superadmin in the Template Builder and printed as one common paper.
//
// Each item is a full snapshot of the question, not a template id and a seed:
// a reprint has to match an answer key that was already handed out, even after
// the template or the picture library has changed.

import type { ResolvedQuestion } from '../services/worksheetContent';
import type { ResolvedLayout } from './layoutTemplate';

export const MAX_PAPER_QUESTIONS = 40;
export const MAX_PAPER_NAME = 120;

interface ItemBase {
  id: string;
  conceptId: string;
  levelNumber: number;
  levelName: string;
  templateId: string;
  /** Two items with the same key ask the child the same question. */
  questionKey: string;
}
export type DiagnosticPaperItem =
  | (ItemBase & { source: 'layout'; content: ResolvedLayout })
  | (ItemBase & { source: 'bank'; content: ResolvedQuestion });

/** An item as the browser holds it. The signature proves this server made it. */
export type SignedPaperItem = DiagnosticPaperItem & { signature: string };

export interface DiagnosticPaper {
  id: string;
  name: string;
  items: DiagnosticPaperItem[];
  createdBy: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
  updatedByEmail: string;
  deletedAt: string | null;
}

export interface DiagnosticPaperSummary {
  id: string;
  name: string;
  questionCount: number;
  levelNumbers: number[];
  updatedAt: string;
}

export interface PaperShortfall { levelNumber: number; levelName: string; requested: number; added: number }
