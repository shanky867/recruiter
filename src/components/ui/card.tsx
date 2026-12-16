"use client";

import * as React from "react";
import { Card as FluentCard } from "@fluentui/react-components";
import { cn } from "@/lib/utils/cn";

const EXPLICIT_PADDING_RE = /(?:^|\s)p[xytrbl]?-/;

export function Card({
  className,
  style,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const hasExplicitPadding = Boolean(className && EXPLICIT_PADDING_RE.test(className));

  return (
    <FluentCard
      appearance="filled"
      style={hasExplicitPadding ? { gap: 0, ...style } : { padding: 0, gap: 0, ...style }}
      className={cn(
        "rounded-lg border border-[var(--colorNeutralStroke2)] bg-[var(--colorNeutralBackground1)] text-[var(--colorNeutralForeground1)] shadow-xs",
        className,
      )}
      {...props}
    >
      {children}
    </FluentCard>
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("flex flex-col space-y-1.5 p-6", className)} {...props} />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-lg font-semibold leading-none tracking-tight text-[var(--colorNeutralForeground1)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-sm text-[var(--colorNeutralForeground3)]", className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6 pt-0", className)} {...props} />;
}
