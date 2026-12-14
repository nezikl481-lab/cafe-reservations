// Small helpers shared by the guest page (app.ts) and the staff panel (admin.ts).

import type { ApiError } from "./types.js";

/** querySelector that fails loudly if the element is missing, so the result is never null. */
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);
  return el;
}

export function $$<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** Escape text before putting it into innerHTML (protects against XSS). */
export const esc = (value: unknown): string => String(value ?? "").replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);

/** Local date as YYYY-MM-DD (toISOString would use UTC and can show yesterday). */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Turn a FastAPI error body into one readable message. */
export function errorMessage(body: ApiError | null, status: number): string {
  const detail = body?.detail;
  if (Array.isArray(detail)) return detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join(", ");
  return detail || `Błąd ${status}`;
}

/** Narrow an unknown catch value to a message. */
export const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));
