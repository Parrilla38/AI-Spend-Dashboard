import { NextRequest, NextResponse } from "next/server";
import { deleteBudget, getBudgets, upsertBudget } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getBudgets());
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const scope = body.scope === "anthropic" || body.scope === "openai" ? body.scope : "global";
  const id = upsertBudget({
    id: body.id,
    scope,
    monthlyUsd: Number(body.monthlyUsd || 0),
    alertAtPercent: Number(body.alertAtPercent || 80)
  });
  return NextResponse.json({ id });
}

export async function DELETE(request: NextRequest) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  deleteBudget(id);
  return NextResponse.json({ ok: true });
}
