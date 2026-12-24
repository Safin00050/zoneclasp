const LABEL = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;

export const CHECKS: { id: import("./types").CheckId; label: string; hint: string }[] = [
  { id: "dmarc", label: "DMARC", hint: "TXT at _dmarc.<domain>" },
  { id: "spf", label: "SPF", hint: "TXT starting with v=spf1" },
  { id: "mx", label: "MX", hint: "Mail exchangers" },
  { id: "caa", label: "CAA", hint: "Certificate authorities" },
  { id: "dnssec", label: "DNSSEC", hint: "AD flag on the A lookup" },
];

export const PRESETS = ["primuslabs.xyz", "github.com", "stripe.com", "cloudflare.com"];

export function normalizeDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase().replace(/\.$/, "");
  if (!trimmed || trimmed.length > 253) return null;
  if (trimmed.includes("://") || trimmed.includes("/") || trimmed.includes(":") || trimmed.includes("@")) {
    return null;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(trimmed)) return null;
  const labels = trimmed.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((label) => LABEL.test(label) || /^xn--[a-z0-9-]{1,59}$/.test(label))) {
    return null;
  }
  return trimmed;
}

export function queryForCheck(domain: string, check: import("./types").CheckId): { name: string; type: string } {
  if (check === "dmarc") return { name: `_dmarc.${domain}`, type: "TXT" };
  if (check === "spf") return { name: domain, type: "TXT" };
  if (check === "mx") return { name: domain, type: "MX" };
  if (check === "caa") return { name: domain, type: "CAA" };
  return { name: domain, type: "A" };
}

export function isCheckId(value: string): value is import("./types").CheckId {
  return value === "dmarc" || value === "spf" || value === "mx" || value === "caa" || value === "dnssec";
}

export function cleanAuditRef(value: string): string {
  return value.trim().slice(0, 80).replace(/[^\w .:/#-]/g, "");
}

export function cleanPrivacyToken(value: string): string {
  return value.trim().slice(0, 240);
}
