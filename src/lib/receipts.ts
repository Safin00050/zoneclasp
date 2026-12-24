import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { hasDatabaseUrl, sql } from "./db";
import { tokenSecret } from "./session";
import type { Receipt } from "./types";

const memory = globalThis as unknown as {
  receiptMemory?: Map<string, Receipt>;
  pendingMemory?: Map<string, Receipt>;
  savedCounts?: Map<string, { day: string; count: number }>;
};
const RECEIPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PENDING_TTL_MS = 30 * 60 * 1000;
export const SAVED_RECEIPTS_PER_DAY = 8;
export const MAX_RECEIPT_BYTES = 160_000;

function memoryStore(): Map<string, Receipt> {
  memory.receiptMemory ??= new Map();
  return memory.receiptMemory;
}

function pendingStore(): Map<string, Receipt> {
  memory.pendingMemory ??= new Map();
  return memory.pendingMemory;
}

function savedCountStore(): Map<string, { day: string; count: number }> {
  memory.savedCounts ??= new Map();
  return memory.savedCounts;
}

export function newReceiptId(): string {
  return randomBytes(9).toString("base64url");
}

function hmacFor(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function encodeReceipt(receipt: Receipt): string {
  return gzipSync(Buffer.from(JSON.stringify(receipt), "utf8")).toString("base64url");
}

export async function encodeSignedReceipt(receipt: Receipt): Promise<string> {
  const body = encodeReceipt(receipt);
  const sig = hmacFor(await tokenSecret(), body);
  return `${body}.${sig}`;
}

export async function decodeSignedReceipt(token: string | null | undefined): Promise<Receipt | null> {
  if (!token || token.length > 48_000) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sig) return null;
  const expected = hmacFor(await tokenSecret(), body);
  if (!safeEqual(sig, expected)) return null;
  return decodeRawReceipt(body);
}

function decodeRawReceipt(body: string): Receipt | null {
  if (!body || body.length > 48_000) return null;
  try {
    const raw = gunzipSync(Buffer.from(body, "base64url")).toString("utf8");
    if (raw.length > 320_000) return null;
    const parsed = JSON.parse(raw) as Receipt;
    return isReceipt(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function decodeReceipt(token: string): Promise<Receipt | null> {
  if (!token || token.length > 48_000) return null;
  if (token.includes(".")) {
    return decodeSignedReceipt(token);
  }
  return decodeRawReceipt(token);
}

export function isReceipt(value: unknown): value is Receipt {
  if (!value || typeof value !== "object") return false;
  const receipt = value as Receipt;
  if (typeof receipt.id !== "string" || !/^[A-Za-z0-9_-]{6,32}$/.test(receipt.id)) return false;
  if (typeof receipt.domain !== "string" || typeof receipt.createdAt !== "string") return false;
  if (receipt.kind !== "lookup" && receipt.kind !== "attested") return false;
  if (!receipt.lookup || !Array.isArray(receipt.lookup.checks)) return false;
  if (JSON.stringify(receipt).length > MAX_RECEIPT_BYTES) return false;
  return true;
}

function asReceipt(payload: Receipt | string): Receipt | null {
  try {
    const receipt = typeof payload === "string" ? (JSON.parse(payload) as Receipt) : payload;
    return isReceipt(receipt) ? receipt : null;
  } catch {
    return null;
  }
}

export async function storePending(tokenId: string, receipt: Receipt): Promise<void> {
  pendingStore().set(tokenId, receipt);
  if (!hasDatabaseUrl()) return;
  await sql(
    `insert into pending_results (token_id, payload, expires_at)
     values ($1, $2::jsonb, now() + ($3::text || ' milliseconds')::interval)
     on conflict (token_id) do update set
       payload = excluded.payload,
       expires_at = excluded.expires_at`,
    [tokenId, JSON.stringify(receipt), String(PENDING_TTL_MS)],
  );
}

export async function readPending(tokenId: string): Promise<Receipt | null> {
  const cached = pendingStore().get(tokenId);
  if (cached) return cached;
  if (!hasDatabaseUrl()) return null;
  const rows = await sql<{ payload: Receipt | string }>(
    "select payload from pending_results where token_id = $1 and expires_at > now()",
    [tokenId],
  );
  const receipt = rows[0] ? asReceipt(rows[0].payload) : null;
  if (receipt) pendingStore().set(tokenId, receipt);
  return receipt;
}

export async function countSavedToday(owner: string): Promise<number> {
  if (!hasDatabaseUrl()) {
    const day = new Date().toISOString().slice(0, 10);
    const entry = savedCountStore().get(owner);
    return entry && entry.day === day ? entry.count : 0;
  }
  const rows = await sql<{ count: string | number }>(
    `select count(*)::int as count
     from saved_receipts
     where owner_key = $1 and created_at > now() - interval '1 day'`,
    [owner],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function saveReceipt(receipt: Receipt, owner: string): Promise<void> {
  memoryStore().set(receipt.id, receipt);
  if (!hasDatabaseUrl()) {
    const day = new Date().toISOString().slice(0, 10);
    const entry = savedCountStore().get(owner);
    const nextCount = entry && entry.day === day ? entry.count + 1 : 1;
    savedCountStore().set(owner, { day, count: nextCount });
    return;
  }
  await sql("delete from saved_receipts where expires_at <= now()");
  await sql(
    `insert into saved_receipts (id, owner_key, created_at, expires_at, payload)
     values ($1, $2, $3, now() + ($4::text || ' milliseconds')::interval, $5::jsonb)
     on conflict (id) do update set payload = excluded.payload, expires_at = excluded.expires_at`,
    [receipt.id, owner, receipt.createdAt, String(RECEIPT_TTL_MS), JSON.stringify(receipt)],
  );
}

export async function getReceipt(id: string): Promise<Receipt | null> {
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(id)) return null;
  const cached = memoryStore().get(id);
  if (cached) return cached;
  if (!hasDatabaseUrl()) return null;
  try {
    const rows = await sql<{ payload: Receipt | string }>(
      "select payload from saved_receipts where id = $1 and expires_at > now()",
      [id],
    );
    const receipt = rows[0] ? asReceipt(rows[0].payload) : null;
    if (receipt) memoryStore().set(id, receipt);
    return receipt;
  } catch {
    return null;
  }
}

export async function listDomainReceipts(domain: string): Promise<Receipt[]> {
  return [...memoryStore().values()]
    .filter((receipt) => receipt.domain === domain)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
