import { CHECKS, isCheckId } from "./domain";
import type { CheckId } from "./types";

export function parseChecks(value: unknown, fallback: CheckId[] | null): CheckId[] | null {
  const source = value === undefined ? fallback : value;
  if (!Array.isArray(source) || source.length === 0 || source.length > CHECKS.length) return null;
  const checks: CheckId[] = [];
  for (const item of source) {
    if (typeof item !== "string" || !isCheckId(item) || checks.includes(item)) return null;
    checks.push(item);
  }
  return checks;
}
