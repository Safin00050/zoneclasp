import type { DriftEntry, QuorumCheck, Receipt } from "./types";

function fingerprint(check: QuorumCheck): string {
  const values = (answers: { data: string }[]) => answers.map((answer) => answer.data).sort().join(",");
  return [
    check.check,
    check.google.status,
    check.cloudflare.status,
    check.google.ad,
    check.cloudflare.ad,
    values(check.google.answers),
    values(check.cloudflare.answers),
  ].join("|");
}

export function driftAgainst(current: Receipt, previous: Receipt[]): DriftEntry[] {
  return previous
    .filter((receipt) => receipt.id !== current.id)
    .slice(0, 8)
    .map((receipt) => {
      const changes: string[] = [];
      for (const check of current.lookup.checks) {
        const older = receipt.lookup.checks.find((item) => item.check === check.check);
        if (!older) {
          changes.push(`${check.check.toUpperCase()} was not in the earlier receipt.`);
          continue;
        }
        if (fingerprint(check) !== fingerprint(older)) {
          changes.push(`${check.check.toUpperCase()} changed: ${older.summary} Now: ${check.summary}`);
        }
      }
      return {
        id: receipt.id,
        createdAt: receipt.createdAt,
        kind: receipt.kind,
        summary: changes.length === 0 ? "No record drift against this earlier receipt." : `${changes.length} change${changes.length === 1 ? "" : "s"}.`,
        changes,
      };
    });
}
