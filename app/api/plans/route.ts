import { NextRequest, NextResponse } from "next/server";
import { deletePlan, getPlans, upsertPlan } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getPlans());
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const id = upsertPlan({
    id: body.id,
    name: String(body.name || "Plan"),
    provider: body.provider === "anthropic" ? "anthropic" : "openai",
    monthlyUsd: Number(body.monthlyUsd || 0),
    activeSince: String(body.activeSince || new Date().toISOString().slice(0, 10))
  });
  return NextResponse.json({ id });
}

export async function DELETE(request: NextRequest) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isFinite(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  deletePlan(id);
  return NextResponse.json({ ok: true });
}
