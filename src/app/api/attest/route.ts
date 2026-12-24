import { NextResponse } from "next/server";
import { parseChecks } from "@/lib/checks";
import { cleanAuditRef, cleanPrivacyToken, normalizeDomain } from "@/lib/domain";
import { lookupDomain } from "@/lib/dns";
import { readJsonBody, requirePageSession } from "@/lib/guard";
import { attestCheck, primusConfigured } from "@/lib/primus";
import { clientKey, takeProofSlot, takeSharedToken } from "@/lib/rate-limit";
import { encodeSignedReceipt, newReceiptId, storePending } from "@/lib/receipts";
import type { CheckAttestation, CheckId, Receipt } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  try {
    return await attest(request);
  } catch {
    return json({ error: "The Primus attestation failed." }, 502);
  }
}

async function attest(request: Request) {
  const gate = await requirePageSession(request);
  if (gate.error || !gate.session) return gate.error;

  const ip = clientKey(request);
  if (!(await takeSharedToken(`attest:ip:${ip}`, 3, 60 * 60_000, true))) {
    return NextResponse.json(
      { error: "This network can ask for 3 proofs an hour. Try again later." },
      { status: 429 },
    );
  }
  if (!(await takeSharedToken(`attest:token:${gate.session.id}`, 3, 60 * 60_000, true))) {
    return NextResponse.json(
      { error: "This page can ask for 3 proofs an hour. Try again later." },
      { status: 429 },
    );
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
  const checks = parseChecks(input.checks, null);
  if (!checks) {
    return NextResponse.json({ error: "Pick between one and five different checks." }, { status: 400 });
  }

  const policy = input.policy === "quarantine" || input.policy === "reject" ? input.policy : "any";
  const privacyToken = cleanPrivacyToken(typeof input.privacyToken === "string" ? input.privacyToken : "");
  const auditRef = cleanAuditRef(typeof input.auditRef === "string" ? input.auditRef : "");
  const lookup = await lookupDomain(domain, checks, { policy, privacyToken });

  if (!primusConfigured()) {
    const receipt: Receipt = {
      id: newReceiptId(),
      kind: "lookup",
      domain,
      checks,
      auditRef,
      createdAt: lookup.checkedAt,
      lookup,
      attestations: {},
      proofsEnabled: false,
      note: "Live proofs turn on once Primus keys are set. This receipt is an unsigned resolver snapshot.",
    };
    await storePending(gate.session.id, receipt);
    const pendingToken = await encodeSignedReceipt(receipt);
    return NextResponse.json({
      proofsEnabled: false,
      lookup,
      receipt,
      pendingToken,
      message: "Live proofs turn on once Primus keys are set.",
    });
  }

  if (!(await takeProofSlot(checks.length))) {
    return NextResponse.json(
      { error: "The daily proof limit for this demo has been reached. Try again tomorrow.", lookup, proofsEnabled: true },
      { status: 429 },
    );
  }

  const attestations: Partial<Record<CheckId, CheckAttestation>> = {};
  try {
    for (const check of checks) {
      const reading = lookup.checks.find((item) => item.check === check);
      if (!reading) continue;
      attestations[check] = await attestCheck({
        domain,
        check,
        reading,
        auditRef,
        privacyToken,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The Primus attestation failed.";
    return json({ error: message, lookup, proofsEnabled: true }, 502);
  }

  const receipt: Receipt = {
    id: newReceiptId(),
    kind: "attested",
    domain,
    checks,
    auditRef,
    createdAt: new Date().toISOString(),
    lookup,
    attestations,
    proofsEnabled: true,
    note: "Signed by the Primus attestor. Both Google and Cloudflare DoH answers were attested and verified for each selected record.",
  };
  await storePending(gate.session.id, receipt);
  const pendingToken = await encodeSignedReceipt(receipt);
  return json({
    proofsEnabled: true,
    lookup,
    receipt,
    pendingToken,
  });
}
