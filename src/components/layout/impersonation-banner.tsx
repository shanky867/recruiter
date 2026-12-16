"use client";

import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
} from "@fluentui/react-components";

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
    <div className="sticky top-0 z-50 w-full shadow-xs">
      <MessageBar intent="error" layout="singleline" className="!rounded-none">
        <MessageBarBody>
          IMPERSONATING: <strong>{targetName}</strong>
          {targetSrn ? ` (${targetSrn})` : ""} · {minutesLeft ?? 30}m remaining
          · Sensitive actions locked
        </MessageBarBody>
        <MessageBarActions>
          <form action="/api/admin/impersonation" method="POST">
            <input type="hidden" name="intent" value="exit" />
            <Button type="submit" size="small" appearance="outline">
              Exit Impersonation
            </Button>
          </form>
        </MessageBarActions>
      </MessageBar>
    </div>
  );
}
