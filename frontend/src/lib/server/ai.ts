import type { WebStep } from "@/lib/api";
import type { StoreState } from "@/lib/server/types";

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const COOLDOWN_SECONDS = Math.max(30, Number(process.env.AI_MODEL_COOLDOWN_SECONDS ?? 300));
const MAX_PROMPT_CHARS = Math.max(8000, Number(process.env.AI_MAX_PROMPT_CHARS ?? 120000));

export type ModelResult = {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
};

export class StageFailure extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

function models(): string[] {
  const raw = process.env.AI_MODELS ?? "gpt-4o-mini,gpt-4o";
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function trim(text: string): string {
  return text.length <= MAX_PROMPT_CHARS ? text : `${text.slice(0, MAX_PROMPT_CHARS)}\n[... truncated ...]`;
}

export async function callModel(
  state: StoreState,
  input: { system: string; user: string; maxTokens?: number },
): Promise<ModelResult> {
  const key = process.env.AI_API_KEY;
  if (!key) throw new StageFailure("AI_API_KEY is not configured", "model_unavailable");
  const baseUrl = (process.env.AI_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const candidates = models().filter((model) => {
    const until = state.modelCooldowns[model];
    return !until || Date.parse(until) <= Date.now();
  });
  if (candidates.length === 0) throw new StageFailure("All configured AI models are cooling down", "model_unavailable");

  let lastError = "The AI provider did not answer.";
  for (const model of candidates) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: Number(process.env.AI_TEMPERATURE ?? 0.3),
          max_tokens: input.maxTokens ?? Number(process.env.AI_MAX_TOKENS ?? 4000),
          messages: [
            { role: "system", content: trim(input.system) },
            { role: "user", content: trim(input.user) },
          ],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(Number(process.env.AI_TIMEOUT_SECONDS ?? 120) * 1000),
      });
      if (!res.ok) {
        lastError = `AI provider returned ${res.status} for ${model}.`;
        if ([402, 403, 404, 408, 409, 429, 500, 502, 503, 504].includes(res.status)) {
          state.modelCooldowns[model] = new Date(Date.now() + COOLDOWN_SECONDS * 1000).toISOString();
          continue;
        }
        throw new StageFailure(lastError, "model_error");
      }
      const payload = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = payload.choices?.[0]?.message?.content?.trim();
      if (!text) throw new StageFailure(`The AI model ${model} returned an empty answer.`, "empty_answer");
      return {
        text,
        model,
        inputTokens: payload.usage?.prompt_tokens ?? 0,
        outputTokens: payload.usage?.completion_tokens ?? 0,
      };
    } catch (error) {
      if (error instanceof StageFailure && error.code === "empty_answer") throw error;
      lastError = error instanceof Error ? error.message : lastError;
    }
  }
  throw new StageFailure(lastError, "model_unavailable");
}

function privateTerms(state: StoreState): string[] {
  const profile = state.profile;
  const values = [profile.name, profile.summary, profile.goal, profile.constraints, profile.notes];
  const found: string[] = [];
  if (profile.name.trim().length > 2) found.push(profile.name.trim());
  for (const value of values) {
    for (const match of value.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) found.push(match[0]);
    for (const match of value.matchAll(/https?:\/\/[^\s)]+/gi)) found.push(match[0]);
    for (const match of value.matchAll(/@([A-Za-z0-9_]{3,})/g)) found.push(match[1]);
  }
  return found.filter((term, index, all) => term.length > 2 && all.indexOf(term) === index);
}

function allowedUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^\[?::1\]?$|^\[?fe[89ab]/i.test(host)) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const parts = host.split(".").map(Number);
      if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return false;
      if (parts[0] === 169 && parts[1] === 254) return false;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
      if (parts[0] === 192 && parts[1] === 168) return false;
      if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function webSearch(
  state: StoreState,
  query: string,
  stepId: () => number,
): Promise<{ steps: WebStep[]; sources: string[]; notes: string[] }> {
  const target = query.slice(0, 500);
  const lower = target.toLowerCase();
  const leaked = privateTerms(state).find((term) => lower.includes(term.toLowerCase()));
  if (leaked) {
    return {
      steps: [
        {
          id: stepId(),
          kind: "search",
          target,
          status: "blocked",
          detail: `The query contains a private term from the director's profile: ${leaked}`,
          detail_code: "private_terms",
          detail_params: { target: leaked },
        },
      ],
      sources: [],
      notes: [`Web search refused: the query contains a private term from the director's profile (${leaked}).`],
    };
  }

  const key = process.env.TAVILY_API_KEY;
  if (!key) {
    return {
      steps: [
        {
          id: stepId(),
          kind: "search",
          target,
          status: "failed",
          detail: "TAVILY_API_KEY is not configured; no web sources were checked.",
          detail_code: "search_unavailable",
        },
      ],
      sources: [],
      notes: ["Web sources were not checked: web search is not configured."],
    };
  }

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        query: target,
        search_depth: "basic",
        max_results: Math.max(1, Math.min(8, Number(process.env.WEB_SEARCH_RESULTS ?? 6))),
        include_answer: false,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(Number(process.env.WEB_TOOL_TIMEOUT_SECONDS ?? 20) * 1000),
    });
    if (!res.ok) throw new Error(`Search API returned ${res.status}`);
    const payload = (await res.json()) as { results?: { url?: string; title?: string; content?: string }[] };
    const results = (payload.results ?? []).filter((item) => typeof item.url === "string" && allowedUrl(item.url));
    const sources = results.map((item) => item.url as string);
    const excerpt = results
      .slice(0, 4)
      .map((item, index) => `[${index + 1}] ${item.title ?? item.url}\n${(item.content ?? "").slice(0, 1200)}\nURL: ${item.url}`)
      .join("\n\n");
    return {
      steps: [
        {
          id: stepId(),
          kind: "search",
          target,
          status: "done",
          detail: `${results.length} sources found`,
          source: results.length,
        },
      ],
      sources,
      notes: excerpt
        ? [excerpt]
        : ["Web search completed but returned no usable public sources; no sources were added."],
    };
  } catch (error) {
    return {
      steps: [
        {
          id: stepId(),
          kind: "search",
          target,
          status: "failed",
          detail: error instanceof Error ? error.message : "Web search failed.",
          detail_code: "search_failed",
        },
      ],
      sources: [],
      notes: ["Web search failed; no sources were added."],
    };
  }
}

export function providerName(): string {
  return "external";
}

export function defaultModel(): string {
  return models()[0] ?? "none";
}
