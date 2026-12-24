import { NextResponse } from "next/server";
import { parseChecks } from "@/lib/checks";
import { cleanAuditRef, cleanPrivacyToken, normalizeDomain } from "@/lib/domain";
import { lookupDomain } from "@/lib/dns";
import { readJsonBody, requirePageSession } from "@/lib/guard";
import { primusConfigured } from "@/lib/primus";
import { clientKey, takeSharedToken } from "@/lib/rate-limit";
import { encodeSignedReceipt, newReceiptId, storePending } from "@/lib/receipts";
import type { CheckId, Receipt } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await requirePageSession(request);
  if (gate.error || !gate.session) return gate.error;

  const ip = clientKey(request);
  if (!(await takeSharedToken(`lookup:ip:${ip}`, 20, 60_000))) {
    return NextResponse.json({ error: "Too many lookups from this network. Wait a minute and try again." }, { status: 429 });
  }
  if (!(await takeSharedToken(`lookup:token:${gate.session.id}`, 30, 10 * 60_000))) {
    return NextResponse.json({ error: "This page has made too many lookups. Wait a few minutes and try again." }, { status: 429 });
  }

  const body = await readJsonBody(request, 8_192);
  if (!body.ok) return body.response;
  if (!body.value || typeof body.value !== "object") {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 });
  }

  const input = body.value as {
    domain?: unknown;
    checks?: unknown;
    auditRef?: unknown;
    privacyToken?: unknown;
    policy?: unknown;
  };

  const domain = normalizeDomain(typeof input.domain === "string" ? input.domain : "");
  if (!domain) {
    return NextResponse.json({ error: "Enter a domain such as github.com." }, { status: 400 });
  }

  const checks = parseChecks(input.checks, ["dmarc"]);
  if (!checks) {
    return NextResponse.json({ error: "Pick between one and five different checks." }, { status: 400 });
  }

  const policy = input.policy === "quarantine" || input.policy === "reject" ? input.policy : "any";
  const lookup = await lookupDomain(domain, checks, {
    policy,
    privacyToken: cleanPrivacyToken(typeof input.privacyToken === "string" ? input.privacyToken : ""),
  });

  const receipt: Receipt = {
    id: newReceiptId(),
    kind: "lookup",
    domain,
    checks: checks as CheckId[],
    auditRef: cleanAuditRef(typeof input.auditRef === "string" ? input.auditRef : ""),
    createdAt: lookup.checkedAt,
    lookup,
    attestations: {},
    proofsEnabled: primusConfigured(),
    note: primusConfigured()
      ? "This receipt is a live resolver snapshot. Sign it with Primus to make a proof."
      : "Live proofs turn on once Primus keys are set. This receipt is an unsigned resolver snapshot.",
  };

  await storePending(gate.session.id, receipt);
  const pendingToken = await encodeSignedReceipt(receipt);

  return NextResponse.json({
    lookup,
    receipt,
    pendingToken,
    proofsEnabled: primusConfigured(),
  });
}
