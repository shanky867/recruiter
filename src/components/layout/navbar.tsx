import Link from "next/link";
import { logoutAction } from "@/actions/auth";
import type { AuthContext } from "@/lib/auth/context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "./theme-toggle";

interface NavbarProps {
  authContext: AuthContext | null;
}

export function Navbar({ authContext }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--colorNeutralStroke2)] bg-[var(--colorNeutralBackground1)]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--colorNeutralForeground1)]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--colorBrandBackground)] text-xs font-extrabold text-white">
              P
            </span>
            <span>PESU Clubs</span>
          </Link>
          <nav className="hidden items-center gap-4 text-sm font-medium text-[var(--colorNeutralForeground2)] md:flex">
            <Link
              href="/clubs"
              className="hover:text-[var(--colorNeutralForeground1)]"
            >
              Clubs
            </Link>
            {authContext && (
              <Link
                href="/dashboard"
                className="hover:text-[var(--colorNeutralForeground1)]"
              >
                My Dashboard
              </Link>
            )}
            {authContext?.isSuperAdminEffective && (
              <Link
                href="/admin"
                className="text-[var(--colorBrandForeground1)] hover:underline"
              >
                Super-Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {authContext ? (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-[var(--colorNeutralForeground1)]">
                  {authContext.profile.fullName}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <span className="text-[11px] text-[var(--colorNeutralForeground3)]">
                    {authContext.profile.srn ?? "Anonymized"}
                  </span>
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {authContext.profile.campus}
                  </Badge>
                </div>
              </div>
              <form action={logoutAction}>
                <Button type="submit" variant="outline" size="sm">
                  Log out
                </Button>
              </form>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login">
                <Button size="sm">Sign in with PESU</Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
