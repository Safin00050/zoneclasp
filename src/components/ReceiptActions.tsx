"use client";

import { useState } from "react";
import type { Receipt } from "@/lib/types";

export function ReceiptActions({ id, receipt }: { id: string; receipt: Receipt }) {
  const [copied, setCopied] = useState(false);

  function download() {
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `zoneclasp-${id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
  }

  return (
    <div className="row-actions" style={{ margin: "16px 0 8px" }}>
      <button className="btn" type="button" onClick={download}>
        Download JSON
      </button>
      <button className="ghost" type="button" onClick={() => void copy()}>
        {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}
