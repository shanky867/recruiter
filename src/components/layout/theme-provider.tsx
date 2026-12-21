"use client";

import * as React from "react";
import { useServerInsertedHTML } from "next/navigation";
import {
  createDOMRenderer,
  FluentProvider,
  RendererProvider,
  renderToStyleElements,
  SSRProvider,
  webDarkTheme,
  webLightTheme,
  type Theme,
} from "@fluentui/react-components";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

const FONT_STACK =
  'var(--font-inter), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const minimalLightTheme: Theme = {
  ...webLightTheme,
  fontFamilyBase: FONT_STACK,
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  colorNeutralBackground1: "#ffffff",
  colorNeutralBackground2: "#fafafa",
  colorNeutralBackground3: "#f4f4f5",
  colorNeutralForeground1: "#09090b",
  colorNeutralForeground2: "#3f3f46",
  colorNeutralForeground3: "#71717a",
  colorNeutralStroke1: "#e4e4e7",
  colorNeutralStroke2: "#e4e4e7",
  colorBrandBackground: "#18181b",
  colorBrandBackgroundHover: "#27272a",
  colorBrandBackgroundPressed: "#09090b",
  colorCompoundBrandBackground: "#18181b",
  colorCompoundBrandBackgroundHover: "#27272a",
  colorCompoundBrandBackgroundPressed: "#09090b",
  colorCompoundBrandStroke: "#18181b",
  colorCompoundBrandStrokeHover: "#18181b",
  colorCompoundBrandStrokePressed: "#09090b",
  colorBrandForeground1: "#18181b",
  colorBrandForeground2: "#3f3f46",
  colorNeutralForegroundOnBrand: "#fafafa",
  borderRadiusMedium: "8px",
  borderRadiusLarge: "12px",
};

const minimalDarkTheme: Theme = {
  ...webDarkTheme,
  fontFamilyBase: FONT_STACK,
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  colorNeutralBackground1: "#111113",
  colorNeutralBackground2: "#09090b",
  colorNeutralBackground3: "#18181b",
  colorNeutralForeground1: "#fafafa",
  colorNeutralForeground2: "#d4d4d8",
  colorNeutralForeground3: "#a1a1aa",
  colorNeutralStroke1: "#27272a",
  colorNeutralStroke2: "#27272a",
  colorBrandBackground: "#fafafa",
  colorBrandBackgroundHover: "#e4e4e7",
  colorBrandBackgroundPressed: "#d4d4d8",
  colorCompoundBrandBackground: "#fafafa",
  colorCompoundBrandBackgroundHover: "#e4e4e7",
  colorCompoundBrandBackgroundPressed: "#d4d4d8",
  colorCompoundBrandStroke: "#fafafa",
  colorCompoundBrandStrokeHover: "#fafafa",
  colorCompoundBrandStrokePressed: "#fafafa",
  colorBrandForeground1: "#fafafa",
  colorBrandForeground2: "#d4d4d8",
  colorNeutralForegroundOnBrand: "#09090b",
  borderRadiusMedium: "8px",
  borderRadiusLarge: "12px",
};

const subscribeNoop = () => () => {};

function FluentThemeBridge({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const hydrated = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const theme =
    hydrated && resolvedTheme === "dark" ? minimalDarkTheme : minimalLightTheme;

  return (
    <FluentProvider
      theme={theme}
      className="min-h-screen bg-[var(--bg)] text-[var(--fg)]"
    >
      {children}
    </FluentProvider>
  );
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [renderer] = React.useState(() => createDOMRenderer());
  const didRenderRef = React.useRef(false);

  useServerInsertedHTML(() => {
    if (didRenderRef.current) return null;
    didRenderRef.current = true;
    return <>{renderToStyleElements(renderer)}</>;
  });

  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <NextThemesProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <FluentThemeBridge>{children}</FluentThemeBridge>
        </NextThemesProvider>
      </SSRProvider>
    </RendererProvider>
  );
}
