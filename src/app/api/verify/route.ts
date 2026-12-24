import { NextResponse } from "next/server";
import { verifyBundle } from "@/lib/primus";
import { readJsonBody } from "@/lib/guard";
import { clientKey, takeSharedToken } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await takeSharedToken(`verify:${clientKey(request)}`, 40, 60_000))) {
    return NextResponse.json({ error: "Too many verify requests. Wait a minute and try again." }, { status: 429 });
  }

  const parsed = await readJsonBody(request, 400_000);
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, reason: "Send a JSON bundle under the size limit." },
      { status: parsed.response.status },
    );
  }

  const result = await verifyBundle(parsed.value);
  return NextResponse.json(result);
}
