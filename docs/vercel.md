# Vercel deployment

This repository is a Vercel **Services** project. The root `vercel.json` declares two services: `frontend` (Next.js)
and `backend` (FastAPI). Set the Vercel project root directory to the repository root and select the Services framework
preset in project settings, or run `vercel project update --framework services`. Do not put a top-level `framework` key
in `vercel.json`; with `services` it is ambiguous and Vercel rejects the deployment.

Pushing to GitHub does not create a Vercel deployment by itself. A Vercel project must first be connected to this
repository and a production deployment must exist; only then can a domain be attached and DNS pointed at it. Until that
is done, use the static [GitHub Pages project page](../README.md#github-pages) as the reliable link.

## Services and routing

- `frontend` is the only public service. Every public path is routed to it by the catch-all rewrite in `vercel.json`.
- `backend` is private. It has no public rewrite and is reached only through the `BACKEND_URL` service binding on
  `frontend`. Do not set `BACKEND_URL` manually; Vercel injects it at runtime.
- The browser keeps calling same-origin `/api/v1...`, `/api/health` and `/api/cron/tick`. The academic workflow still
  lives in Next.js Route Handlers, so there is no `/api/(.*)` rewrite to the Python backend. That path would shadow the
  frontend API and cron.
- Server-side code can call the private backend through `/api/backend/...`. This bridge allowlists `/health`,
  `/llms.txt` and `/api/v1/...` only, and adds no public route to the backend.
- Vercel Hobby allows one cron run per day. `/api/cron/tick` runs at 03:00 UTC with
  `Authorization: Bearer $CRON_SECRET` and is excluded from Basic auth because it has its own bearer secret.
- While the page is open, `EventSync` calls `POST /api/tick` every 15 seconds when tasks or deliveries are active. That
  route is protected by the same Basic auth as the rest of the site, so no secret is sent to the browser.
- Each tick processes `STAGES_PER_TICK` stages, so a stage stays inside the function time limit.

## Runtime model

- The page and API are same-origin. `NEXT_PUBLIC_API_URL` stays empty.
- API Route Handlers live under `frontend/src/app/api`.
- State is one JSON document in Redis REST with a TTL. If `STATE_STORE_URL` and `STATE_STORE_TOKEN` are unset, the app
  uses an in-memory store for local development only. The in-memory store is not shared between serverless instances.
- `/api/health` reports the Redis state store and, when bound, the private backend. With no binding it reports
  `backend: "not_bound"` and remains healthy as long as the frontend state store works.
- The browser does not use SSE. `EventSync` polls `/api/v1/state`, `/api/v1/tasks` and `/api/v1/deliveries` every
  five seconds and refreshes the stores.
- Work is temporary. A delivery exists until its TTL expires or is downloaded; after that the result is not retained.
  There is no permanent task history.

## Environment variables

Set these as **Project Settings → Environment Variables** (or in `frontend/.env.local` for local work). Routing them to
the right service matters.

### Frontend service

| Variable | Purpose |
| --- | --- |
| `APP_USER`, `APP_PASSCODE` | Basic auth for the whole site except `/api/cron/tick`. The browser tick route uses Basic auth. Set both before making the deployment public. |
| `CRON_SECRET` | Secret used by Vercel Cron for `/api/cron/tick`. |
| `AI_API_KEY` | Key for the OpenAI-compatible model provider. Without it every stage fails with a clear message. |
| `AI_BASE_URL` | OpenAI-compatible base URL. Defaults to `https://api.openai.com/v1`. |
| `AI_MODELS` | Comma-separated model fallback list. Defaults to `gpt-4o-mini,gpt-4o`. |
| `STATE_STORE_URL`, `STATE_STORE_TOKEN` | Redis REST endpoint and token. Without them state is only in memory. |
| `TAVILY_API_KEY` | Web search key. Without it research stages report that sources were not checked. |
| `BACKEND_URL` | Injected by the Services binding. Do not set it manually. |

Optional tuning: `STATE_STORE_KEY`, `STATE_TTL_SECONDS`, `DELIVERY_TTL_SECONDS`, `DELIVERY_MAX_UPLOAD_BYTES`,
`AI_TEMPERATURE`, `AI_MAX_TOKENS`, `AI_TIMEOUT_SECONDS`, `AI_MODEL_COOLDOWN_SECONDS`, `AI_MAX_PROMPT_CHARS`,
`WEB_SEARCH_RESULTS`, `WEB_TOOL_TIMEOUT_SECONDS`, `STAGES_PER_TICK`, `EXECUTOR_ARRIVE_SECONDS`,
`EXECUTOR_DEPART_SECONDS`, `EXECUTOR_TURN_BACK_SECONDS`, `EXECUTOR_RETURN_EXTRA_SECONDS`,
`EXECUTOR_RELEASE_GAP_SECONDS`. See `frontend/.env.example`.

Redis REST must support `POST /get/:key` returning `{ "result": string | null }` and
`POST /set/:key/:base64url?EX=<seconds>`. The state document is base64url-encoded, so no special JSON value handling
is required. URL-encode the key.

### Backend service

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Async PostgreSQL connection for the FastAPI service. |
| `ALLOWED_HOSTS` | Host headers accepted by the private service. Use the internal host supplied by Vercel Services. |
| `CORS_ORIGINS` | Origins allowed to send state-changing requests. Internal calls use no `Origin`. |

The Python service is not the source of truth for the Vercel workflow. It is kept available for the local stack, the
API bridge and future migration of endpoints. Connect a database for each environment and run `alembic upgrade head`
from the backend service before using database-backed endpoints.

## Deliveries

The CEO receives the director's request, delegates it to the Academic Manager, specialists prepare their parts, the
manager merges them and the CEO checks the final document. Approving the CEO task makes the delivery `ready`.

`result.docx`, `result.pdf`, `result.txt` and `result.md` are generated on download from the text stored in Redis.
The download token is random and expires with the delivery. A successful download marks the delivery `delivered`;
later downloads remain possible until expiry.

## Auth and cron

`middleware.ts` requires HTTP Basic auth when `APP_PASSCODE` is set. Requests without credentials get `401` with
`WWW-Authenticate`. The browser stores credentials for the session; no user accounts are created. The middleware uses
the Node.js runtime because Vercel Services rejects Edge Function output. The cron route is the deliberate exception:
it is protected by `CRON_SECRET` instead. `POST /api/tick` is not an exception; the browser uses its stored Basic
credentials.

Vercel Cron sends the configured secret as a bearer token. To call the endpoint by hand:

```powershell
curl -H "Authorization: Bearer $env:CRON_SECRET" https://<deployment>/api/cron/tick
```

## Local checks

Install the Vercel CLI and run services together from the repository root:

```powershell
npx vercel dev -L
```

For frontend-only work, use `frontend/.env.local` and:

```powershell
cd frontend
npm ci
npm run lint
npm run check:layout
npm run check:i18n
npm run check:ui
npm run build
npm run dev
```

Call `/api/cron/tick` with the configured bearer secret, or `POST /api/tick` with Basic auth, to advance stages.

## Vercel limits and consequences

- Hobby functions have a 300 second maximum duration and about 2 GB memory. Keep `STAGES_PER_TICK` at 1 or 2 and
  `AI_MAX_TOKENS`/`AI_MAX_PROMPT_CHARS` within the provider's limits.
- Request bodies above roughly 4.5 MB are rejected by the platform before a Route Handler runs. Upload limits are
  also enforced in code; larger files need direct-to-object-storage uploads, which are not implemented.
- Serverless functions are stateless and can run in several instances. The in-memory store is single-instance only;
  use Redis REST for any real deployment.
- SSE streams cannot stay open across serverless invocations; polling is used instead.
- No background process survives between requests. Work advances while the page is open through `/api/tick`, with a
  daily Vercel Cron fallback at `/api/cron/tick`.
- This is a single-user office. Redis state carries one shared workspace, not per-user accounts or histories.
