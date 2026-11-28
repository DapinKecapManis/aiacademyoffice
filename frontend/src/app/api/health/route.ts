import { NextResponse } from "next/server";
import { backendHealth } from "@/lib/server/backend";
import { stateAvailable } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const [state, backend] = await Promise.all([stateAvailable(), backendHealth()]);
  const ok = state && backend !== false;
  return NextResponse.json(
    { status: ok ? "ok" : "error", db: state, backend: backend === null ? "not_bound" : backend ? "ok" : "error" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
