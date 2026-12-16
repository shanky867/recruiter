"use client";

import * as React from "react";
import { Input as FluentInput, type InputProps } from "@fluentui/react-components";
import { cn } from "@/lib/utils/cn";

type FluentSupportedType = NonNullable<InputProps["type"]>;

const FLUENT_TYPES = new Set<string>([
  "text",
  "email",
  "password",
  "search",
  "tel",
  "url",
  "date",
  "datetime-local",
  "month",
  "number",
  "time",
  "week",
]);

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(
  (
    { className, type = "text", value, defaultValue, onChange, ...rest },
    ref,
  ) => {
    if (!FLUENT_TYPES.has(type)) {
      return (
        <input
          ref={ref}
          type={type}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          className={cn(
            "flex h-8 w-full rounded-[4px] border border-[var(--colorNeutralStroke1)] bg-[var(--colorNeutralBackground1)] px-2.5 py-1 text-sm text-[var(--colorNeutralForeground1)] focus-visible:outline-2 focus-visible:outline-[var(--colorCompoundBrandStroke)] disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
          {...rest}
        />
      );
    }

    const { size: _htmlSize, children: _children, ...fluentSafeProps } = rest;
    void _htmlSize;
    void _children;

    return (
      <FluentInput
        ref={ref}
        type={type as FluentSupportedType}
        appearance="outline"
        value={value !== undefined ? String(value) : undefined}
        defaultValue={
          defaultValue !== undefined ? String(defaultValue) : undefined
        }
        onChange={onChange ? (ev) => onChange(ev) : undefined}
        className={cn("w-full", className)}
        {...fluentSafeProps}
      />
    );
  },
);
Input.displayName = "Input";
