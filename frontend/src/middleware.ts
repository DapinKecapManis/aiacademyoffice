import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname === "/api/cron/tick") return NextResponse.next();
  const user = process.env.APP_USER ?? "director";
  const passcode = process.env.APP_PASSCODE;
  if (!passcode) return NextResponse.next();

  const header = request.headers.get("authorization");
  if (!header?.startsWith("Basic ")) return unauthorized();
  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return unauthorized();
  }
  const separator = decoded.indexOf(":");
  const suppliedUser = separator < 0 ? decoded : decoded.slice(0, separator);
  const suppliedPass = separator < 0 ? "" : decoded.slice(separator + 1);
  if (suppliedUser !== user || suppliedPass !== passcode) return unauthorized();
  return NextResponse.next();
}

function unauthorized(): NextResponse {
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Ai Academic Office", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
