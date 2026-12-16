import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { dbAdmin } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!process.env.DATABASE_POOL_URL && !process.env.DATABASE_DIRECT_URL) {
    return NextResponse.json(
      { ok: false, error: "Database URL not configured" },
      { status: 503 },
    );
  }

  try {
    await dbAdmin.execute(sql`select 1`);
    return NextResponse.json(
      { ok: true, db: "connected", timestamp: new Date().toISOString() },
      { status: 200 },
    );
  } catch (error) {
    console.error("Health check failed", error);
    return NextResponse.json(
      { ok: false, db: "disconnected" },
      { status: 503 },
    );
  }
}
