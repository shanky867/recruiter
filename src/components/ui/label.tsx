"use client";

import * as React from "react";
import { Label as FluentLabel } from "@fluentui/react-components";
import { cn } from "@/lib/utils/cn";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, children, ...props }, ref) => (
  <FluentLabel
    ref={ref}
    weight="semibold"
    className={cn("text-sm text-[var(--colorNeutralForeground1)]", className)}
    {...props}
  >
    {children}
  </FluentLabel>
));
Label.displayName = "Label";
