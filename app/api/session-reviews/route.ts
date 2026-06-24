import { NextRequest, NextResponse } from "next/server";
import { upsertSessionReview } from "@/lib/db";
import type { SessionReview, TaskCategory } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tasks: TaskCategory[] = ["codigo", "debugging", "diseno-ui", "documentos", "investigacion", "datos", "automatizacion", "estrategia", "otro"];

export async function POST(request: NextRequest) {
  const body = (await request.json()) as Partial<SessionReview>;
  if (!body.sessionId || !tasks.includes(body.task as TaskCategory)) {
    return NextResponse.json({ error: "Datos de valoracion invalidos." }, { status: 400 });
  }

  const rating = Math.max(0, Math.min(5, Number(body.rating ?? 0)));
  upsertSessionReview({
    sessionId: body.sessionId,
    task: body.task as TaskCategory,
    rating,
    note: String(body.note ?? ""),
    outcome: String(body.outcome ?? ""),
    updatedAt: new Date().toISOString()
  });

  return NextResponse.json({ ok: true });
}
