import { NextResponse } from "next/server";
import { primusConfigured } from "@/lib/primus";

export const dynamic = "force-dynamic";

export async function GET() {
  let google = false;
  let cloudflare = false;
  try {
    const response = await fetch("https://dns.google/resolve?name=example.com&type=A", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    google = response.ok;
  } catch {
    google = false;
  }
  try {
    const response = await fetch("https://mozilla.cloudflare-dns.com/dns-query?name=example.com&type=A", {
      headers: { Accept: "application/dns-json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    cloudflare = response.ok;
  } catch {
    cloudflare = false;
  }

  const proofsEnabled = primusConfigured();
  return NextResponse.json({
    proofsEnabled,
    primusLive: proofsEnabled,
    resolvers: { google, cloudflare },
    live: google && cloudflare,
  });
}
