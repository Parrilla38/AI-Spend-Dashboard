import { NextRequest, NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getSettings());
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as { usdToEur?: number };
  const usdToEur = Number(body.usdToEur);
  if (!Number.isFinite(usdToEur) || usdToEur <= 0) {
    return NextResponse.json({ error: "Tasa USD a EUR invalida." }, { status: 400 });
  }
  updateSettings({ usdToEur });
  return NextResponse.json(getSettings());
}
