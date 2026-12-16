import type { Metadata } from "next";
import "./globals.css";
import { getAuthContext } from "@/lib/auth/context";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { Navbar } from "@/components/layout/navbar";

export const metadata: Metadata = {
  title: "PESU Clubs — Club Management & Recruitment Portal",
  description:
    "Multi-tenant club management, multi-round recruitment, randomized interview sets, and member directory for PES University.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const authContext = await getAuthContext();

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          {authContext?.isImpersonating && (
            <ImpersonationBanner
              targetName={authContext.profile.fullName}
              targetSrn={authContext.profile.srn}
              minutesLeft={authContext.impersonationMinutesLeft}
            />
          )}
          <Navbar authContext={authContext} />
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
