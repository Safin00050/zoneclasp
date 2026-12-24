import Image from "next/image";
import Link from "next/link";
import { LiveBadge } from "./LiveBadge";
import { LivingBackground } from "./LivingBackground";
import { MouseGlow } from "./MouseGlow";
import { SessionChip } from "./SessionChip";

const JOIN = [
  { href: "https://github.com/primus-labs", label: "Primus Labs on GitHub", src: "/social/github.svg", alt: "GitHub", tone: "github" },
  { href: "https://medium.com/@primuslabs", label: "Primus Labs on Medium", src: "/social/medium.svg", alt: "Medium", tone: "medium" },
  { href: "https://discord.com/invite/pdrNxRrApX", label: "Primus Labs on Discord", src: "/social/discord.svg", alt: "Discord", tone: "discord" },
  { href: "https://x.com/primus_labs", label: "Primus Labs on X", src: "/social/x.svg", alt: "X", tone: "x" },
] as const;

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="shell nav">
        <Link className="brand" href="/">
          <Image src="/logo.svg" alt="" width={40} height={40} unoptimized />
          Zoneclasp
        </Link>
        <nav className="nav-links">
          <LiveBadge />
          <Link href="/">Check</Link>
          <Link href="/verify">Verify</Link>
          <SessionChip />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-card">
        <p className="kicker">Community</p>
        <h2>Join us</h2>
        <p className="footer-copy">Primus Labs keeps the public channels here.</p>
        <div className="join">
          {JOIN.map((item) => (
            <a key={item.tone} className={`join-chip ${item.tone}`} href={item.href} target="_blank" rel="noreferrer" aria-label={item.label}>
              <Image src={item.src} alt={item.alt} width={28} height={28} unoptimized />
            </a>
          ))}
        </div>
        <a className="primus-foot" href="https://primuslabs.xyz" target="_blank" rel="noreferrer">
          <span className="primus-chip">
            <Image src="/brand/primus-logo.svg" alt="Primus" width={132} height={28} unoptimized />
          </span>
          <span>Built on Primus Labs zkTLS</span>
        </a>
      </div>
    </footer>
  );
}

export function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LivingBackground />
      <MouseGlow />
      <div className="page">
        <SiteHeader />
        {children}
        <SiteFooter />
      </div>
    </>
  );
}
