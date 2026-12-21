"use client";

interface ImpersonationBannerProps {
  targetName: string;
  targetSrn: string | null;
  minutesLeft: number | null;
}

export function ImpersonationBanner({
  targetName,
  targetSrn,
  minutesLeft,
}: ImpersonationBannerProps) {
  return (
    <div className="sticky top-0 z-50 border-b border-red-500/20 bg-red-500/10 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-2 text-xs text-red-700 dark:text-red-300 sm:px-8">
        <p className="truncate">
          <span className="font-semibold">Impersonating</span> {targetName}
          {targetSrn ? ` (${targetSrn})` : ""} · {minutesLeft ?? 30}m left ·
          Sensitive actions locked
        </p>
        <form action="/api/admin/impersonation" method="POST">
          <input type="hidden" name="intent" value="exit" />
          <button
            type="submit"
            className="cursor-pointer rounded-md border border-red-500/30 bg-transparent px-2.5 py-1 text-xs font-medium transition-colors hover:bg-red-500/15"
          >
            Exit
          </button>
        </form>
      </div>
    </div>
  );
}
