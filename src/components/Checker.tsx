"use client";

import { useEffect, useMemo, useState } from "react";
import { CHECKS, PRESETS } from "@/lib/domain";
import type { CheckId, LookupResult, Receipt } from "@/lib/types";
import { QuorumView } from "./QuorumView";
import { Reveal } from "./Reveal";

const WORDS = ["DMARC", "SPF", "MX", "CAA", "DNSSEC"];

function rememberReceipt(receipt: Receipt, sharePath: string) {
  const key = "zoneclasp:receipts";
  const current = JSON.parse(localStorage.getItem(key) || "[]") as { id: string; sharePath: string; receipt: Receipt }[];
  const next = [{ id: receipt.id, sharePath, receipt }, ...current.filter((item) => item.id !== receipt.id)].slice(0, 30);
  localStorage.setItem(key, JSON.stringify(next));
}

export function Checker() {
  const [domain, setDomain] = useState("github.com");
  const [selected, setSelected] = useState<CheckId[]>(["dmarc"]);
  const [auditRef, setAuditRef] = useState("");
  const [privacyToken, setPrivacyToken] = useState("");
  const [policy, setPolicy] = useState<"any" | "quarantine" | "reject">("any");
  const [busy, setBusy] = useState<"lookup" | "attest" | "save" | null>(null);
  const [error, setError] = useState("");
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [sharePath, setSharePath] = useState("");
  const [pendingToken, setPendingToken] = useState("");
  const [proofsEnabled, setProofsEnabled] = useState(false);
  const [word, setWord] = useState(0);

  useEffect(() => {
    fetch("/api/session").catch(() => undefined);
    fetch("/api/status")
      .then((response) => response.json())
      .then((data: { proofsEnabled?: boolean }) => setProofsEnabled(Boolean(data.proofsEnabled)))
      .catch(() => setProofsEnabled(false));
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const timer = window.setInterval(() => setWord((value) => (value + 1) % WORDS.length), 2200);
    return () => window.clearInterval(timer);
  }, []);

  const allSelected = selected.length === CHECKS.length;

  const headline = useMemo(
    () => ["A", "signed", "reading", "of", "what", "the", "zone", "said."],
    [],
  );

  function toggle(check: CheckId) {
    setSelected((current) =>
      current.includes(check) ? current.filter((item) => item !== check) : [...current, check],
    );
  }

  async function ensureSession() {
    const response = await fetch("/api/session");
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Reload the page, then try the check again.");
    }
  }

  async function run(kind: "lookup" | "attest") {
    setBusy(kind);
    setError("");
    setSharePath("");
    setPendingToken("");
    try {
      await ensureSession();
      const response = await fetch(kind === "lookup" ? "/api/lookup" : "/api/attest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          domain,
          checks: selected,
          auditRef,
          privacyToken,
          policy,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!data || typeof data !== "object") {
        setError("The server did not return a reading. Try the check again.");
        return;
      }
      if (!response.ok) {
        setError(data.error || "The request failed.");
        if (data.lookup) setLookup(data.lookup);
        return;
      }
      if (data.lookup) setLookup(data.lookup);
      if (data.receipt) setReceipt(data.receipt);
      if (typeof data.pendingToken === "string") setPendingToken(data.pendingToken);
      if (kind === "attest" && data.proofsEnabled === false && data.message) {
        setError("");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The server did not answer.");
    } finally {
      setBusy(null);
    }
  }

  async function saveCurrentReceipt() {
    setBusy("save");
    setError("");
    try {
      await ensureSession();
      const response = await fetch("/api/receipts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ auditRef, pendingToken }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "The receipt could not be saved.");
        return;
      }
      if (data.receipt && data.sharePath) {
        setReceipt(data.receipt);
        setSharePath(data.sharePath);
        rememberReceipt(data.receipt, data.sharePath);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The server did not answer.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="shell">
      <section className="hero">
        <p className="kicker">DNS and mail records, checked twice</p>
        <h1 aria-label={`A signed reading of what the zone said. ${WORDS[word]}`}>
          {headline.map((item, wordIndex) => (
            <span className="word" key={item}>
              {item.split("").map((glyph, glyphIndex) => (
                <span
                  className="glyph"
                  key={`${item}-${glyphIndex}`}
                  style={{ animationDelay: `${(wordIndex * 5 + glyphIndex) * 28}ms` }}
                >
                  {glyph}
                </span>
              ))}
              &nbsp;
            </span>
          ))}
          <span className="rotate" key={WORDS[word]}>{WORDS[word]}</span>
        </h1>
        <p className="lede">
          Zoneclasp asks Google and Cloudflare for the same live record, then keeps both answers side by side.
          A screenshot of dig can be edited. A receipt with both resolver readings is harder to fake, and a
          Primus proof makes the reading signed.
        </p>
      </section>

      <section className="grid-2">
        <Reveal>
        <div className="panel">
          <label htmlFor="domain">Domain</label>
          <input
            id="domain"
            className="field"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            placeholder="github.com"
            autoCapitalize="none"
            autoCorrect="off"
          />
          <div className="presets">
            {PRESETS.map((preset) => (
              <button className="chip" type="button" key={preset} onClick={() => setDomain(preset)}>
                {preset}
              </button>
            ))}
          </div>

          <p style={{ marginTop: 18, fontWeight: 650 }}>Checks</p>
          <div className="checks">
            {CHECKS.map((check) => (
              <button
                className={`chip ${selected.includes(check.id) ? "on" : ""}`}
                type="button"
                key={check.id}
                onClick={() => toggle(check.id)}
                title={check.hint}
              >
                {check.label}
              </button>
            ))}
            <button
              className={`chip ${allSelected ? "on" : ""}`}
              type="button"
              onClick={() => setSelected(CHECKS.map((check) => check.id))}
            >
              Check all
            </button>
          </div>

          <div style={{ marginTop: 16 }}>
            <label htmlFor="audit">Audit or ticket reference</label>
            <input
              id="audit"
              className="field"
              value={auditRef}
              onChange={(event) => setAuditRef(event.target.value)}
              placeholder="SOC2-4418"
            />
          </div>

          <div style={{ marginTop: 16 }}>
            <label htmlFor="policy">DMARC policy to require</label>
            <select id="policy" value={policy} onChange={(event) => setPolicy(event.target.value as typeof policy)}>
              <option value="any">Any published policy</option>
              <option value="quarantine">p=quarantine or p=reject</option>
              <option value="reject">p=reject</option>
            </select>
          </div>

          <div style={{ marginTop: 16 }}>
            <label htmlFor="token">Private TXT token, optional</label>
            <input
              id="token"
              className="field"
              value={privacyToken}
              onChange={(event) => setPrivacyToken(event.target.value)}
              placeholder="google-site-verification=..."
            />
            <p className="small muted">
              If this token is in a TXT answer, a Primus proof can hash it with SHA256 so the receipt shows the
              record existed without printing the token.
            </p>
          </div>

          <div className="row-actions" style={{ marginTop: 18 }}>
            <button className="btn" type="button" disabled={busy !== null || selected.length === 0} onClick={() => run("lookup")}>
              {busy === "lookup" ? "Reading resolvers…" : "Read both resolvers"}
            </button>
            <button
              className="ghost"
              type="button"
              disabled={busy !== null || selected.length === 0}
              onClick={() => run("attest")}
            >
              {busy === "attest" ? "Asking Primus…" : "Attest with Primus"}
            </button>
          </div>

          {!proofsEnabled ? (
            <p className="note">Live proofs turn on once Primus keys are set. Domain lookup, the two-resolver comparison, receipts, and verify still work.</p>
          ) : null}
          {error ? <p className="fail">{error}</p> : null}
        </div>
        </Reveal>

        <Reveal delay={90}>
        <aside className="panel">
          <h2>Why two resolvers</h2>
          <p className="lede" style={{ fontSize: "1rem" }}>
            One public DNS answer can be stale or wrong for a few minutes. Zoneclasp asks Google and Cloudflare
            in the same check. When Primus keys are present, both HTTPS lookups are attested with Primus zkTLS and combined into one verified receipt,
            and the proof itself requires Status 0 from each resolver.
          </p>
          <p className="small muted">
            Useful for vendor questionnaires, mail delivery work, domain sales, and incident notes. Login is
            optional. Nothing here talks to a chain.
          </p>
        </aside>
        </Reveal>
      </section>

      {lookup ? (
        <Reveal>
        <section className="panel section">
          <h2>Quorum for {lookup.domain}</h2>
          <p className="muted">Read at {new Date(lookup.checkedAt).toLocaleString()}</p>
          <QuorumView checks={lookup.checks} />
          {receipt ? (
            <div style={{ marginTop: 18 }}>
              {sharePath ? (
                <p>
                  Receipt <a href={sharePath}>{receipt.id}</a>
                  {receipt.kind === "lookup" ? " · unsigned snapshot" : " · signed proof"}
                </p>
              ) : (
                <div className="row-actions">
                  <button className="btn" type="button" disabled={busy !== null} onClick={() => void saveCurrentReceipt()}>
                    {busy === "save" ? "Saving receipt…" : "Save receipt"}
                  </button>
                  <p className="small muted">Saving keeps a shareable link for 7 days. The check itself is not stored until you save.</p>
                </div>
              )}
            </div>
          ) : null}
        </section>
        </Reveal>
      ) : null}
    </main>
  );
}
