import { notFound } from "next/navigation";
import { QuorumView } from "@/components/QuorumView";
import { isDualAttestation } from "@/lib/primus";
import { decodeReceipt, getReceipt } from "@/lib/receipts";
import type { Receipt } from "@/lib/types";
import { ReceiptActions } from "@/components/ReceiptActions";
import { ReceiptDrift } from "@/components/ReceiptDrift";
import { Reveal } from "@/components/Reveal";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const { id } = await params;
  const { p } = await searchParams;
  const stored = await getReceipt(id);
  const fromToken = p ? await decodeReceipt(p) : null;
  const receipt: Receipt | null = stored ?? (fromToken && fromToken.id === id ? fromToken : null);
  if (!receipt) notFound();

  const firstEntry = Object.values(receipt.attestations)[0];
  const firstAttestation = firstEntry ? (isDualAttestation(firstEntry) ? firstEntry.google : firstEntry) : undefined;

  return (
    <main className="shell section">
      <Reveal>
        <p className="kicker">{receipt.kind === "attested" ? "Signed receipt" : "Unsigned snapshot"}</p>
        <h1>{receipt.domain}</h1>
        <p className="lede">{receipt.note}</p>
        <p className="receipt-meta">
          {new Date(receipt.createdAt).toLocaleString()}
          {receipt.auditRef ? ` · ${receipt.auditRef}` : ""}
        </p>
        {firstAttestation ? (
          <p className="small">
            Attestor {firstAttestation.attestors?.[0]?.attestorAddr ?? "unknown"}
            {firstAttestation.attestors?.[0]?.url ? ` · ${firstAttestation.attestors[0].url}` : ""}
          </p>
        ) : null}
        <ReceiptActions id={receipt.id} receipt={receipt} />
      </Reveal>
      <Reveal delay={70}>
        <QuorumView checks={receipt.lookup.checks} />
      </Reveal>
      <Reveal delay={110}>
        <section className="panel" style={{ marginTop: 22 }}>
          <h2>Drift</h2>
          <ReceiptDrift receipt={receipt} />
        </section>
      </Reveal>
    </main>
  );
}
