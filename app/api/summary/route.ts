import { NextRequest, NextResponse } from "next/server";
import { getDashboardSummary } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const range = new URL(request.url).searchParams.get("range");
  const safeRange = range === "today" || range === "week" || range === "month" || range === "total" ? range : "month";
  return NextResponse.json(getDashboardSummary(true, safeRange));
}
