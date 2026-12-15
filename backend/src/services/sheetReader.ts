/**
 * Reads a filled-in sheet with Ollama's Gemma 4 vision model. Shared by teacher
 * scanning (routes/evaluation.ts) and superadmin scan tests (routes/scanTests.ts),
 * so a scan test measures exactly what teachers get.
 */

import fs from 'fs';
import path from 'path';
import { AI_SERVICES_DIR, PYTHON_BIN } from '../config';
import { dbStore } from '../db';

/**
 * The same Gemma 4 model served by Google AI Studio. Used only by superadmin
 * scan tests: on Google's free tier, what is sent may be used to improve its
 * products, so children's papers must not go there.
 */
export const GOOGLE = 'google-gemma4';

let cloudKeyCache: Record<string, string> | null = null;

type Reply = { rawText: string } | { error: string };

async function askOllama(model: string, apiKey: string, prompt: string, images: string[], signal?: AbortSignal): Promise<Reply> {
  const res = await fetch(process.env.OLLAMA_API_URL || 'https://ollama.com/api/chat', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    body: JSON.stringify({
      model,
      // Several images are the pages of one sheet; the prompt asks for one JSON object for all of them.
      messages: [{ role: 'user', content: prompt, images }],
      // Without this the model may wrap the JSON in fences or add prose.
      format: 'json',
      stream: false,
    }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) return { error: 'Ollama Cloud: ' + (json?.error || `Ollama Cloud HTTP ${res.status}`) };
  return { rawText: json?.message?.content ? String(json.message.content) : '' };
}

const imageType = (base64: string) => (base64.startsWith('iVBOR') ? 'image/png' : base64.startsWith('UklG') ? 'image/webp' : 'image/jpeg');

/** The free service is often briefly too busy (503). Wait and ask again before giving up. */
const BUSY_RETRIES = 4;
const busyWaitMs = () => Number(process.env.GOOGLE_AI_RETRY_MS ?? 15_000);

async function askGoogle(model: string, apiKey: string, prompt: string, images: string[], signal?: AbortSignal): Promise<Reply> {
  const base = process.env.GOOGLE_AI_API_URL || 'https://generativelanguage.googleapis.com/v1beta';
  const ask = () => fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal,
    // In a header, not the address: addresses end up in logs.
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [...images.map(data => ({ inline_data: { mime_type: imageType(data), data } })), { text: prompt }] }],
    }),
  });
  let res = await ask();
  for (let i = 0; i < BUSY_RETRIES && res.status === 503; i++) {
    await res.arrayBuffer().catch(() => undefined);
    await new Promise(r => setTimeout(r, busyWaitMs()));
    res = await ask();
  }
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) return { error: 'Google AI: ' + (json?.error?.message || `HTTP ${res.status}`) };
  const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter(p => !p.thought).map(p => p.text ?? '').join('');
  // There is no JSON-only mode here, so drop anything written around the object.
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  return { rawText: from >= 0 && to > from ? text.slice(from, to + 1) : text };
}

/** The API key from the environment, or the one a superadmin stored. Never sent to the browser. */
export const getCloudKey = async (provider: string): Promise<string | null> => {
  const envKey = process.env['ICR_CLOUD_API_KEY_' + provider.toUpperCase()];
  if (envKey) return envKey;
  // Ollama's convention is to call its key OLLAMA_API_KEY (not
  // ICR_CLOUD_API_KEY_OLLAMA_GEMMA4). Fall back to that env name
  // so users can drop their Ollama key into .env without renaming.
  if (provider === 'ollama-gemma4' && process.env.OLLAMA_API_KEY) {
    return process.env.OLLAMA_API_KEY;
  }
  if (provider === GOOGLE) return process.env.GOOGLE_AI_API_KEY || null;
  if (!cloudKeyCache) {
    try {
      const stored = await dbStore.getConfig('icrCloudKeys');
      cloudKeyCache = (stored && typeof stored === 'object') ? stored as Record<string, string> : {};
    } catch (_e) {
      cloudKeyCache = {};
    }
  }
  return cloudKeyCache[provider] || null;
};

/** Store a key, or clear it when empty. Returns whether one is now stored. */
export const setCloudKey = async (provider: string, apiKey: string | null | undefined): Promise<boolean> => {
  if (!cloudKeyCache) cloudKeyCache = {};
  if (apiKey == null || apiKey === '') delete cloudKeyCache[provider];
  else cloudKeyCache[provider] = apiKey;
  await dbStore.setConfig('icrCloudKeys', cloudKeyCache);
  return !!cloudKeyCache[provider];
};

// Runs a single image through the chosen cloud OCR provider. Returns
// {status, body} instead of writing to `res` directly so the route
// handler below can call this once per page (for multi-page PDFs) and
// merge the results, while every provider's OCR logic below stays
// exactly as it was for the single-page case.
export const runCloudOcrOnImage = async (
  source: string | string[],
  provider: string,
  apiKey: string,
  expectedCount?: number,
  signal?: AbortSignal,
): Promise<{ status: number; body: any }> => {
  // Several data URLs are page photos of one sheet, already images; a single one may be a PDF.
  const photos = Array.isArray(source) ? source : null;
  const dataUrl = photos ? photos[0] : source as string;
  if (!dataUrl || typeof dataUrl !== 'string' ||
    (dataUrl.indexOf('data:image/') !== 0 && dataUrl.indexOf('data:application/') !== 0)) {
    return { status: 400, body: { error: 'imageDataUrl (or fileBase64) is required (data URL).' } };
  }

  // Strip the data URL prefix -> raw base64
  const commaIdx = dataUrl.indexOf(',');
  const base64Body = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const t0 = Date.now();

  try {
    // ===== Ollama Cloud + Gemma 4 (vision) =====
    // Box-only OCR via Ollama Cloud chat completions, one call per page.
    // Prompt: read ONLY the handwritten value inside each digit-box; ignore
    // printed text. Output a flat { "answers": ["75, null, 89", ...] } array.
    if (provider === 'ollama-gemma4' || provider === GOOGLE) {
      const modelName = provider === GOOGLE
        ? process.env.GOOGLE_GEMMA_MODEL || 'gemma-4-31b-it'
        : process.env.OLLAMA_MODEL || 'gemma4:cloud';

      // Ollama's vision API only accepts image MIME types. PDFs must be
      // rasterized to PNG first. Multi-page PDFs are rasterized to a
      // single output directory (one PNG per page) and ALL pages are
      // passed to Ollama in the `images` array. The previous version
      // only sent page 1; the OCR prompt explicitly says "process ALL
      // pages together" so the model expects multiple images.
      const mimeUsedIn: string = (dataUrl.indexOf('data:') === 0)
        ? dataUrl.slice(5, dataUrl.indexOf(';'))
        : 'image/jpeg';
      let imageBase64s: string[];
      let mimeUsed: string;
      if (mimeUsedIn === 'application/pdf') {
        try {
          const { execFileSync } = await import('child_process');
          const scratchDir = path.join(AI_SERVICES_DIR, 'scratch');
          fs.mkdirSync(scratchDir, { recursive: true });
          const stamp = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          const pdfPath = path.join(scratchDir, `cloud_pdf_${stamp}.pdf`);
          // --all-pages rasterizes every page into this directory; the
          // script returns {"success": true, "pages": [...]}.
          const pagesDir = path.join(scratchDir, `cloud_pdf_${stamp}_pages`);
          fs.writeFileSync(pdfPath, Buffer.from(base64Body, 'base64'));
          const scriptPath = path.join(AI_SERVICES_DIR, 'scripts', 'pdf_rasterize.py');
          const childOut = execFileSync(
            PYTHON_BIN,
            [scriptPath, pdfPath, pagesDir, '--all-pages'],
            {
              cwd: AI_SERVICES_DIR,
              env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
              timeout: 60000,
              maxBuffer: 32 * 1024 * 1024,
            }
          );
          const pdfJson = JSON.parse(childOut.toString());
          if (!pdfJson.success || !Array.isArray(pdfJson.pages) || pdfJson.pages.length === 0) {
            try { fs.rmSync(pdfPath, { force: true }); } catch { /* noop */ }
            try { fs.rmSync(pagesDir, { recursive: true, force: true }); } catch { /* noop */ }
            return {
              status: 500, body: {
                error: 'Cloud OCR (OLLAMA-GEMMA4) could not rasterize PDF: ' + (pdfJson.error || 'unknown'),
              }
            };
          }
          const pagePaths: string[] = pdfJson.pages.map((p: any) => p.output_path).filter(Boolean);
          // Safety caps: refuse to OCR absurdly long PDFs.
          const MAX_PAGES = 25;
          if (pagePaths.length > MAX_PAGES) {
            try { fs.rmSync(pdfPath, { force: true }); } catch { /* noop */ }
            try { fs.rmSync(pagesDir, { recursive: true, force: true }); } catch { /* noop */ }
            return {
              status: 400, body: {
                error: `PDF has ${pagePaths.length} pages; max is ${MAX_PAGES}. Split the file or scan fewer sheets at once.`,
              }
            };
          }
          // Read each page JPEG as base64 and concatenate. pdf_rasterize.py
          // renders at 200 DPI / JPEG q85 (not 300 DPI lossless PNG — a real
          // 22-page photo-like scan measured ~4.8 MB/page as PNG vs. a small
          // fraction of that as JPEG), so real-world pages should land well
          // under this cap; it remains as a backstop against pathological
          // inputs, not the primary size control.
          imageBase64s = pagePaths.map((p: string) => fs.readFileSync(p).toString('base64'));
          // Safety cap on cumulative base64 size — Ollama's /api/chat
          // accepts large request bodies but we shouldn't push 50+ MB.
          const totalBase64Bytes = imageBase64s.reduce((n, s) => n + s.length, 0);
          const MAX_TOTAL_BASE64 = 60 * 1024 * 1024; // ~60 MB base64 ≈ 45 MB binary — backstop, not the primary size control post-JPEG switch
          if (totalBase64Bytes > MAX_TOTAL_BASE64) {
            try { fs.rmSync(pdfPath, { force: true }); } catch { /* noop */ }
            try { fs.rmSync(pagesDir, { recursive: true, force: true }); } catch { /* noop */ }
            return {
              status: 413, body: {
                error: `PDF too large to OCR (${(totalBase64Bytes / 1024 / 1024).toFixed(1)} MB base64 across ${pagePaths.length} pages; max ${MAX_TOTAL_BASE64 / 1024 / 1024} MB). Reduce scan resolution or split the file.`,
              }
            };
          }
          mimeUsed = 'image/jpeg';
          // Cleanup the per-page JPEGs and the source PDF now that we
          // have them in memory. Done before the Ollama POST so we
          // don't leak disk if the request hangs.
          try { fs.rmSync(pdfPath, { force: true }); } catch { /* noop */ }
          try { fs.rmSync(pagesDir, { recursive: true, force: true }); } catch { /* noop */ }
        } catch (e: any) {
          return {
            status: 500, body: {
              error: 'Cloud OCR (OLLAMA-GEMMA4) PDF rasterization failed: ' + (e?.message || String(e)),
            }
          };
        }
      } else {
        // Image upload (PNG/JPEG/WebP). Pass through unchanged.
        imageBase64s = photos ? photos.map(p => p.slice(p.indexOf(',') + 1)) : [base64Body];
        mimeUsed = mimeUsedIn;
      }

      const expectedCountLines = (typeof expectedCount === 'number' && expectedCount > 0)
        ? [
            '',
            '════════════════════════════════════',
            'EXPECTED ROW COUNT',
            '════════════════════════════════════',
            `This answer sheet has EXACTLY ${expectedCount} questions in total, across all pages.`,
            `Your output MUST contain EXACTLY row_1 through row_${expectedCount} — no more, no fewer.`,
            'If you count more or fewer candidate rows than this while reading the page, re-check your',
            'row segmentation (a merged multi-part question is still ONE row; do not split a single',
            'question into two rows just to make the count match, and do not merge two distinct',
            `questions into one row either). The count of ${expectedCount} is ground truth from the`,
            'answer key this sheet was generated from — trust it over your own row count if they conflict,',
            'and re-scan the page for a row you may have skipped or merged before giving up.',
            '',
          ]
        : [];

      const ocrPrompt = [
        'You are an answer-sheet extraction assistant for a primary-school FLN assessment (Grades 2–5).',
        'You will receive ONE OR MORE scanned page images belonging to a SINGLE student\'s answer sheet.',
        'Pages may be for Class 2, 3, 4, or 5 — the sheet can span 2 or more pages.',
        '',
        'Process ALL pages together, top to bottom, page by page.',
        'Your final output must be ONE unified JSON object with rows numbered continuously ',
        'across all pages (row 1 on page 1, row 6 on page 2, etc. — never restart at 1).',
        ...expectedCountLines,
        '',
        '════════════════════════════════════',
        'MULTI-PAGE INSTRUCTIONS',
        '════════════════════════════════════',
        '- Process pages in the order they are given (Page 1, Page 2, … Page N).',
        '- Row numbering is continuous across all pages. Do NOT restart row count per page.',
        '- If a page is blank or unreadable, do NOT skip it. Instead, output an error entry ',
        '  for every expected row on that page using this format:',
        '  "row_N": { "error": "Page unreadable — could not extract answer. Please check scan quality." }',
        '- If only part of a row is unreadable (e.g. torn edge, heavy shadow), output what ',
        '  you could read and mark the unreadable slot as "unclear".',
        '- Process ALL pages before writing any output.',
        '',
        '════════════════════════════════════',
        'ROW DETECTION RULES',
        '════════════════════════════════════',
        'A "row" is one horizontal band of student-written content on the page.',
        '- Each question or sub-question that occupies its own horizontal line = one row.',
        '- If a question has multiple answer slots side by side on the same line, they all ',
        '  belong to the same row — output them comma-separated, left to right.',
        '- If a question spans multiple printed lines (e.g. a match-the-following block or a ',
        '  multi-line pattern), treat the entire block as ONE row.',
        '- Blank printed lines with no student writing = null for that row.',
        '',
        '════════════════════════════════════',
        'WHAT TO CAPTURE (student output only)',
        '════════════════════════════════════',
        '',
        '1. BOXES / BLANKS — Handwritten digits, letters, or words inside rectangular/square ',
        '   boxes or on blank lines. Read exactly what the student wrote. Do not correct or normalise.',
        '',
        '2. FILL-IN-THE-BLANK (no box) — Handwritten characters written on a printed underline ',
        '   or in a gap between printed words. Each gap = one slot; read left to right.',
        '',
        '3. COMPARISON SYMBOLS — Handwritten >, <, or = placed between two numbers or objects.',
        '   Output the symbol exactly as written.',
        '',
        '4. MATCH-THE-FOLLOWING — Lines drawn by the student connecting left column to right column.',
        '   Output as: "A→3, B→1, C→2" (use printed labels). Treat the full block as one row.',
        '',
        '5. PATTERN COMPLETION — Printed sequence with blank slots. Output only what the student ',
        '   wrote or drew in the blank slots, left to right, comma-separated.',
        '   If the student drew a shape, name it (see rule 7).',
        '',
        '6. CIRCLED ANSWER (single item) — Output the label or text of the circled item.',
        '   If the item has no label and there are two images side by side, output "left" or "right" ',
        '   based on horizontal position on the page.',
        '',
        '7. DRAWN / IDENTIFIED SHAPES — Identify by common name:',
        '   heart, star, circle, square, triangle, rectangle, oval, diamond, arrow, ',
        '   or "unknown shape" if unrecognisable.',
        '',
        '8. LARGEST / SMALLEST / MORE / LESS (two-image questions) — Output "left" or "right" ',
        '   for whichever image the student circled. If ambiguous, output "unclear".',
        '',
        '9. EMPTY / UNANSWERED — No writing at all → null. Smudge or stray mark only → "unclear".',
        '',
        '════════════════════════════════════',
        'PRINTED QUESTION TEXT — capture this too',
        '════════════════════════════════════',
        'For each row, also capture the printed question text exactly as written on the sheet',
        '(the question/instruction the student was answering) — this is used ONLY to double-check',
        'that the row was matched to the right question downstream; it does not replace the',
        'system\'s own record of the question. Keep it short: the question sentence or prompt itself,',
        'not surrounding decorative text. If a printed question number precedes it (e.g. "3."), you',
        'may include it. Do not paraphrase or translate — transcribe the printed text as-is.',
        '',
        '════════════════════════════════════',
        'WHAT NOT TO CAPTURE (besides the question text above)',
        '════════════════════════════════════',
        '- Page-level instructions/headers not tied to a specific row, option labels, example digits, ',
        '  decorative borders, school name, page numbers, class/grade labels.',
        '- Printed images or diagrams (reference them only to determine left vs right ',
        '  for a circled answer).',
        '',
        '════════════════════════════════════',
        'OUTPUT FORMAT',
        '════════════════════════════════════',
        'Return a single JSON object with:',
        '- A "_meta" key describing pages received and any page-level issues.',
        '- One key per row: "row_1", "row_2", … "row_N" — continuous across all pages.',
        '',
        'Each row value is either:',
        '- An object: {"question": "<printed question text>", "answer": "<student\'s answer, or null if blank>"}',
        '- An object with an "error" key (row belongs to an unreadable page)',
        '',
        'Example (2-page sheet, page 2 unreadable):',
        '{',
        '  "_meta": {',
        '    "total_pages_received": 2,',
        '    "pages_processed": [1],',
        '    "page_errors": {',
        '      "page_2": "Unreadable — could not extract answers. Please check scan quality."',
        '    }',
        '  },',
        '  "row_1": {"question": "Fill in the boxes: 3 + 4 = __, 5 - 2 = __, 8 + 1 = __", "answer": "7, null, 9"},',
        '  "row_2": {"question": "Compare: 12 __ 9", "answer": ">"},',
        '  "row_3": {"question": "Circle the larger number.", "answer": "left"},',
        '  "row_4": {"question": "Match the following.", "answer": "A→3, B→1, C→2"},',
        '  "row_5": {"question": "Circle the shapes shown.", "answer": "circle, square, circle"},',
        '  "row_6": {"question": "Draw the shape described.", "answer": "heart"},',
        '  "row_7": {"question": "What is 9 + 6?", "answer": "unclear"},',
        '  "row_8": {"question": "What is 15 - 8?", "answer": null},',
        '  "row_9": { "error": "Page unreadable — could not extract answer. Please check scan quality." },',
        '  "row_10": { "error": "Page unreadable — could not extract answer. Please check scan quality." }',
        '}',
        '',
        'Rules:',
        '- Output ONLY the JSON object. No prose, no markdown fences, no commentary.',
        '- Preserve exactly what the student wrote. Do not compute, correct, or normalise the answer.',
        '- Transcribe the question text as printed — do not paraphrase, translate, or solve it.',
        '- For LEFT/RIGHT answers, base the decision purely on horizontal position on that page.',
        '- If you cannot confidently read a character, output "unclear" — do not guess.',
        '- Never invent rows that do not exist on the physical sheet.',
        '- Process ALL pages before writing any output.',
              ].join('\n');

      const asked = provider === GOOGLE
        ? await askGoogle(modelName, apiKey, ocrPrompt, imageBase64s, signal)
        : await askOllama(modelName, apiKey, ocrPrompt, imageBase64s, signal);
      if ('error' in asked) return { status: 502, body: { error: asked.error } };
      const { rawText } = asked;
      // Parse the model's row_N schema. Keep the existing flat `answers[]`
              // shape stable for downstream consumers (the IcrTwoStageScan ->
              // IcrScanner pipeline reads answers[] by index), and additionally
              // derive a parallel `extractedQuestions[]` array (same index
              // alignment) — the printed question text the model read next to
              // each answer. This is NOT used to replace the system's own
              // known question for that row; it exists purely so a caller can
              // flag a mismatch if the model's row segmentation drifted (e.g.
              // it skipped or merged a row), catching a misaligned answer
              // before it reaches scoring.
              let flatAnswers: string[] | null = null;
              let extractedQuestions: string[] | null = null;
              let parseError: string | null = null;
              let pageErrors: Record<string, string> | null = null;
              let meta: any = null;
              if (rawText) {
                // Strip ```json / ``` fences if the model wrapped anyway.
                const stripped = rawText
                  .replace(/^```(?:json)?\s*/i, '')
                  .replace(/\s*```\s*$/i, '')
                  .trim();
                try {
                  const parsed = JSON.parse(stripped);
                  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    meta = parsed._meta ?? null;
                    pageErrors = (meta && typeof meta.page_errors === 'object') ? meta.page_errors : null;
                    // Collect every "row_N" key in numeric order. Anything that
                    // isn't a row_N key is ignored — the prompt's spec says row_1
                    // ... row_N are the only data entries; _meta is metadata.
                    const rowKeys = Object.keys(parsed)
                      .filter(k => /^row_\d+$/.test(k))
                      .sort((a, b) => parseInt(a.slice(4), 10) - parseInt(b.slice(4), 10));
                    if (rowKeys.length > 0) {
                      flatAnswers = [];
                      extractedQuestions = [];
                      rowKeys.forEach(k => {
                        const v = parsed[k];
                        if (v === null || v === undefined) {
                          flatAnswers!.push('');
                          extractedQuestions!.push('');
                          return;
                        }
                        if (typeof v === 'object' && v && 'error' in v) {
                          // Per-page error — emit a sentinel token so the verify
                          // UI can show it. Use the literal "unclear" so the
                          // existing post-processing handles it consistently.
                          flatAnswers!.push('unclear');
                          extractedQuestions!.push('');
                          return;
                        }
                        // New schema: {"question": "...", "answer": "..."}.
                        // Fall back to treating the whole value as the answer
                        // (old schema / model didn't follow the new format)
                        // so a prompt regression degrades gracefully instead
                        // of losing the row entirely.
                        if (typeof v === 'object' && v && 'answer' in v) {
                          const ans = v.answer;
                          flatAnswers!.push(ans === null || ans === undefined ? '' : String(ans));
                          extractedQuestions!.push(typeof v.question === 'string' ? v.question : '');
                        } else {
                          flatAnswers!.push(String(v));
                          extractedQuestions!.push('');
                        }
                      });
                    } else {
                      parseError = 'model output did not contain any row_N keys';
                    }
                  } else {
                    parseError = 'model output was not a JSON object';
                  }
                } catch (e: any) {
                  parseError = 'JSON parse failed: ' + (e?.message || String(e));
                }
              } else {
                parseError = 'empty model output';
              }
      // Build a flat token list (whitespace split) for the existing
      // downstream consumers (Verify table + flat-answers fill).
      const tokens = rawText
        .split(/\s+/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(text => ({ text, confidence: 0.7 }));
      return {
                status: 200, body: {
                  success: true,
                  provider,
                  model: modelName,
                  mimeUsed,
                  // The cleaned, flat answer list — exactly what the verify UI consumes.
                  answers: flatAnswers || [],
                  // Parallel array (same index alignment as `answers`) of the
                  // printed question text the model read next to each answer.
                  // For validation/mismatch-flagging against the system's own
                  // known question for that row — never used to replace it.
                  extractedQuestions: extractedQuestions || [],
                  // Keep raw text + tokens for the OCR analysis preview pane.
                  extractedText: rawText,
                  extractedTokens: tokens,
                  rawOcrText: rawText,
                  // New-prompt metadata: page-level errors (e.g. unreadable pages
                  // the model couldn't read) and the model's _meta block. The UI
                  // can show a banner per error page.
                  pageErrors: pageErrors || {},
                  meta: meta || null,
                  // When JSON parsing fails we still want the UI to show the raw text
                  // and an explicit warning — the question-classifier flow can then
                  // try to parse it client-side as a fallback.
                  structured: flatAnswers != null,
                  structuredError: parseError,
                  expectedCount: expectedCount ?? null,
                  countMismatch: (typeof expectedCount === 'number' && expectedCount > 0 && flatAnswers != null)
                    ? flatAnswers.length !== expectedCount
                    : null,
                  processingTimeMs: Date.now() - t0,
                }
              };
    }

    return { status: 400, body: { error: 'Unknown provider: ' + provider } };
  } catch (e: any) {
    return { status: 500, body: { error: 'Cloud OCR failed: ' + (e && e.message ? e.message : String(e)) } };
  }
};
