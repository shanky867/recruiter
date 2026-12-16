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
} from "@fluentui/react-components";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

const subscribeNoop = () => () => {};

function FluentThemeBridge({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const hydrated = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const theme =
    hydrated && resolvedTheme === "dark" ? webDarkTheme : webLightTheme;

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
