"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, children, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      "text-xs font-medium tracking-tight text-[var(--fg-muted)]",
      className,
    )}
    {...props}
  >
    {children}
  </label>
));
Label.displayName = "Label";
