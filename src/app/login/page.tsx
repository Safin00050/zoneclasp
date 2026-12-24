"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { writeSession, type Session } from "@/components/SessionChip";

type Announced = {
  info: { uuid: string; name: string; rdns: string };
  provider: {
    request: (args: { method: string; params?: unknown[] }) => Promise<string[]>;
  };
};

type WalletSpec = {
  id: string;
  name: string;
  rdns: string;
  logo: string;
  download: string;
  deepLink: (page: string) => string;
};

const WALLETS: WalletSpec[] = [
  {
    id: "metamask",
    name: "MetaMask",
    rdns: "io.metamask",
    logo: "/wallets/metamask.svg",
    download: "https://metamask.io/download/",
    deepLink: (page) => `https://metamask.app.link/dapp/${page}`,
  },
  {
    id: "rabby",
    name: "Rabby",
    rdns: "io.rabby",
    logo: "/wallets/rabby.svg",
    download: "https://rabby.io/",
    deepLink: () => `https://rabby.io/`,
  },
  {
    id: "coinbase",
    name: "Coinbase Wallet",
    rdns: "com.coinbase.wallet",
    logo: "/wallets/coinbase.png",
    download: "https://www.coinbase.com/wallet/downloads",
    deepLink: (page) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(`https://${page}`)}`,
  },
  {
    id: "bitget",
    name: "Bitget Wallet",
    rdns: "com.bitget.web3",
    logo: "/wallets/bitget.png",
    download: "https://web3.bitget.com/en/wallet-download",
    deepLink: (page) => `https://bkcode.vip?action=dapp&url=${encodeURIComponent(`https://${page}`)}`,
  },
  {
    id: "trust",
    name: "Trust Wallet",
    rdns: "com.trustwallet.app",
    logo: "/wallets/trust.png",
    download: "https://trustwallet.com/download",
    deepLink: (page) => `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(`https://${page}`)}`,
  },
];

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function isMobile() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export default function LoginPage() {
  const [wallets, setWallets] = useState<Announced[]>([]);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [discord, setDiscord] = useState("");
  const [gmail, setGmail] = useState("");
  const [handle, setHandle] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const found = new Map<string, Announced>();
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<Announced>).detail;
      if (!detail?.info?.uuid) return;
      found.set(detail.info.uuid, detail);
      setWallets([...found.values()]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  async function connectInstalled(spec: WalletSpec) {
    const match =
      wallets.find((wallet) => wallet.info.rdns === spec.rdns) ||
      wallets.find((wallet) => wallet.info.name.toLowerCase().includes(spec.name.toLowerCase().split(" ")[0]));
    const fallback = !match && spec.rdns === "io.metamask" && window.ethereum
      ? { provider: window.ethereum as Announced["provider"] }
      : null;
    const provider = match?.provider || fallback?.provider;
    if (!provider) {
      if (isMobile()) {
        const page = `${window.location.host}${window.location.pathname}`;
        window.location.href = spec.deepLink(page);
      } else {
        window.open(spec.download, "_blank", "noopener,noreferrer");
      }
      return;
    }
    try {
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const address = accounts?.[0];
      if (!address) {
        setMessage("The wallet did not return an address.");
        return;
      }
      const session: Session = { kind: "wallet", name: `${spec.name} ${shortAddress(address)}` };
      writeSession(session);
      setMessage(`Connected ${session.name}`);
      setOpen(false);
    } catch {
      setMessage("The wallet connection was cancelled.");
    }
  }

  function signDiscord() {
    const value = discord.trim().replace(/^@/, "");
    if (!/^(?:[a-zA-Z0-9._]{2,32}|\d{17,20})$/.test(value)) {
      setFormError("Use a Discord username or a numeric user id.");
      return;
    }
    setFormError("");
    writeSession({ kind: "discord", name: `Discord ${value}` });
    setMessage(`Signed in as Discord ${value}`);
  }

  function signGmail() {
    const value = gmail.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(value)) {
      setFormError("Use a gmail.com address.");
      return;
    }
    setFormError("");
    writeSession({ kind: "gmail", name: value });
    setMessage(`Signed in as ${value}`);
  }

  function signX() {
    const value = handle.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{1,15}$/.test(value)) {
      setFormError("Use an X handle, up to 15 letters, numbers, or underscores.");
      return;
    }
    setFormError("");
    writeSession({ kind: "x", name: `@${value}` });
    setMessage(`Signed in as @${value}`);
  }

  return (
    <main className="shell section">
      <Reveal>
        <p className="kicker">Optional sign-in</p>
        <h1>Sign in</h1>
        <p className="lede">
          Login is optional. The domain check works without an account. Wallet connect uses the browser extension
          when one is installed. Discord, Gmail, and X only store the name you type in this browser.
        </p>
      </Reveal>

      <Reveal delay={80}>
        <section className="panel" style={{ marginTop: 24 }}>
          <button className="btn" type="button" onClick={() => setOpen((value) => !value)}>
            Connect wallet
          </button>
          {open ? (
            <div className="wallet-grid" style={{ marginTop: 16 }}>
              {WALLETS.map((wallet) => (
                <button className="wallet-btn" type="button" key={wallet.id} onClick={() => connectInstalled(wallet)}>
                  <span className="wallet-mark">
                    <Image src={wallet.logo} alt="" width={36} height={36} unoptimized />
                  </span>
                  <span>
                    <strong>{wallet.name}</strong>
                    <br />
                    <span className="small muted">
                      {wallets.some((item) => item.info.rdns === wallet.rdns) ? "Detected" : "Not detected here"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      </Reveal>

      <section className="signin-grid">
        <Reveal delay={40}>
          <form className="panel" onSubmit={(event) => { event.preventDefault(); signDiscord(); }}>
            <div className="form-head">
              <span className="form-mark discord"><Image src="/social/discord.svg" alt="" width={28} height={28} unoptimized /></span>
              <label htmlFor="discord">Discord</label>
            </div>
            <input id="discord" className="field" value={discord} onChange={(event) => setDiscord(event.target.value)} placeholder="username" />
            <button className="ghost" type="submit" style={{ marginTop: 12 }}>Sign in with Discord</button>
            {formError.includes("Discord") ? <p className="fail small">{formError}</p> : null}
          </form>
        </Reveal>
        <Reveal delay={90}>
          <form className="panel" onSubmit={(event) => { event.preventDefault(); signGmail(); }}>
            <div className="form-head">
              <span className="form-mark gmail"><Image src="/social/gmail.svg" alt="" width={28} height={28} unoptimized /></span>
              <label htmlFor="gmail">Gmail</label>
            </div>
            <input id="gmail" className="field" value={gmail} onChange={(event) => setGmail(event.target.value)} placeholder="name@gmail.com" />
            <button className="ghost" type="submit" style={{ marginTop: 12 }}>Sign in with Gmail</button>
            {formError.includes("gmail") ? <p className="fail small">{formError}</p> : null}
          </form>
        </Reveal>
        <Reveal delay={140}>
          <form className="panel" onSubmit={(event) => { event.preventDefault(); signX(); }}>
            <div className="form-head">
              <span className="form-mark x"><Image src="/social/x.svg" alt="" width={28} height={28} unoptimized /></span>
              <label htmlFor="x">X</label>
            </div>
            <input id="x" className="field" value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@handle" />
            <button className="ghost" type="submit" style={{ marginTop: 12 }}>Sign in with X</button>
            {formError.includes("X handle") ? <p className="fail small">{formError}</p> : null}
          </form>
        </Reveal>
      </section>
      {message ? <p className="note">{message}</p> : null}
    </main>
  );
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<string[]>;
    };
  }
}
