import Link from "next/link";
import { logoutAction } from "@/actions/auth";
import type { AuthContext } from "@/lib/auth/context";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./theme-toggle";

interface NavbarProps {
  authContext: AuthContext | null;
}

export function Navbar({ authContext }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--fg)]"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[11px] font-bold text-[var(--accent-fg)]">
              P
            </span>
            <span>PESU Clubs</span>
          </Link>
          <nav className="hidden items-center gap-5 text-[13px] font-medium text-[var(--fg-muted)] md:flex">
            <Link
              href="/clubs"
              className="transition-colors hover:text-[var(--fg)]"
            >
              Clubs
            </Link>
            {authContext && (
              <Link
                href="/dashboard"
                className="transition-colors hover:text-[var(--fg)]"
              >
                Dashboard
              </Link>
            )}
            {authContext?.isSuperAdminEffective && (
              <Link
                href="/admin"
                className="transition-colors hover:text-[var(--fg)]"
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          {authContext ? (
            <div className="flex items-center gap-3">
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-xs font-medium text-[var(--fg)]">
                  {authContext.profile.fullName}
                </p>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  {authContext.profile.srn ?? "Anonymized"} ·{" "}
                  {authContext.profile.campus}
                </p>
              </div>
              <form action={logoutAction}>
                <Button type="submit" variant="ghost" size="sm">
                  Log out
                </Button>
              </form>
            </div>
          ) : (
            <Link href="/login">
              <Button size="sm">Sign in</Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
