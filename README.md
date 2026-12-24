# Zoneclasp

Zoneclasp records what a domain's live DNS and mail-security answers were at a given moment. It asks Google Public DNS and Cloudflare 1.1.1.1 for the same record and keeps both readings on one receipt.

Live demo: [https://zoneclasp.vercel.app](https://zoneclasp.vercel.app)

People still paste screenshots of `dig` or MXToolbox into SOC 2, ISO 27001, and vendor questionnaires. Those images are easy to edit. A receipt with both resolver readings, a timestamp, and an optional Primus zkTLS proof is a better record for mail delivery work, domain sales, and incident notes.

![Zoneclasp](docs/logo.svg)

## Why it matters

A single public DNS answer can be stale, cached, or simply wrong for a few minutes. Zoneclasp asks two independent resolvers in the same check. When the answers agree, the receipt says so. When they do not, both sides stay visible. Saving the receipt is a separate step, so a lookup is not a public record until someone chooses to keep it.

## How a Primus proof works

Live proofs stay off until `ZONECLASP_PRIMUS_APP_ID` and `ZONECLASP_PRIMUS_APP_SECRET` are set. Until then the app still reads both resolvers and can save an unsigned receipt.

When both keys are present, the server uses [`@primuslabs/zktls-core-sdk`](https://www.npmjs.com/package/@primuslabs/zktls-core-sdk) in `proxytls` mode. Because a single TLS session talks to one host at a time, each selected record runs two separate single-URL attestations — one to Google DoH (`dns.google`) and one to Cloudflare DoH (`mozilla.cloudflare-dns.com`) — verifies both attestor signatures on the server, and combines both proofs into one receipt.

```ts
const request = {
  url:
    resolver === "google"
      ? `https://dns.google/resolve?name=${name}&type=${type}`
      : `https://mozilla.cloudflare-dns.com/dns-query?name=${name}&type=${type}`,
  method: "GET",
  header: resolver === "cloudflare" ? { Accept: "application/dns-json" } : {},
  body: "",
};

const responseResolves = [
  { keyName: `${prefix}_status`, parseType: "json", parsePath: "$.Status" },
  { keyName: `${prefix}_ad`, parseType: "json", parsePath: "$.AD" },
  { keyName: `${prefix}_data_0`, parseType: "json", parsePath: "$.Answer[0].data" },
];

const attRequest = client.generateRequestParams(request, responseResolves);
attRequest.setAttMode({ algorithmType: "proxytls", resultType: "plain" });
attRequest.setAttConditions([[{ field: `${prefix}_status`, op: "=", value: "0" }]]);
attRequest.setAdditionParams(JSON.stringify({ auditRef, domain, check, resolver, app: "zoneclasp" }));

const attestation = await client.startAttestation(attRequest, { timeout: 60000 });
```

Conditions match the `keyName` of a resolved field. Status `0` is NOERROR, so each proof requires the resolver to succeed. A private TXT token can be hashed with `{ field: "g_data_0", op: "SHA256" }` so the receipt can show the record existed without printing the token. An audit or ticket reference is passed through `additionParams`.

`verifyAttestation` checks every attestor signature in the receipt (both Google and Cloudflare for every checked record). It does not re-fetch DNS, and this app does not write anything to a chain.

## Features

- DMARC (`TXT` at `_dmarc.<domain>`), SPF (`TXT` starting with `v=spf1`), MX, CAA, and the DNSSEC AD flag.
- Presets for a few well-known domains, plus a check-all control. One request can include one to five different checks.
- Google and Cloudflare side by side. Cloudflare often quotes TXT strings; the page shows a normalized value and keeps the raw bytes.
- A shareable `/r/<id>` receipt with the decoded result, both readings, the timestamp, the attestor, a downloadable JSON bundle, and a drift list from earlier checks in the same browser.
- `/verify` checks every attestor signature in a pasted receipt or raw attestation and rejects any edited bundle. A tamper control flips one field so the difference is easy to see.
- Optional sign-in with a browser wallet (MetaMask, Rabby, Coinbase Wallet, Bitget Wallet, Trust Wallet) or a typed Discord, Gmail, or X name. The checker works without signing in.
- Anyone can request a proof, with a short-lived page token, per-network and per-page limits, three attestations an hour, and a hard daily cap.

## Screenshots

The checker sits on a black field with a faint starfield and a few falling comets.

![Desktop checker](docs/desktop-hero.png)

![Mobile checker](docs/mobile-hero.png)

## Local setup

Node.js 22.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Leave the Primus values blank to use the unsigned lookup. Fill both when you want live proofs.

## Environment

| Name | Required | Purpose |
| --- | --- | --- |
| `ZONECLASP_PRIMUS_APP_ID` | For live proofs | Primus app id from the [Developer Hub](https://dev.primuslabs.xyz) |
| `ZONECLASP_PRIMUS_APP_SECRET` | For live proofs | Matching app secret. Keep it on the server. |
| `ZONECLASP_TOKEN_SECRET` | Recommended on Vercel | HMAC secret for page sessions and self-contained signed receipt links. |
| `DATABASE_URL` | Optional | Postgres for shared rate limits and stored receipts across instances. Leave unset to run in DB-free mode. |

Copy `.env.example`. Do not commit real values. The app does not read `PRIMUS_APP_ID` or `PRIMUS_APP_SECRET`.

## Deploy on Vercel

The app is a Next.js App Router project and runs without a database.

1. Import the repository in Vercel. The detected framework is Next.js. The install command is `npm install` and the build command is `npm run build`.
2. Use Node.js 22. The `engines` field already asks for `22.x`.
3. Add three server environment variables: `ZONECLASP_PRIMUS_APP_ID`, `ZONECLASP_PRIMUS_APP_SECRET`, and `ZONECLASP_TOKEN_SECRET`.
4. Deploy. Routes are dynamic, `next.config.ts` traces the Primus SDK runtime files into `/api/attest` and `/api/verify`, and saved receipts travel in HMAC-signed `/r/<id>?p=...` links with no database required.

Without the Primus variables the site still answers lookups. If you later add Postgres and set `DATABASE_URL`, `npm run build` runs the SQL migrations automatically.

## Verify a receipt

1. Open a saved receipt and download the JSON bundle.
2. Go to `/verify`, paste or upload the file, and press Verify.
3. Press Tamper this bundle. Verification should fail.

An unsigned lookup receipt fails signature verification. That is expected until both Primus keys are set and a proof is created.

## Primus

- [Primus Labs](https://primuslabs.xyz/)
- [zkTLS Core SDK](https://docs.primuslabs.xyz/enterprise/core-sdk/overview/)
- [GitHub](https://github.com/primus-labs)
- [Discord](https://discord.com/invite/pdrNxRrApX)
- [X](https://x.com/primus_labs)
- [Medium](https://medium.com/@primuslabs)

## Scripts

- `npm run dev` starts the app
- `npm run build` builds and applies SQL migrations when `DATABASE_URL` is set
- `npm run start` serves the production build
- `npm run lint` runs ESLint
- `npm run typecheck` runs TypeScript

## License

MIT. Copyright 2026 Safin. See `LICENSE`.
