import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { PesuLoginForm } from "@/components/auth/pesu-login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect("/dashboard");
  }

  const sp = await searchParams;
  const rawNext = typeof sp.next === "string" ? sp.next.trim() : "";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";

  return <PesuLoginForm nextPath={safeNext} />;
}
