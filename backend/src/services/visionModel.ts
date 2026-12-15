// The vision model that reads handwriting on scanned answer sheets.
//
// Default (unchanged): Ollama Cloud / a local Ollama server, configured with
// OLLAMA_API_KEY, OLLAMA_API_URL and OLLAMA_MODEL.
//
// Set VISION_PROVIDER=google to use Gemma through the Google Gemini API
// instead (key from Google AI Studio). It reuses GEMINI_API_KEY, the same key
// the text-evaluation code already reads. Optional: GEMMA_MODEL (default
// gemma-4-31b-it), GEMMA_FALLBACK_MODEL (default gemma-4-26b-a4b-it; retries
// alternate between the two so one overloaded model does not fail the scan) and
// GEMINI_API_URL (default https://generativelanguage.googleapis.com).
//
// Callers get the model's text back and parse it themselves, so the scan flow
// above this module does not change.

export type VisionProvider = 'ollama' | 'google';

export function visionProvider(): VisionProvider {
  return (process.env.VISION_PROVIDER || '').trim().toLowerCase() === 'google' ? 'google' : 'ollama';
}

export function visionModelName(provider = visionProvider()): string {
  return provider === 'google'
    ? (process.env.GEMMA_MODEL || 'gemma-4-31b-it')
    : (process.env.OLLAMA_MODEL || 'gemma4:cloud');
}

/** Models to try, in order. Retries alternate between them (Google only). */
export function visionModelCandidates(provider: VisionProvider = visionProvider()): string[] {
  if (provider !== 'google') return [visionModelName(provider)];
  const primary = visionModelName('google');
  const other = primary === 'gemma-4-26b-a4b-it' ? 'gemma-4-31b-it' : 'gemma-4-26b-a4b-it';
  const fallback = (process.env.GEMMA_FALLBACK_MODEL || other).trim();
  return fallback && fallback !== primary ? [primary, fallback] : [primary];
}

/** Short name for messages and the OCR engine label. */
export function visionLabel(provider = visionProvider()): string {
  return provider === 'google' ? 'Google Gemini API' : 'Ollama Cloud';
}

/** The key for the active provider, or undefined when it is not set. */
export function visionEnvKey(provider = visionProvider()): string | undefined {
  if (provider === 'google') return process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || undefined;
  return undefined; // Ollama keys also come from the saved config; the caller handles that.
}

export interface VisionRequest {
  prompt: string;
  imagesBase64: string[];
  /** MIME type of the images; the rasterized pages are JPEG. */
  mimeType?: string;
  apiKey: string;
  /** Defaults to VISION_PROVIDER. Superadmin scan tests may pick the other one. */
  provider?: VisionProvider;
  /** Time for the whole call. A paper of many pages needs more than the default. */
  timeoutMs?: number;
}

export interface VisionResponse {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

export async function callVisionModel(req: VisionRequest): Promise<VisionResponse> {
  return (req.provider ?? visionProvider()) === 'google' ? callGoogle(req) : callOllama(req);
}

async function callOllama(req: VisionRequest): Promise<VisionResponse> {
  const apiBase = process.env.OLLAMA_API_URL || 'https://ollama.com/api/chat';
  const res = await fetch(apiBase, {
    method: 'POST',
    signal: req.timeoutMs ? AbortSignal.timeout(req.timeoutMs) : undefined,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + req.apiKey },
    body: JSON.stringify({
      model: visionModelName('ollama'),
      messages: [{ role: 'user', content: req.prompt, images: req.imagesBase64 }],
      // Force valid JSON; without it the model may wrap the answer in fences or prose.
      format: 'json',
      stream: false,
    }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, status: res.status, text: '', error: (json && json.error) || ('HTTP ' + res.status) };
  }
  return { ok: true, status: res.status, text: json?.message?.content ? String(json.message.content) : '' };
}

// Google answers 429/500/503/504 when it is overloaded or rate limiting. These
// usually clear within seconds, so retry a couple of times before giving up.
const RETRYABLE_STATUS = new Set([429, 500, 503, 504]);
const MAX_ATTEMPTS = 3;

// The website's reverse proxy gives up after about 60 s and returns an HTML page
// the browser cannot read. Answer with a clear error before that happens: the
// whole call (all attempts together) gets this budget. VISION_TIMEOUT_MS overrides.
function timeBudgetMs(): number {
  const v = Number(process.env.VISION_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 ? v : 50_000;
}

function retryDelayMs(attempt: number): number {
  const base = Number(process.env.VISION_RETRY_DELAY_MS);
  const unit = Number.isFinite(base) && base >= 0 ? base : 2000;
  return unit * attempt; // 2 s, then 4 s
}

/** Photos can be PNG or WebP even when the caller says JPEG; the first bytes tell. */
const imageType = (base64: string, fallback: string) =>
  base64.startsWith('iVBOR') ? 'image/png' : base64.startsWith('UklG') ? 'image/webp' : base64.startsWith('/9j/') ? 'image/jpeg' : fallback;

async function callGoogle(req: VisionRequest): Promise<VisionResponse> {
  const deadline = Date.now() + (req.timeoutMs ?? timeBudgetMs());
  let last: VisionResponse = { ok: false, status: 0, text: '', error: 'no attempt made' };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const models = visionModelCandidates('google');
    last = await callGoogleOnce(req, remaining, models[(attempt - 1) % models.length]);
    if (last.ok || !RETRYABLE_STATUS.has(last.status) || attempt === MAX_ATTEMPTS) return last;
    const wait = retryDelayMs(attempt);
    if (Date.now() + wait >= deadline) return last; // no time left for another try
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  return last.status === 0
    ? { ok: false, status: 504, text: '', error: 'The scanning service took too long to answer. Please try again in a minute.' }
    : last;
}

async function callGoogleOnce(req: VisionRequest, timeoutMs: number, model: string): Promise<VisionResponse> {
  const base = (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const mime = req.mimeType || 'image/jpeg';
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': req.apiKey },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: req.prompt },
            ...req.imagesBase64.map(data => ({ inline_data: { mime_type: imageType(data, mime), data } })),
          ],
        }],
        // No JSON-mode flag: Gemma's support for it is not documented. The prompt asks
        // for JSON and the callers already strip ```json fences.
        generationConfig: { temperature: 0 },
      }),
    });
  } catch (e: any) {
    // AbortSignal.timeout rejects with a TimeoutError; anything else is a network failure.
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return { ok: false, status: timedOut ? 504 : 502, text: '', error: timedOut ? 'The scanning service took too long to answer. Please try again in a minute.' : 'Could not reach the scanning service: ' + (e?.message || e) };
  }
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, status: res.status, text: '', error: json?.error?.message || ('HTTP ' + res.status) };
  }
  const blocked = json?.promptFeedback?.blockReason;
  if (blocked) return { ok: false, status: 422, text: '', error: 'The request was blocked: ' + blocked };
  // Join the answer parts; skip any "thought" parts a reasoning model may emit.
  const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter(p => p && typeof p.text === 'string' && !p.thought).map(p => p.text).join('');
  return { ok: true, status: res.status, text };
}
