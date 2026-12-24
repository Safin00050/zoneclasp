import { NextResponse } from "next/server";
import { clientKey, takeSharedToken } from "@/lib/rate-limit";
import { issueSession, readSession, sessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await takeSharedToken(`session:${clientKey(request)}`, 30, 60_000))) {
    return NextResponse.json({ error: "Too many page loads. Wait a minute and try again." }, { status: 429 });
  }

  const existing = await readSession(request);
  if (existing) {
    return NextResponse.json({ ready: true });
  }

  const issued = await issueSession();
  const response = NextResponse.json({ ready: true });
  response.headers.set("Set-Cookie", sessionCookie(issued.token, request));
  return response;
}
