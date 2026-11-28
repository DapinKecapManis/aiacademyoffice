import { NextResponse } from "next/server";
import { processTick } from "@/lib/server/workflow";
import { mutateState } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(): Promise<NextResponse> {
  const processed = await mutateState((state) => processTick(state));
  return NextResponse.json(
    { processed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
