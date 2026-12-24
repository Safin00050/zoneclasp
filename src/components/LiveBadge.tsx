import Image from "next/image";
import { primusConfigured } from "@/lib/primus";

function BadgeLogo() {
  return <Image className="badge-logo" src="/brand/primus-mark.svg" alt="" width={18} height={18} unoptimized />;
}

export function LiveBadge() {
  const proofsOn = primusConfigured();

  if (!proofsOn) {
    return (
      <span className="live-badge pending" title="Built for Primus zkTLS. Live proofs turn on once Primus keys are set.">
        <BadgeLogo />
        Primus keys pending
      </span>
    );
  }

  return (
    <span className="live-badge" title="Primus proofs are available">
      <BadgeLogo />
      <span className="tick" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none">
          <path d="M3.5 8.2 6.4 11l6.1-6.4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      Live on Primus
    </span>
  );
}
