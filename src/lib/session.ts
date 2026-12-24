import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { hasDatabaseUrl, sql } from "./db";

export const SESSION_COOKIE = "zc_session";
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

type Session = { id: string; exp: number };

const secretCache = globalThis as unknown as { zoneclaspTokenSecret?: string };

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function tokenSecret(): Promise<string> {
  const fromEnv = process.env.ZONECLASP_TOKEN_SECRET?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (secretCache.zoneclaspTokenSecret) return secretCache.zoneclaspTokenSecret;

  if (!hasDatabaseUrl()) {
    secretCache.zoneclaspTokenSecret = randomBytes(32).toString("base64url");
    return secretCache.zoneclaspTokenSecret;
  }

  const existing = await sql<{ value: string }>("select value from app_secrets where name = $1", ["session"]);
  if (existing[0]?.value) {
    secretCache.zoneclaspTokenSecret = existing[0].value;
    return existing[0].value;
  }

  const created = randomBytes(32).toString("base64url");
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    ["session", created],
  );
  const stored = await sql<{ value: string }>("select value from app_secrets where name = $1", ["session"]);
  const value = stored[0]?.value || created;
  secretCache.zoneclaspTokenSecret = value;
  return value;
}

export async function issueSession(): Promise<{ token: string; session: Session }> {
  const session = {
    id: randomBytes(16).toString("base64url"),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payload = `${session.id}.${session.exp}`;
  const token = `${payload}.${sign(await tokenSecret(), payload)}`;
  return { token, session };
}

export async function verifySessionToken(token: string | null | undefined): Promise<Session | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, expText, signature] = parts;
  if (!id || !/^[A-Za-z0-9_-]{16,32}$/.test(id) || !/^\d{10,16}$/.test(expText) || !signature) return null;
  const exp = Number(expText);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  const payload = `${id}.${expText}`;
  const expected = sign(await tokenSecret(), payload);
  if (!safeEqual(signature, expected)) return null;
  return { id, exp };
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function readSession(request: Request): Promise<Session | null> {
  const header = request.headers.get("x-zoneclasp-token");
  const cookie = readCookie(request, SESSION_COOKIE);
  return (await verifySessionToken(header)) ?? (await verifySessionToken(cookie));
}

export function sessionCookie(token: string, request: Request): string {
  const proto = request.headers.get("x-forwarded-proto");
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export async function ownerKey(value: string): Promise<string> {
  return createHmac("sha256", await tokenSecret()).update(value).digest("base64url");
}
