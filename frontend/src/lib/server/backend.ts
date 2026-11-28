const BACKEND_PATH = /^(?:\/health|\/llms\.txt|\/api\/v1(?:\/.*)?)$/;

export function backendBaseUrl(): string | null {
  const raw = process.env.BACKEND_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function backendPath(path: string): string | null {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (!BACKEND_PATH.test(normalized)) return null;
  try {
    if (decodeURIComponent(normalized).split("/").includes("..")) return null;
  } catch {
    return null;
  }
  return normalized;
}

export async function backendFetch(path: string, init: RequestInit = {}, search = ""): Promise<Response | null> {
  const base = backendBaseUrl();
  const safePath = backendPath(path);
  if (!base || !safePath) return null;
  const target = new URL(`${base}${safePath}${search}`);
  return fetch(target, { ...init, cache: "no-store" });
}

export async function backendHealth(): Promise<boolean | null> {
  try {
    const response = await backendFetch("/health");
    if (!response) return null;
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: string };
    return body.status === "ok";
  } catch {
    return false;
  }
}
