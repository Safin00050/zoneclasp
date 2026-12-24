import { NextResponse } from "next/server";
import { readSession } from "./session";

export function rejectCrossSite(request: Request): NextResponse | null {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");

  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "This request must come from the Zoneclasp page." }, { status: 403 });
  }

  if (!origin || origin === "null") {
    return NextResponse.json({ error: "This request must come from the Zoneclasp page." }, { status: 403 });
  }

  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return NextResponse.json({ error: "This request must come from the Zoneclasp page." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "This request must come from the Zoneclasp page." }, { status: 403 });
  }

  return null;
}

export async function requirePageSession(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return { error: blocked, session: null };
  const session = await readSession(request);
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Reload the page, then try the check again." },
        { status: 401 },
      ),
      session: null,
    };
  }
  return { error: null, session };
}

export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const length = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(length) && length > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: "That request is too large." }, { status: 413 }),
    };
  }
  const raw = await request.text();
  if (raw.length > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: "That request is too large." }, { status: 413 }),
    };
  }
  if (!raw.trim()) {
    return { ok: true, value: {} };
  }
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Send a JSON body." }, { status: 400 }),
    };
  }
}
