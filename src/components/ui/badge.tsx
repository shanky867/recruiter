"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type BadgeVariant =
  | "default"
  | "secondary"
  | "success"
  | "warning"
  | "destructive"
  | "outline";

export interface BadgeProps {
  variant?: BadgeVariant;
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  title?: string;
}

const VARIANT_MAP: Record<BadgeVariant, string> = {
  default:
    "bg-[var(--accent)] text-[var(--accent-fg)] border-transparent",
  secondary:
    "bg-[var(--surface-muted)] text-[var(--fg-muted)] border-transparent",
  success:
    "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400",
  warning:
    "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400",
  destructive:
    "bg-red-500/10 text-red-700 border-red-500/20 dark:text-red-400",
  outline:
    "bg-transparent text-[var(--fg-muted)] border-[var(--border)]",
};

export function Badge({
  className,
  variant = "default",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight tracking-tight",
        VARIANT_MAP[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
