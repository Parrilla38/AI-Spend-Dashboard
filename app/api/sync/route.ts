import { NextResponse } from "next/server";
import { syncUsage } from "@/lib/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(syncUsage());
}
