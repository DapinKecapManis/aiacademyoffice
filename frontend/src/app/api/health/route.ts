import { NextResponse } from "next/server";
import { stateAvailable } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const ok = await stateAvailable();
  return NextResponse.json(
    { status: ok ? "ok" : "error", db: ok },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
