# Vercel deployment

The Vercel deployment runs the whole app from `frontend/` as a Next.js application. It does not need the Python
backend, Docker, PostgreSQL, Ollama, SearXNG or a local GPU.

Set the Vercel project root directory to `frontend`. Build command: `npm run build`. Output directory: `.next`.

## Runtime model

- The page and API are same-origin. `NEXT_PUBLIC_API_URL` stays empty.
- API Route Handlers live under `frontend/src/app/api`.
- State is one JSON document in Redis REST with a TTL. If `STATE_STORE_URL` and `STATE_STORE_TOKEN` are unset, the app
  uses an in-memory store for local development only. The in-memory store is not shared between serverless instances.
- Vercel Cron calls `/api/cron/tick` once a minute with `Authorization: Bearer $CRON_SECRET`. Each tick processes
  `STAGES_PER_TICK` stages, so a stage stays inside the function time limit.
- The browser does not use SSE. `EventSync` polls `/api/v1/state`, `/api/v1/tasks` and `/api/v1/deliveries` every
  five seconds and refreshes the stores.
- Work is temporary. A delivery exists until its TTL expires or is downloaded; after that the result is not retained.
  There is no permanent task history.

## Required environment variables

Set these in the Vercel project (or in `frontend/.env.local` for local development):

| Variable | Purpose |
| --- | --- |
| `APP_USER`, `APP_PASSCODE` | Basic auth for the whole site. Set both before making the deployment public. |
| `CRON_SECRET` | Secret used by Vercel Cron for `/api/cron/tick`. |
| `AI_API_KEY` | Key for the OpenAI-compatible model provider. Without it every stage fails with a clear message. |
| `AI_BASE_URL` | OpenAI-compatible base URL. Defaults to `https://api.openai.com/v1`. |
| `AI_MODELS` | Comma-separated model fallback list. Defaults to `gpt-4o-mini,gpt-4o`. |
| `STATE_STORE_URL`, `STATE_STORE_TOKEN` | Redis REST endpoint and token. Without them state is only in memory. |
| `TAVILY_API_KEY` | Web search key. Without it research stages report that sources were not checked. |

Optional tuning: `STATE_STORE_KEY`, `STATE_TTL_SECONDS`, `DELIVERY_TTL_SECONDS`, `DELIVERY_MAX_UPLOAD_BYTES`,
`AI_TEMPERATURE`, `AI_MAX_TOKENS`, `AI_TIMEOUT_SECONDS`, `AI_MODEL_COOLDOWN_SECONDS`, `AI_MAX_PROMPT_CHARS`,
`WEB_SEARCH_RESULTS`, `WEB_TOOL_TIMEOUT_SECONDS`, `STAGES_PER_TICK`, `EXECUTOR_ARRIVE_SECONDS`,
`EXECUTOR_DEPART_SECONDS`, `EXECUTOR_TURN_BACK_SECONDS`, `EXECUTOR_RETURN_EXTRA_SECONDS`,
`EXECUTOR_RELEASE_GAP_SECONDS`. See `frontend/.env.example`.

Redis REST must support `POST /get/:key` returning `{ "result": string | null }` and
`POST /set/:key/:base64url?EX=<seconds>`. The state document is base64url-encoded, so no special JSON value handling
is required. URL-encode the key.

## Deliveries

The CEO receives the director's request, delegates it to the Academic Manager, specialists prepare their parts, the
manager merges them and the CEO checks the final document. Approving the CEO task makes the delivery `ready`.

`result.docx`, `result.pdf`, `result.txt` and `result.md` are generated on download from the text stored in Redis.
The download token is random and expires with the delivery. A successful download marks the delivery `delivered`;
later downloads remain possible until expiry.

## Auth and cron

`middleware.ts` requires HTTP Basic auth when `APP_PASSCODE` is set. Requests without credentials get `401` with
`WWW-Authenticate`. The browser stores credentials for the session; no user accounts are created.

Vercel Cron sends the configured secret as a bearer token. To call the endpoint by hand:

```powershell
curl -H "Authorization: Bearer $env:CRON_SECRET" https://<deployment>/api/cron/tick
```

## Vercel limits and consequences

- Hobby functions have a 300 second maximum duration and about 2 GB memory. Keep `STAGES_PER_TICK` at 1 or 2 and
  `AI_MAX_TOKENS`/`AI_MAX_PROMPT_CHARS` within the provider's limits.
- Request bodies above roughly 4.5 MB are rejected by the platform before a Route Handler runs. Upload limits are
  also enforced in code; larger files need direct-to-object-storage uploads, which are not implemented.
- Serverless functions are stateless and can run in several instances. The in-memory store is single-instance only;
  use Redis REST for any real deployment.
- SSE streams cannot stay open across serverless invocations; polling is used instead.
- No background process survives between requests. Work advances only when Vercel Cron calls `/api/cron/tick`.
- This is a single-user office. Redis state carries one shared workspace, not per-user accounts or histories.

## Local checks

```powershell
cd frontend
npm ci
npm run lint
npm run check:layout
npm run check:i18n
npm run check:ui
npm run build
```

For local runtime testing, create `frontend/.env.local` from `.env.example`, then run `npm run dev` and call
`/api/cron/tick` with the configured bearer secret to advance stages.
