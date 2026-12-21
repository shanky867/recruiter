import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getAuthContext } from "@/lib/auth/context";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    title: "Tenant-isolated RBAC",
    body: "Preset and custom club roles enforced on the server and via Postgres Row-Level Security.",
  },
  {
    title: "Randomized question sets",
    body: "Deterministic seeded draws per candidate and round with hidden rubrics and anti-leak isolation.",
  },
  {
    title: "Conflict-free scheduling",
    body: "Self-booking or interviewer-allotted slots protected by Postgres GIST overlap checks.",
  },
  {
    title: "One-click onboarding",
    body: "Accepting an offer atomically converts the applicant into an active club member.",
  },
];

export default async function HomePage() {
  const authContext = await getAuthContext();

  return (
    <div className="py-12 sm:py-20">
      <section className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--fg-muted)]">
          PES University · RR &amp; EC Campuses
        </p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-[-0.035em] text-[var(--fg)] sm:text-6xl">
          Club recruitment,
          <br />
          quietly organized.
        </h1>
        <p className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-[var(--fg-muted)] sm:text-base">
          Applications, multi-round interviews, seeded question sets, events,
          and ledgers in one calm workspace for every PESU club.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {authContext ? (
            <Link href="/dashboard">
              <Button size="lg">
                Open dashboard
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </Link>
          ) : (
            <Link href="/login">
              <Button size="lg">
                Sign in with PESU
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </Link>
          )}
          <Link href="/clubs">
            <Button variant="outline" size="lg">
              Browse clubs
            </Button>
          </Link>
        </div>
      </section>

      <section className="mt-20 grid gap-px overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <div key={f.title} className="bg-[var(--surface)] p-6 sm:p-7">
            <span className="font-mono text-[11px] text-[var(--fg-subtle)]">
              0{i + 1}
            </span>
            <h2 className="mt-4 text-sm font-semibold tracking-tight text-[var(--fg)]">
              {f.title}
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--fg-muted)]">
              {f.body}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
