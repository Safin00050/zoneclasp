import type { QuorumCheck, ResolverReading } from "@/lib/types";

function ResolverCard({ reading }: { reading: ResolverReading }) {
  const title = reading.resolver === "google" ? "Google Public DNS" : "Cloudflare 1.1.1.1";
  return (
    <article className="resolver">
      <h3>{title}</h3>
      <p className="small muted mono">{reading.url}</p>
      {reading.error ? <p className="fail">{reading.error}</p> : null}
      <p>
        Status {reading.status ?? "n/a"} {reading.statusName}
        {" · "}
        AD {reading.ad === null ? "n/a" : reading.ad ? "true" : "false"}
      </p>
      {reading.answers.length === 0 ? <p className="muted">No answers.</p> : null}
      {reading.answers.map((answer, index) => (
        <div className="answer" key={`${answer.name}-${index}`}>
          <div className="mono">{answer.data}</div>
          <div className="small muted">
            raw: <span className="mono">{reading.rawAnswers[index]?.data}</span>
            {" · "}TTL {answer.ttl}
          </div>
        </div>
      ))}
    </article>
  );
}

export function QuorumView({ checks }: { checks: QuorumCheck[] }) {
  return (
    <div>
      {checks.map((check) => (
        <section key={check.check} style={{ marginTop: 22 }}>
          <h2 style={{ fontSize: "1.5rem" }}>{check.check.toUpperCase()}</h2>
          <p className="muted">
            {check.queryName} · {check.queryType}
          </p>
          <p className={check.agree ? "agree" : "disagree"}>
            {check.agree ? "2 of 2 resolvers agree." : "Resolvers disagree."} {check.summary}
          </p>
          {check.policy ? (
            <p className="small">
              DMARC policy observed: {check.policy.observed ?? "none"}. Requested: {check.policy.requested}.{" "}
              {check.policy.pass ? "Meets the requested policy." : "Does not meet the requested policy."}
            </p>
          ) : null}
          {check.privacy ? <p className="small">{check.privacy.note}</p> : null}
          <div className="quorum">
            <ResolverCard reading={check.google} />
            <ResolverCard reading={check.cloudflare} />
          </div>
        </section>
      ))}
    </div>
  );
}
