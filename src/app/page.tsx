import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, Shuffle, Users } from "lucide-react";
import { getAuthContext } from "@/lib/auth/context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function HomePage() {
  const authContext = await getAuthContext();

  return (
    <div className="space-y-10 py-6">
      <Card className="p-8 sm:p-12">
        <div className="max-w-3xl space-y-5">
          <Badge variant="default">PES University · RR &amp; EC Campuses</Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--colorNeutralForeground1)] sm:text-5xl">
            Run club recruitments end-to-end without spreadsheets.
          </h1>
          <p className="text-base text-[var(--colorNeutralForeground2)] sm:text-lg">
            One portal for PESU clubs to onboard their team, build role-specific
            application forms, run multi-round online or offline interviews with
            randomized question sets, and convert selected applicants into members.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/clubs">
              <Button variant="outline" size="lg">
                Browse PESU Clubs
              </Button>
            </Link>
            {authContext ? (
              <Link href="/dashboard">
                <Button size="lg">
                  Go to My Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button size="lg">
                  Sign in with PESU Academy
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            )}
          </div>
        </div>
      </Card>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <Lock className="h-5 w-5 text-blue-600" />
            <CardTitle className="pt-2 text-base">Tenant-Isolated RBAC</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-600 dark:text-slate-400">
            Co-Heads, Vice-Heads, Domain Leads, and Interviewers enforced by both
            server checks and Postgres Row-Level Security.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Shuffle className="h-5 w-5 text-blue-600" />
            <CardTitle className="pt-2 text-base">Randomized Question Sets</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-600 dark:text-slate-400">
            Deterministic seeded question draws per candidate &amp; round with
            hidden reference answers and anti-leak isolation.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CheckCircle2 className="h-5 w-5 text-blue-600" />
            <CardTitle className="pt-2 text-base">Zero Double-Bookings</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-600 dark:text-slate-400">
            Postgres GIST exclusion constraints prevent overlapping slots for both
            interviewers and multi-role candidates.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Users className="h-5 w-5 text-blue-600" />
            <CardTitle className="pt-2 text-base">Offer to Member in 1 Click</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-600 dark:text-slate-400">
            Accepting an offer atomically creates the student&apos;s club membership
            with their assigned domain and role.
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
