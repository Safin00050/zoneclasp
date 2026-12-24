export type CheckId = "dmarc" | "spf" | "mx" | "caa" | "dnssec";

export type ResolverId = "google" | "cloudflare";

export type DnsAnswer = {
  name: string;
  type: number;
  ttl: number;
  data: string;
};

export type ResolverReading = {
  resolver: ResolverId;
  url: string;
  ok: boolean;
  error?: string;
  status: number | null;
  statusName: string;
  ad: boolean | null;
  answers: DnsAnswer[];
  rawAnswers: DnsAnswer[];
};

export type QuorumCheck = {
  check: CheckId;
  queryName: string;
  queryType: string;
  google: ResolverReading;
  cloudflare: ResolverReading;
  agree: boolean;
  summary: string;
  policy?: {
    requested: "any" | "quarantine" | "reject";
    observed: string | null;
    pass: boolean;
  };
  privacy?: {
    hashed: boolean;
    matched: boolean;
    note: string;
  };
};

export type LookupResult = {
  domain: string;
  checkedAt: string;
  checks: QuorumCheck[];
};

export type ReceiptKind = "lookup" | "attested";

export type AttestationBundle = {
  recipient: string;
  request: unknown;
  reponseResolve: unknown;
  data: string;
  attConditions: string;
  timestamp: number;
  additionParams: string;
  attestors: { attestorAddr: string; url: string }[];
  signatures: string[];
  [key: string]: unknown;
};

export type DualAttestationBundle = {
  mode: "dual-resolver";
  google: AttestationBundle;
  cloudflare: AttestationBundle;
};

export type CheckAttestation = AttestationBundle | DualAttestationBundle;

export type Receipt = {
  id: string;
  kind: ReceiptKind;
  domain: string;
  checks: CheckId[];
  auditRef: string;
  createdAt: string;
  lookup: LookupResult;
  attestations: Partial<Record<CheckId, CheckAttestation>>;
  proofsEnabled: boolean;
  note: string;
};

export type DriftEntry = {
  id: string;
  createdAt: string;
  kind: ReceiptKind;
  summary: string;
  changes: string[];
};
