"use client";

import * as React from "react";
import { Button as FluentButton } from "@fluentui/react-components";
import { cn } from "@/lib/utils/cn";

export type ButtonVariant =
  | "default"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive";

export type ButtonSize = "default" | "sm" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "default",
      size = "default",
      children,
      ...props
    },
    ref,
  ) => {
    const appearance =
      variant === "secondary"
        ? "secondary"
        : variant === "outline"
          ? "outline"
          : variant === "ghost"
            ? "subtle"
            : "primary";

    const fluentSize =
      size === "sm" || size === "icon"
        ? "small"
        : size === "lg"
          ? "large"
          : "medium";

    return (
      <FluentButton
        ref={ref}
        appearance={appearance}
        size={fluentSize}
        className={cn(
          size === "icon" && "!min-w-8 !px-1.5",
          variant === "destructive" &&
            "!border-transparent !bg-[#c50f1f] !text-white hover:!bg-[#b10e1c] active:!bg-[#960b18]",
          className,
        )}
        {...props}
      >
        {children}
      </FluentButton>
    );
  },
);
Button.displayName = "Button";
