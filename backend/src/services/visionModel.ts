// The vision model that reads handwriting on scanned answer sheets.
//
// Default (unchanged): Ollama Cloud / a local Ollama server, configured with
// OLLAMA_API_KEY, OLLAMA_API_URL and OLLAMA_MODEL.
//
// Set VISION_PROVIDER=google to use Gemma through the Google Gemini API
// instead (key from Google AI Studio). It reuses GEMINI_API_KEY, the same key
// the text-evaluation code already reads. Optional: GEMMA_MODEL (default
// gemma-4-31b-it) and GEMINI_API_URL (default https://generativelanguage.googleapis.com).
//
// Callers get the model's text back and parse it themselves, so the scan flow
// above this module does not change.

export type VisionProvider = 'ollama' | 'google';

export function visionProvider(): VisionProvider {
  return (process.env.VISION_PROVIDER || '').trim().toLowerCase() === 'google' ? 'google' : 'ollama';
}

export function visionModelName(): string {
  return visionProvider() === 'google'
    ? (process.env.GEMMA_MODEL || 'gemma-4-31b-it')
    : (process.env.OLLAMA_MODEL || 'gemma4:cloud');
}

/** Short name for messages and the OCR engine label. */
export function visionLabel(): string {
  return visionProvider() === 'google' ? 'Google Gemini API' : 'Ollama Cloud';
}

/** The key for the active provider, or undefined when it is not set. */
export function visionEnvKey(): string | undefined {
  if (visionProvider() === 'google') return process.env.GEMINI_API_KEY || undefined;
  return undefined; // Ollama keys also come from the saved config; the caller handles that.
}

export interface VisionRequest {
  prompt: string;
  imagesBase64: string[];
  /** MIME type of the images; the rasterized pages are JPEG. */
  mimeType?: string;
  apiKey: string;
}

export interface VisionResponse {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

export async function callVisionModel(req: VisionRequest): Promise<VisionResponse> {
  return visionProvider() === 'google' ? callGoogle(req) : callOllama(req);
}

async function callOllama(req: VisionRequest): Promise<VisionResponse> {
  const apiBase = process.env.OLLAMA_API_URL || 'https://ollama.com/api/chat';
  const res = await fetch(apiBase, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + req.apiKey },
    body: JSON.stringify({
      model: visionModelName(),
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

function retryDelayMs(attempt: number): number {
  const base = Number(process.env.VISION_RETRY_DELAY_MS);
  const unit = Number.isFinite(base) && base >= 0 ? base : 2000;
  return unit * attempt; // 2 s, then 4 s
}

async function callGoogle(req: VisionRequest): Promise<VisionResponse> {
  let last: VisionResponse = { ok: false, status: 0, text: '', error: 'no attempt made' };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    last = await callGoogleOnce(req);
    if (last.ok || !RETRYABLE_STATUS.has(last.status) || attempt === MAX_ATTEMPTS) return last;
    await new Promise(resolve => setTimeout(resolve, retryDelayMs(attempt)));
  }
  return last;
}

async function callGoogleOnce(req: VisionRequest): Promise<VisionResponse> {
  const base = (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(visionModelName())}:generateContent`;
  const mime = req.mimeType || 'image/jpeg';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': req.apiKey },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { text: req.prompt },
          ...req.imagesBase64.map(data => ({ inline_data: { mime_type: mime, data } })),
        ],
      }],
      // No JSON-mode flag: Gemma's support for it is not documented. The prompt asks
      // for JSON and the callers already strip ```json fences.
      generationConfig: { temperature: 0 },
    }),
  });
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
