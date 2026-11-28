import { NextResponse, type NextRequest } from "next/server";
import { processTick } from "@/lib/server/workflow";
import { mutateState } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || header !== `Bearer ${secret}`) return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  const processed = await mutateState((state) => processTick(state));
  return NextResponse.json({ processed }, { headers: { "Cache-Control": "no-store" } });
}
