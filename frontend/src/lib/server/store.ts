import { emptyState } from "@/lib/server/seed";
import type { StoreState } from "@/lib/server/types";

const KEY = process.env.STATE_STORE_KEY ?? "ai-office-state";
const TTL_SECONDS = Math.max(300, Number(process.env.STATE_TTL_SECONDS ?? 86400));

type MemoryValue = { value: string; expires: number };

const shared = globalThis as unknown as {
  aiOfficeMemory?: MemoryValue;
  aiOfficeMutation?: Promise<unknown>;
};

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.STATE_STORE_URL;
  const token = process.env.STATE_STORE_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

async function redisGet(config: { url: string; token: string }): Promise<string | null> {
  const res = await fetch(`${config.url}/get/${encodeURIComponent(KEY)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}` },
    body: "",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`State store read failed: ${res.status}`);
  const payload = (await res.json()) as { result?: string | null };
  return payload.result ?? null;
}

async function redisSet(config: { url: string; token: string }, value: string): Promise<void> {
  const encoded = Buffer.from(value, "utf8").toString("base64url");
  const res = await fetch(`${config.url}/set/${encodeURIComponent(KEY)}/${encoded}?EX=${TTL_SECONDS}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}` },
    body: "",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`State store write failed: ${res.status}`);
}

function decode(value: string): StoreState {
  const state = JSON.parse(value) as StoreState;
  if (state.version !== 1) return emptyState();
  return state;
}

async function persist(state: StoreState): Promise<void> {
  const value = JSON.stringify(state);
  const config = redisConfig();
  if (config) {
    await redisSet(config, value);
    return;
  }
  shared.aiOfficeMemory = { value, expires: Date.now() + TTL_SECONDS * 1000 };
}

export async function loadState(): Promise<StoreState> {
  const config = redisConfig();
  if (config) {
    const value = await redisGet(config);
    return value ? decode(value) : emptyState();
  }
  const memory = shared.aiOfficeMemory;
  if (memory && memory.expires > Date.now()) return decode(memory.value);
  const fresh = emptyState();
  await persist(fresh);
  return fresh;
}

export function mutateState<T>(mutation: (state: StoreState) => T | Promise<T>): Promise<T> {
  const next = (shared.aiOfficeMutation ?? Promise.resolve()).then(async () => {
    const state = await loadState();
    const result = await mutation(state);
    state.revision += 1;
    await persist(state);
    return result;
  });
  shared.aiOfficeMutation = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function stateAvailable(): Promise<boolean> {
  try {
    await loadState();
    return true;
  } catch {
    return false;
  }
}
