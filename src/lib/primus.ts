import type {
  AttestationBundle,
  CheckAttestation,
  CheckId,
  DualAttestationBundle,
  QuorumCheck,
  ResolverId,
} from "./types";
import { queryForCheck } from "./domain";
import { resolverUrl } from "./dns";

export function primusConfigured(): boolean {
  return Boolean(process.env.ZONECLASP_PRIMUS_APP_ID?.trim() && process.env.ZONECLASP_PRIMUS_APP_SECRET?.trim());
}

type PrimusModule = typeof import("@primuslabs/zktls-core-sdk");
type PrimusClient = InstanceType<PrimusModule["PrimusCoreTLS"]>;

let clientPromise: Promise<PrimusClient> | null = null;

async function loadSdk(): Promise<PrimusModule> {
  return import("@primuslabs/zktls-core-sdk");
}

async function getClient(): Promise<PrimusClient> {
  if (!primusConfigured()) {
    throw new Error("Primus keys are not set");
  }
  if (!clientPromise) {
    clientPromise = (async () => {
      const { PrimusCoreTLS } = await loadSdk();
      const client = new PrimusCoreTLS();
      await client.init(
        process.env.ZONECLASP_PRIMUS_APP_ID!.trim(),
        process.env.ZONECLASP_PRIMUS_APP_SECRET!.trim(),
        { backend: "auto", concurrency: 1, logLevel: "error" },
      );
      return client;
    })().catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

function answerCount(check: QuorumCheck, resolver: ResolverId): number {
  const answers = resolver === "google" ? check.google.rawAnswers : check.cloudflare.rawAnswers;
  return Math.min(8, answers.length);
}

function resolvesFor(prefix: string, count: number) {
  const resolves = [
    { keyName: `${prefix}_status`, parseType: "json", parsePath: "$.Status" },
    { keyName: `${prefix}_ad`, parseType: "json", parsePath: "$.AD" },
  ];
  for (let i = 0; i < count; i += 1) {
    resolves.push(
      { keyName: `${prefix}_name_${i}`, parseType: "json", parsePath: `$.Answer[${i}].name` },
      { keyName: `${prefix}_ttl_${i}`, parseType: "json", parsePath: `$.Answer[${i}].TTL` },
      { keyName: `${prefix}_data_${i}`, parseType: "json", parsePath: `$.Answer[${i}].data` },
    );
  }
  return resolves;
}

function conditionsFor(
  prefix: string,
  check: QuorumCheck,
  privacyToken: string,
): { field: string; op: string; value?: string }[] {
  const conditions: { field: string; op: string; value?: string }[] = [
    { field: `${prefix}_status`, op: "=", value: "0" },
  ];
  if (privacyToken) {
    const reading = prefix === "g" ? check.google : check.cloudflare;
    const index = reading.rawAnswers.findIndex((answer) => {
      const raw = answer.data;
      return raw === privacyToken || raw.includes(privacyToken);
    });
    if (index >= 0) {
      conditions.push({ field: `${prefix}_data_${index}`, op: "SHA256" });
    }
  }
  return conditions;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  const record = asRecord(error);
  const code = record?.code != null ? String(record.code) : "";
  const message = error instanceof Error ? error.message : String(record?.message ?? "");
  return code === "00000" || /too many requests/i.test(message);
}

async function attestResolver(
  client: PrimusClient,
  resolver: ResolverId,
  options: {
    domain: string;
    check: CheckId;
    reading: QuorumCheck;
    auditRef: string;
    privacyToken: string;
  },
): Promise<AttestationBundle> {
  const query = queryForCheck(options.domain, options.check);
  const prefix = resolver === "google" ? "g" : "c";
  const count = answerCount(options.reading, resolver);
  const request = {
    url: resolverUrl(resolver, query.name, query.type),
    method: "GET" as const,
    header: resolver === "cloudflare" ? { Accept: "application/dns-json" } : {},
    body: "",
  };
  const responseResolves = resolvesFor(prefix, count);
  const attConditions = [conditionsFor(prefix, options.reading, options.privacyToken)];
  const additionParams = JSON.stringify({
    auditRef: options.auditRef,
    domain: options.domain,
    check: options.check,
    resolver,
    app: "zoneclasp",
  });

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const attRequest = client.generateRequestParams(request, responseResolves);
    attRequest.setAttMode({ algorithmType: "proxytls", resultType: "plain" });
    attRequest.setAttConditions(attConditions);
    attRequest.setAdditionParams(additionParams);

    try {
      const attestation = (await client.startAttestation(attRequest, {
        timeout: 60000,
      })) as AttestationBundle;
      if (!client.verifyAttestation(attestation)) {
        throw new Error(`Primus returned an attestation for ${resolver} that failed signature verification.`);
      }
      return attestation;
    } catch (error) {
      const recovered = recoverAttestation(client, error);
      if (recovered) return recovered;
      if (isRateLimitError(error) && attempt < maxAttempts) {
        await sleep(attempt * 4500);
        continue;
      }
      throw new Error(describePrimusError(error, resolver));
    }
  }
  throw new Error(`The Primus attestation failed for ${resolver}.`);
}

export async function attestCheck(options: {
  domain: string;
  check: CheckId;
  reading: QuorumCheck;
  auditRef: string;
  privacyToken: string;
}): Promise<DualAttestationBundle> {
  const client = await getClient();
  const google = await attestResolver(client, "google", options);
  // Brief pause between consecutive Primus attestations to respect attestor rate limits.
  await sleep(2500);
  const cloudflare = await attestResolver(client, "cloudflare", options);
  return {
    mode: "dual-resolver",
    google,
    cloudflare,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readErrorData(error: unknown): Record<string, unknown> | null {
  const record = asRecord(error);
  const data = record?.data;
  if (typeof data === "string") {
    try {
      return asRecord(JSON.parse(data));
    } catch {
      return null;
    }
  }
  return asRecord(data);
}

function recoverAttestation(client: PrimusClient, error: unknown): AttestationBundle | null {
  const result = readErrorData(error);
  if (!result || String(result.retcode) !== "0") return null;
  const content = asRecord(result.content);
  if (!content || typeof content.encodedData !== "string" || !content.signature) return null;
  try {
    const attestation = JSON.parse(content.encodedData) as AttestationBundle;
    if (!client.verifyAttestation(attestation)) return null;
    return attestation;
  } catch {
    return null;
  }
}

function cleanDetail(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 180);
}

function describePrimusError(error: unknown, resolver?: ResolverId): string {
  const record = asRecord(error);
  const code = typeof record?.code === "string" || typeof record?.code === "number" ? String(record.code) : "";
  const result = readErrorData(error);
  const retcode = result && result.retcode != null ? String(result.retcode) : "";
  const details = asRecord(result?.details);
  const onlineErr = asRecord(asRecord(details?.online)?.errlog);
  const offlineErr = asRecord(asRecord(details?.offline)?.errlog);
  const topErr = asRecord(details?.errlog);
  const errlog =
    (onlineErr?.code && String(onlineErr.code) !== "0" ? onlineErr : null) ??
    (offlineErr?.code && String(offlineErr.code) !== "0" ? offlineErr : null) ??
    topErr;
  const algorithmCode = errlog?.code != null ? String(errlog.code) : "";
  const algorithmDesc = cleanDetail(errlog?.desc);
  const sdkMessage = error instanceof Error ? cleanDetail(error.message) : "";
  const retdesc = cleanDetail(result?.retdesc) || cleanDetail(result?.retmsg) || cleanDetail(result?.msg) || cleanDetail(result?.message);
  const parts = [resolver ? `The Primus attestation failed for ${resolver}` : "The Primus attestation failed"];
  if (code) parts.push(`code ${code}`);
  if (retcode) parts.push(`result ${retcode}`);
  if (algorithmCode && algorithmCode !== "0") parts.push(`algorithm ${algorithmCode}`);
  if (algorithmDesc) parts.push(algorithmDesc);
  else if (retdesc) parts.push(retdesc);
  else if (sdkMessage && sdkMessage !== "The Primus attestation failed.") parts.push(sdkMessage);
  if (parts.length === 1) return sdkMessage || "The Primus attestation failed.";
  return `${parts.join(", ")}.`;
}

export function isDualAttestation(value: unknown): value is DualAttestationBundle {
  const record = asRecord(value);
  return Boolean(record && record.mode === "dual-resolver" && asRecord(record.google) && asRecord(record.cloudflare));
}

function verifySingleAttestation(
  client: PrimusClient,
  bundle: unknown,
  label?: string,
): { ok: boolean; reason: string } {
  const prefix = label ? `${label}: ` : "";
  if (!bundle || typeof bundle !== "object") {
    return { ok: false, reason: `${prefix}The bundle is not a JSON object.` };
  }
  const attestation = bundle as Partial<AttestationBundle>;
  if (!Array.isArray(attestation.signatures) || attestation.signatures.length === 0) {
    return { ok: false, reason: `${prefix}This bundle has no attestor signature.` };
  }
  if (typeof attestation.data !== "string" || typeof attestation.timestamp !== "number") {
    return { ok: false, reason: `${prefix}The attestation is missing data or a timestamp.` };
  }
  try {
    const ok = client.verifyAttestation(attestation as AttestationBundle);
    return ok
      ? { ok: true, reason: `${prefix}The attestor signature matches.` }
      : {
          ok: false,
          reason: `${prefix}The attestor signature does not match. The bundle was changed or is not a Primus proof.`,
        };
  } catch {
    return { ok: false, reason: `${prefix}The bundle could not be verified. It may be incomplete or edited.` };
  }
}

export async function verifyBundle(input: unknown): Promise<{ ok: boolean; reason: string }> {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "The file is not a JSON object." };
  }
  const { PrimusCoreTLS } = await loadSdk();
  const client = new PrimusCoreTLS();

  const record = input as Record<string, unknown>;

  // Case 1: Full Zoneclasp receipt or bundle with attestations map
  if (record.attestations && typeof record.attestations === "object" && !Array.isArray(record.attestations)) {
    const entries = Object.entries(record.attestations as Record<string, CheckAttestation>);
    if (entries.length === 0) {
      return { ok: false, reason: "This receipt has no Primus attestations. Unsigned snapshots fail verification." };
    }
    let verifiedCount = 0;
    for (const [checkName, entry] of entries) {
      if (isDualAttestation(entry)) {
        const g = verifySingleAttestation(client, entry.google, `${checkName.toUpperCase()} (Google)`);
        if (!g.ok) return g;
        const c = verifySingleAttestation(client, entry.cloudflare, `${checkName.toUpperCase()} (Cloudflare)`);
        if (!c.ok) return c;
        verifiedCount += 2;
      } else {
        const single = verifySingleAttestation(client, entry, checkName.toUpperCase());
        if (!single.ok) return single;
        verifiedCount += 1;
      }
    }
    return {
      ok: true,
      reason: `All ${verifiedCount} Primus attestor signature${verifiedCount === 1 ? "" : "s"} match.`,
    };
  }

  // Case 2: Dual-resolver attestation bundle
  if (isDualAttestation(record)) {
    const g = verifySingleAttestation(client, record.google, "Google DoH");
    if (!g.ok) return g;
    const c = verifySingleAttestation(client, record.cloudflare, "Cloudflare DoH");
    if (!c.ok) return c;
    return { ok: true, reason: "Both Google and Cloudflare Primus attestor signatures match." };
  }

  // Case 3: Wrapper with single attestation field
  if (record.attestation && typeof record.attestation === "object") {
    return verifySingleAttestation(client, record.attestation);
  }

  // Case 4: Raw Primus attestation object
  return verifySingleAttestation(client, record);
}
