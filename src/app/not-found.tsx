import Link from "next/link";
import { Reveal } from "@/components/Reveal";

export default function NotFound() {
  return (
    <main className="shell section">
      <Reveal>
        <p className="kicker">Missing page</p>
        <h1>That page is not here</h1>
        <p className="lede">No receipt or route matches this address.</p>
        <p>
          <Link href="/">Back to the checker</Link>
        </p>
      </Reveal>
    </main>
  );
}
