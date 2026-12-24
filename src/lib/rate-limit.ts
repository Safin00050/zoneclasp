import { hasDatabaseUrl, sql } from "./db";
import { ownerKey } from "./session";

type Bucket = { count: number; resetAt: number };

const state = globalThis as unknown as {
  rateLimitBuckets?: Map<string, Bucket>;
  proofUsageMemory?: Map<string, number>;
};

const buckets = (state.rateLimitBuckets ??= new Map<string, Bucket>());
const proofUsage = (state.proofUsageMemory ??= new Map<string, number>());

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "local";
  return raw.slice(0, 64) || "local";
}

export function takeToken(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

export async function takeSharedToken(
  key: string,
  limit: number,
  windowMs: number,
  failClosed = false,
): Promise<boolean> {
  const hashed = await ownerKey(key);
  const memoryOk = takeToken(hashed, limit, windowMs);
  if (!memoryOk) return false;
  if (!hasDatabaseUrl()) return true;
  try {
    const rows = await sql<{ count: number }>(
      `insert into rate_limits (key, count, reset_at)
       values ($1, 1, now() + ($2::text || ' milliseconds')::interval)
       on conflict (key) do update set
         count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
         reset_at = case
           when rate_limits.reset_at <= now() then now() + ($2::text || ' milliseconds')::interval
           else rate_limits.reset_at
         end
       returning count`,
      [hashed, String(windowMs)],
    );
    return (rows[0]?.count ?? 1) <= limit;
  } catch {
    return failClosed ? false : memoryOk;
  }
}

export const DAILY_PROOF_CAP = 20;

export async function takeProofSlot(checks: number): Promise<boolean> {
  if (checks <= 0 || checks > 5) return false;
  if (!hasDatabaseUrl()) {
    const day = new Date().toISOString().slice(0, 10);
    const current = proofUsage.get(day) ?? 0;
    if (current + checks > DAILY_PROOF_CAP) return false;
    proofUsage.set(day, current + checks);
    return true;
  }
  try {
    await sql(
      `insert into proof_usage (day, count) values (current_date, 0)
       on conflict (day) do nothing`,
    );
    const rows = await sql<{ count: number }>(
      `update proof_usage
       set count = count + $1
       where day = current_date and count + $1 <= $2
       returning count`,
      [checks, DAILY_PROOF_CAP],
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}
