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

export function visionModelName(provider = visionProvider()): string {
  return provider === 'google'
    ? (process.env.GEMMA_MODEL || 'gemma-4-31b-it')
    : (process.env.OLLAMA_MODEL || 'gemma4:cloud');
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
  signal?: AbortSignal;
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
    signal: req.signal,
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

/** Photos can be PNG or WebP even when the caller says JPEG; the first bytes tell. */
const imageType = (base64: string, fallback: string) =>
  base64.startsWith('iVBOR') ? 'image/png' : base64.startsWith('UklG') ? 'image/webp' : base64.startsWith('/9j/') ? 'image/jpeg' : fallback;

/** The free Google service is often briefly too busy (503). Wait and ask again before giving up. */
const BUSY_RETRIES = 4;
const busyWaitMs = () => Number(process.env.GEMINI_BUSY_WAIT_MS ?? 15_000);

async function callGoogle(req: VisionRequest): Promise<VisionResponse> {
  const base = (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(visionModelName('google'))}:generateContent`;
  const mime = req.mimeType || 'image/jpeg';
  const ask = () => fetch(url, {
    method: 'POST',
    signal: req.signal,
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
  let res = await ask();
  for (let i = 0; i < BUSY_RETRIES && res.status === 503; i++) {
    await new Promise(r => setTimeout(r, busyWaitMs()));
    res = await ask();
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
