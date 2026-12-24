import { queryForCheck } from "./domain";
import type {
  CheckId,
  DnsAnswer,
  LookupResult,
  QuorumCheck,
  ResolverId,
  ResolverReading,
} from "./types";

const STATUS_NAMES: Record<number, string> = {
  0: "NOERROR",
  1: "FORMERR",
  2: "SERVFAIL",
  3: "NXDOMAIN",
  4: "NOTIMP",
  5: "REFUSED",
};

const ALLOWED_HOSTS = new Set(["dns.google", "mozilla.cloudflare-dns.com", "cloudflare-dns.com"]);

type DohJson = {
  Status?: number;
  AD?: boolean;
  Answer?: { name?: string; type?: number; TTL?: number; data?: string }[];
};

export function resolverUrl(resolver: ResolverId, name: string, type: string): string {
  const encodedName = encodeURIComponent(name);
  const encodedType = encodeURIComponent(type);
  if (resolver === "google") {
    return `https://dns.google/resolve?name=${encodedName}&type=${encodedType}`;
  }
  return `https://mozilla.cloudflare-dns.com/dns-query?name=${encodedName}&type=${encodedType}`;
}

export function normalizeTxt(data: string): string {
  let value = data.trim();
  if (value.includes('"')) {
    const parts = value.match(/"([^"]*)"/g);
    if (parts && parts.length > 0) {
      value = parts.map((part) => part.slice(1, -1)).join("");
    }
  }
  return value;
}

export function displayData(answer: DnsAnswer): string {
  if (answer.type === 16) return normalizeTxt(answer.data);
  return answer.data;
}

function statusName(status: number | null): string {
  if (status === null) return "unreachable";
  return STATUS_NAMES[status] ?? `RCODE ${status}`;
}

async function fetchResolver(resolver: ResolverId, name: string, type: string): Promise<ResolverReading> {
  const url = resolverUrl(resolver, name, type);
  const host = new URL(url).hostname;
  if (!ALLOWED_HOSTS.has(host)) {
    throw new Error("resolver host is not allowed");
  }
  const headers: Record<string, string> = {};
  if (resolver === "cloudflare") headers.Accept = "application/dns-json";

  try {
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return emptyReading(resolver, url, `HTTP ${response.status}`);
    }
    const json = (await response.json()) as DohJson;
    const rawAnswers: DnsAnswer[] = (json.Answer ?? []).map((answer) => ({
      name: String(answer.name ?? ""),
      type: Number(answer.type ?? 0),
      ttl: Number(answer.TTL ?? 0),
      data: String(answer.data ?? ""),
    }));
    const answers = rawAnswers.map((answer) => ({
      ...answer,
      data: displayData(answer),
    }));
    const status = typeof json.Status === "number" ? json.Status : null;
    return {
      resolver,
      url,
      ok: status === 0,
      status,
      statusName: statusName(status),
      ad: typeof json.AD === "boolean" ? json.AD : null,
      answers,
      rawAnswers,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "resolver request failed";
    return emptyReading(resolver, url, message);
  }
}

function emptyReading(resolver: ResolverId, url: string, error: string): ResolverReading {
  return {
    resolver,
    url,
    ok: false,
    error,
    status: null,
    statusName: "unreachable",
    ad: null,
    answers: [],
    rawAnswers: [],
  };
}

function relevantAnswers(check: CheckId, reading: ResolverReading): string[] {
  if (check === "dnssec") {
    return [`AD=${reading.ad === true ? "true" : reading.ad === false ? "false" : "unknown"}`];
  }
  const values = reading.answers
    .filter((answer) => {
      if (check === "spf") return answer.type === 16 && answer.data.toLowerCase().startsWith("v=spf1");
      if (check === "dmarc") return answer.type === 16;
      if (check === "mx") return answer.type === 15;
      if (check === "caa") return answer.type === 257;
      return true;
    })
    .map((answer) => answer.data.replace(/\.$/, "").toLowerCase())
    .sort();
  return values;
}

function dmarcPolicy(reading: ResolverReading): string | null {
  const record = reading.answers.find(
    (answer) => answer.type === 16 && answer.data.toLowerCase().includes("v=dmarc1"),
  );
  if (!record) return null;
  const match = record.data.match(/(?:^|;)\s*p\s*=\s*([a-z]+)/i);
  return match ? match[1].toLowerCase() : null;
}

function privacyMatch(reading: ResolverReading, token: string): boolean {
  if (!token) return false;
  return reading.rawAnswers.some((answer) => {
    const raw = answer.data;
    const normalized = normalizeTxt(raw);
    return raw === token || normalized === token || raw.includes(token) || normalized.includes(token);
  });
}

export async function lookupDomain(
  domain: string,
  checks: CheckId[],
  options: { policy?: "any" | "quarantine" | "reject"; privacyToken?: string } = {},
): Promise<LookupResult> {
  const results: QuorumCheck[] = [];
  for (const check of checks) {
    const query = queryForCheck(domain, check);
    const [google, cloudflare] = await Promise.all([
      fetchResolver("google", query.name, query.type),
      fetchResolver("cloudflare", query.name, query.type),
    ]);
    const left = relevantAnswers(check, google);
    const right = relevantAnswers(check, cloudflare);
    const agree =
      google.status === cloudflare.status &&
      google.ad === cloudflare.ad &&
      left.join("|") === right.join("|");
    const item: QuorumCheck = {
      check,
      queryName: query.name,
      queryType: query.type,
      google,
      cloudflare,
      agree,
      summary: summarize(check, google, cloudflare, agree),
    };
    if (check === "dmarc") {
      const requested = options.policy ?? "any";
      const observed = dmarcPolicy(google) ?? dmarcPolicy(cloudflare);
      const pass =
        requested === "any" ||
        (requested === "quarantine" && (observed === "quarantine" || observed === "reject")) ||
        (requested === "reject" && observed === "reject");
      item.policy = { requested, observed, pass };
    }
    if (options.privacyToken) {
      const matched = privacyMatch(google, options.privacyToken) || privacyMatch(cloudflare, options.privacyToken);
      item.privacy = {
        hashed: false,
        matched,
        note: matched
          ? "The token is present in a live TXT answer. A signed proof can hash it instead of revealing it."
          : "That token was not found in the live TXT answers.",
      };
    }
    results.push(item);
  }
  return { domain, checkedAt: new Date().toISOString(), checks: results };
}

function summarize(check: CheckId, google: ResolverReading, cloudflare: ResolverReading, agree: boolean): string {
  if (!google.ok && !cloudflare.ok) {
    return `Both resolvers failed for ${check.toUpperCase()}.`;
  }
  if (check === "dnssec") {
    const g = google.ad === true ? "set" : "unset";
    const c = cloudflare.ad === true ? "set" : "unset";
    return agree ? `DNSSEC AD flag is ${g} on both resolvers.` : `DNSSEC AD flag differs: Google ${g}, Cloudflare ${c}.`;
  }
  const count = relevantAnswers(check, google).length;
  if (agree) {
    return count === 0
      ? `Both resolvers agree there is no ${check.toUpperCase()} answer.`
      : `Both resolvers agree on ${count} ${check.toUpperCase()} answer${count === 1 ? "" : "s"}.`;
  }
  return `Google and Cloudflare disagree on the ${check.toUpperCase()} answers.`;
}

export function quorumFingerprint(check: QuorumCheck): string {
  return [
    check.check,
    check.google.status,
    check.cloudflare.status,
    check.google.ad,
    check.cloudflare.ad,
    relevantAnswers(check.check, check.google).join(","),
    relevantAnswers(check.check, check.cloudflare).join(","),
  ].join("|");
}
