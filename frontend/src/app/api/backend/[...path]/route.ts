import { NextResponse, type NextRequest } from "next/server";
import { backendFetch } from "@/lib/server/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: Context): Promise<NextResponse> {
  if (!METHODS.has(request.method)) {
    return NextResponse.json({ detail: "Method Not Allowed" }, { status: 405 });
  }

  const { path } = await context.params;
  const targetPath = `/${path.map((segment) => encodeURIComponent(segment)).join("/")}`;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);

  const init: RequestInit = { method: request.method, headers, cache: "no-store" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    const body = await request.arrayBuffer();
    if (body.byteLength > 0) init.body = body;
  }

  let upstream: Response | null;
  try {
    upstream = await backendFetch(targetPath, init, request.nextUrl.search);
  } catch {
    return NextResponse.json({ detail: "Backend service is not available" }, { status: 502 });
  }
  if (!upstream) {
    return NextResponse.json({ detail: "Backend service is not bound" }, { status: 503 });
  }

  const responseHeaders = new Headers();
  const responseType = upstream.headers.get("content-type");
  const disposition = upstream.headers.get("content-disposition");
  if (responseType) responseHeaders.set("content-type", responseType);
  if (disposition) responseHeaders.set("content-disposition", disposition);
  responseHeaders.set("cache-control", "no-store");

  return new NextResponse(await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export function GET(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}

export function HEAD(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}

export function POST(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}

export function PUT(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}

export function PATCH(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}

export function DELETE(request: NextRequest, context: Context): Promise<NextResponse> {
  return handle(request, context);
}
