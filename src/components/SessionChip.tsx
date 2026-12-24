"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type Session = {
  kind: "wallet" | "discord" | "gmail" | "x";
  name: string;
};

const KEY = "zoneclasp:session";

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function writeSession(session: Session | null) {
  if (!session) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(session));
  window.dispatchEvent(new Event("zoneclasp-session"));
}

export function SessionChip() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const sync = () => setSession(readSession());
    sync();
    window.addEventListener("zoneclasp-session", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("zoneclasp-session", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (!session) {
    return (
      <Link className="text-btn" href="/login">
        Sign in
      </Link>
    );
  }

  return (
    <button
      className="text-btn"
      type="button"
      onClick={() => writeSession(null)}
      title="Disconnect"
    >
      {session.name}
    </button>
  );
}
