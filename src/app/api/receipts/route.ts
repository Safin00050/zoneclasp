import { NextResponse } from "next/server";
import { cleanAuditRef } from "@/lib/domain";
import { readJsonBody, requirePageSession } from "@/lib/guard";
import { clientKey, takeSharedToken } from "@/lib/rate-limit";
import {
  countSavedToday,
  decodeSignedReceipt,
  encodeSignedReceipt,
  readPending,
  SAVED_RECEIPTS_PER_DAY,
  saveReceipt,
} from "@/lib/receipts";
import { ownerKey } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requirePageSession(request);
  if (gate.error || !gate.session) return gate.error;

  const ip = clientKey(request);
  if (!(await takeSharedToken(`save:ip:${ip}`, SAVED_RECEIPTS_PER_DAY, 24 * 60 * 60_000, true))) {
    return NextResponse.json(
      { error: "This network has saved as many receipts as the demo allows today." },
      { status: 429 },
    );
  }
  if (!(await takeSharedToken(`save:token:${gate.session.id}`, SAVED_RECEIPTS_PER_DAY, 24 * 60 * 60_000, true))) {
    return NextResponse.json(
      { error: "This page has saved as many receipts as the demo allows today." },
      { status: 429 },
    );
  }

  const body = await readJsonBody(request, 65_536);
  if (!body.ok) return body.response;
  const input =
    body.value && typeof body.value === "object"
      ? (body.value as { auditRef?: unknown; pendingToken?: unknown })
      : {};

  // The signed pendingToken is the receipt the page is showing. The server-side
  // pending copy lives in the memory of one serverless instance, so on Vercel a
  // later save can land on an instance that still holds an older lookup from the
  // same session. Prefer the token and only fall back to the stored copy.
  const fromToken =
    typeof input.pendingToken === "string" && input.pendingToken
      ? await decodeSignedReceipt(input.pendingToken)
      : null;
  const pending = fromToken ?? (await readPending(gate.session.id));

  if (!pending) {
    return NextResponse.json({ error: "Run a check first, then save the receipt." }, { status: 400 });
  }

  const owner = await ownerKey(`ip:${ip}`);
  if ((await countSavedToday(owner)) >= SAVED_RECEIPTS_PER_DAY) {
    return NextResponse.json(
      { error: "This network has saved as many receipts as the demo allows today." },
      { status: 429 },
    );
  }

  const receipt = {
    ...pending,
    auditRef: cleanAuditRef(typeof input.auditRef === "string" ? input.auditRef : pending.auditRef),
  };
  await saveReceipt(receipt, owner);
  const token = await encodeSignedReceipt(receipt);
  return NextResponse.json({
    receipt,
    sharePath: `/r/${receipt.id}?p=${token}`,
  });
}
