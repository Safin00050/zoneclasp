"use client";

import { useEffect, useState } from "react";
import { driftAgainst } from "@/lib/drift";
import type { DriftEntry, Receipt } from "@/lib/types";

type Stored = { id: string; sharePath: string; receipt: Receipt };

export function ReceiptDrift({ receipt }: { receipt: Receipt }) {
  const [entries, setEntries] = useState<(DriftEntry & { href: string })[]>([]);

  useEffect(() => {
    let stored: Stored[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem("zoneclasp:receipts") || "[]") as Stored[];
      if (Array.isArray(parsed)) stored = parsed;
    } catch {
      stored = [];
    }
    const previous = stored
      .filter((item) => item?.receipt?.domain === receipt.domain && Array.isArray(item.receipt.lookup?.checks))
      .map((item) => item.receipt);
    const paths = new Map(stored.filter((item) => item?.id && item.sharePath).map((item) => [item.id, item.sharePath]));
    setEntries(
      driftAgainst(receipt, previous).map((entry) => ({
        ...entry,
        href: paths.get(entry.id) || `/r/${entry.id}`,
      })),
    );
  }, [receipt]);

  if (entries.length === 0) {
    return <p className="muted">No earlier receipt for this domain is stored in this browser yet. Run the same check later to see what moved.</p>;
  }

  return (
    <>
      {entries.map((entry) => (
        <article className="drift-item" key={entry.id}>
          <p>
            <a href={entry.href}>{entry.id}</a> · {new Date(entry.createdAt).toLocaleString()} · {entry.kind}
          </p>
          <p>{entry.summary}</p>
          {entry.changes.map((change) => (
            <p className="small mono" key={change}>{change}</p>
          ))}
        </article>
      ))}
    </>
  );
}
