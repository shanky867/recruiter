"use client";

import * as React from "react";
import {
  Badge as FluentBadge,
  type BadgeProps as FluentBadgeProps,
} from "@fluentui/react-components";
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

const VARIANT_MAP: Record<
  BadgeVariant,
  {
    appearance: FluentBadgeProps["appearance"];
    color: FluentBadgeProps["color"];
  }
> = {
  default: { appearance: "tint", color: "brand" },
  secondary: { appearance: "tint", color: "subtle" },
  success: { appearance: "tint", color: "success" },
  warning: { appearance: "tint", color: "warning" },
  destructive: { appearance: "tint", color: "danger" },
  outline: { appearance: "outline", color: "informative" },
};

export function Badge({
  className,
  variant = "default",
  children,
  ...props
}: BadgeProps) {
  const mapped = VARIANT_MAP[variant];
  return (
    <FluentBadge
      appearance={mapped.appearance}
      color={mapped.color}
      shape="rounded"
      size="medium"
      className={cn("font-medium", className)}
      {...props}
    >
      {children}
    </FluentBadge>
  );
}
