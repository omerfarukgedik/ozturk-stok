import type { Context } from "hono";
import type { DB } from "./db";

/** Turkish-aware search key: lower-case and ASCII-fold so "ÇÖP" matches "cop". */
export function searchKey(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/i̇/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

export function bad(msg: string): never {
  throw new HttpError(400, msg);
}
export function notFound(msg = "Kayıt bulunamadı"): never {
  throw new HttpError(404, msg);
}

export function int(v: unknown, field: string, opts: { min?: number } = {}): number {
  const n = typeof v === "string" ? Number(v) : (v as number);
  if (typeof n !== "number" || !Number.isFinite(n)) bad(`${field} geçersiz`);
  const r = Math.round(n);
  if (opts.min !== undefined && r < opts.min) bad(`${field} en az ${opts.min} olmalı`);
  return r;
}

export function num(v: unknown, field: string, opts: { positive?: boolean } = {}): number {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : (v as number);
  if (typeof n !== "number" || !Number.isFinite(n)) bad(`${field} geçersiz`);
  if (opts.positive && n <= 0) bad(`${field} sıfırdan büyük olmalı`);
  return n;
}

export function str(v: unknown, max = 200): string {
  if (v === undefined || v === null) return "";
  return String(v).trim().slice(0, max);
}

export async function body<T = Record<string, unknown>>(c: Context): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    bad("İstek gövdesi okunamadı");
  }
}

export function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export type Ctx = {
  db: DB;
  emit: (topic: string) => void;
  dataDir: string;
  baseDir: string;
};
