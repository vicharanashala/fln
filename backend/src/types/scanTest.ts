// A superadmin's test of the scanner: one filled-in diagnostic paper, what the
// model read from it, and what the person checking said about each reading.
// Uploaded images are not kept. Results and scores are worked out from this
// (services/scanMarking.ts), so they are not stored either.

import type { ScanRow } from '../services/scanMarking';
import type { DiagnosticPaperItem } from './diagnosticPaper';

export interface ScanTest {
  id: string;
  paperId: string;
  paperName: string;
  /** Copied from the paper, so changing the paper later does not change an old result. */
  items: DiagnosticPaperItem[];
  /** One per item, in the same order. */
  rows: ScanRow[];
  warnings: string[];
  model: string;
  /** Null for a PDF. */
  pageCount: number | null;
  processingTimeMs: number;
  createdAt: string;
  createdByEmail: string;
  deletedAt: string | null;
}
