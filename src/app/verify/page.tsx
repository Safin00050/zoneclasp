"use client";

import { useState } from "react";
import { Reveal } from "@/components/Reveal";

type Result = { ok: boolean; reason: string } | null;

function tamper(source: string): string {
  const parsed = JSON.parse(source) as Record<string, unknown>;
  const attestations = parsed.attestations;
  const firstSigned =
    attestations && typeof attestations === "object"
      ? (Object.values(attestations as Record<string, unknown>).find(
          (item) => item && typeof item === "object",
        ) as Record<string, unknown> | undefined)
      : undefined;
  const innerSigned =
    firstSigned && firstSigned.mode === "dual-resolver" && firstSigned.google && typeof firstSigned.google === "object"
      ? (firstSigned.google as Record<string, unknown>)
      : firstSigned;
  const target = innerSigned ?? parsed;
  if (typeof target.data === "string" && target.data.length > 0) {
    const flipped = target.data[0] === "A" ? "B" : "A";
    target.data = flipped + target.data.slice(1);
  } else if (Array.isArray(target.signatures) && typeof target.signatures[0] === "string") {
    const signature = target.signatures[0] as string;
    target.signatures = [`${signature.slice(0, -1)}${signature.endsWith("a") ? "b" : "a"}`];
  } else if (typeof parsed.note === "string") {
    parsed.note = `${parsed.note} tampered`;
  } else {
    parsed.tampered = true;
  }
  return JSON.stringify(parsed, null, 2);
}

export default function VerifyPage() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result>(null);
  const [busy, setBusy] = useState(false);

  async function verify(bundle: string) {
    setBusy(true);
    setResult(null);
    try {
      const parsed = JSON.parse(bundle);
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; reason?: string; error?: string } | null;
      if (!data) {
        setResult({ ok: false, reason: "The verifier did not answer. Try again." });
        return;
      }
      setResult({
        ok: Boolean(data.ok),
        reason: data.reason || data.error || "Verification finished.",
      });
    } catch {
      setResult({ ok: false, reason: "That text is not valid JSON." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell section">
      <Reveal>
        <p className="kicker">Signature check</p>
        <h1>Verify a bundle</h1>
        <p className="lede">
          Paste a Zoneclasp receipt or a raw Primus attestation. The page checks the attestor signature with
          verifyAttestation. An unsigned resolver snapshot fails this check, which is the point: only a signed
          proof should pass.
        </p>
      </Reveal>
      <Reveal delay={80}>
      <section className="panel" style={{ marginTop: 22 }}>
        <label htmlFor="bundle">Bundle</label>
        <textarea
          id="bundle"
          className="field mono"
          rows={12}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder='{"recipient":"0x...","signatures":["0x..."]}'
        />
        <div className="row-actions" style={{ marginTop: 12 }}>
          <label className="ghost">
            Upload JSON
            <input
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setText(await file.text());
              }}
            />
          </label>
          <button className="btn" type="button" disabled={busy || text.trim().length === 0} onClick={() => verify(text)}>
            {busy ? "Checking…" : "Verify"}
          </button>
          <button
            className="ghost"
            type="button"
            disabled={text.trim().length === 0}
            onClick={() => {
              try {
                const edited = tamper(text);
                setText(edited);
                void verify(edited);
              } catch {
                setResult({ ok: false, reason: "That text is not valid JSON, so it cannot be tampered or verified." });
              }
            }}
          >
            Tamper this bundle
          </button>
        </div>
        {result ? (
          <p className={result.ok ? "pass" : "fail"} style={{ marginTop: 16 }}>
            {result.ok ? "Pass. " : "Fail. "}
            {result.reason}
          </p>
        ) : null}
      </section>
      </Reveal>
    </main>
  );
}
