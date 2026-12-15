// Styles and the server call shared by the Diagnostic papers and Scan test tabs.

import { apiFetch } from '../../../services/apiClient';

export const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3';
export const heading = 'text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400';
export const primary = 'flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed';
export const secondary = 'flex items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed';
export const iconButton = 'rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100 disabled:opacity-50';
export const errorBox = 'whitespace-pre-line rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200';
export const noticeBox = 'rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200';

/** Calls the API and throws an Error holding the server's messages when it refuses. */
export async function request(path: string, method = 'GET', body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await apiFetch(path, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Could not reach the server.');
  }
  if (res.ok) return res;
  const reply = await res.json().catch(() => null);
  throw new Error(Array.isArray(reply?.errors) ? reply.errors.join('\n') : reply?.error ?? `The server refused the request (${res.status}).`);
}

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');
