# MarginLens

**AI unit economics for software companies.** MarginLens joins model usage to customer revenue so a team can see gross margin by account, model, and product feature.

> A production-minded, local-first MVP for the Galuxium Nexus V3 venture blueprint. The workspace is seeded with sample data and works without model-provider credentials.

## The problem

AI SaaS teams can see token counts and provider bills, but those numbers are often disconnected from the subscription each customer pays. A high-usage account or feature can quietly erase the gross margin of a plan.

MarginLens puts the useful unit in the center: **customer revenue minus the inference cost to serve that customer**. It turns normalized usage events into a portfolio view, highlights accounts below a configurable margin floor, and creates explainable recommendations for a person to review.

### Target customer and payer

- **Who uses it:** founders, CTOs, FinOps leads, and product engineers at AI SaaS companies.
- **Who pays:** the company, with a proposed subscription tier based on monthly usage-event volume.
- **Initial buyer:** a growing AI product that bills customers through recurring plans and needs to know the cost of serving each account.

The initial pricing hypothesis is **$99–$999 per month** depending on event volume and the number of tracked projects. Pricing should be validated with design partners before launch.

## Product workflow

1. Start the local API, use the one-time setup token to create the administrator password, then sign in. The fictional sample workspace loads after authentication.
2. Review 30-day revenue, inference spend, gross margin, and revenue below the workspace floor.
3. Explore customers, model usage, features, token volume, and event cost. Change the trend window between 7, 30, and 90 days.
4. Import a CSV or JSON usage export. Each event is validated, normalized, persisted, and included in the customer margin calculation.
5. Open a recommendation to inspect its evidence and forecast. Approve it into a rollout queue or dismiss it. Approval is a recorded simulation; no customer billing or production model setting is changed.
6. Change the margin floor or workspace name in Settings. Changes persist across restarts.

Use **Ctrl+K** or **⌘K** to open quick search, navigate pages, find a customer, or begin an import.

## Screens and capabilities

- **Overview:** portfolio metrics, interactive spend-versus-revenue chart, 3D margin constellation, customer table, and next actions.
- **Usage explorer:** filter and inspect normalized events by customer, model, feature, date, token count, and cost.
- **Customers:** search accounts, inspect margin health, open account-level cost drivers, and export customer economics as CSV.
- **Intelligence:** inspect recommendations, evidence, confidence, and estimated monthly savings; approve, dismiss, or restore them.
- **Data sources:** local API health, import endpoint, and integration roadmap.
- **Settings:** workspace name, at-risk margin floor, demo model pricing, and demo data restore.
- **Import:** CSV or JSON, up to 5 MB and 5,000 rows per request. A sample file is available in `public/demo-usage.csv`.
- **Persistence:** server-side AES-256-GCM encrypted state in `.data/state.json`, written through an atomic temporary-file rename.

## Architecture

    Browser: React 19 + TypeScript + Three.js
                  │ same-origin REST + HttpOnly session + CSRF
                  ▼
    Node.js API ── rate limits · origin checks · input validation
                  │ authenticated access only
                  ▼
    AES-256-GCM encrypted workspace + scrypt admin hash
                  │
                  └── Usage + revenue → margin analytics → review queue

The frontend uses React 19.3, TypeScript, Vite 8.4, Three.js 0.187, and Lucide icons. The 3D constellation is rendered with Three.js WebGL; the rest of the interface uses custom CSS, SVG charts, and responsive layouts.

### Usage-to-margin pipeline

1. **Ingest:** a CSV or JSON row supplies a stable customer identifier, name, usage counts, and optional model, feature, revenue, cost, and timestamp.
2. **Validate:** the API rejects invalid dates, negative counts/costs, oversized requests, malformed workspace data, and rows without customer identity.
3. **Normalize:** events are assigned a unique ID and model/feature labels. Repeated `event_id` values are ignored.
4. **Price:** an explicit `cost_usd` is retained as submitted. When cost is omitted, the local illustrative model catalog estimates it from input/output token counts. Unknown models without an explicit cost are recorded at zero and should be given a `cost_usd` value for accurate reporting.
5. **Aggregate:** the dashboard sums the last 30 days of cost per customer, joins the result to that customer's monthly recurring revenue, and calculates gross margin as `(MRR - inference cost) / MRR`.
6. **Recommend:** rules highlight margins under the workspace floor and produce evidence-backed review items. Recommendation approval changes queue state only.

**This MVP does not call an LLM.** Its analytics and recommendation flow is deterministic, locally reproducible, and does not require API keys. The architecture leaves a clean integration point for a future language-model explainer, while keeping cost arithmetic and approval decisions deterministic.

### Core data model

- `Customer`: `id`, `name`, `segment`, `plan`, `mrrUsd`, `color`
- `UsageEvent`: `id`, `customerId`, `model`, `feature`, `requests`, `inputTokens`, `outputTokens`, `costUsd`, `recordedAt`
- `Recommendation`: `id`, `customerId`, `title`, `category`, `description`, `monthlySavingsUsd`, `confidence`, `status`, `evidence`, `createdAt`
- `Settings`: `workspaceName`, `marginFloor`, `currency`, `updatedAt`

### API routes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API health status |
| `GET` | `/api/auth/session` | Check first-run setup or the current session |
| `POST` | `/api/auth/setup` | Create the one-time administrator account |
| `POST` | `/api/auth/login` | Start an administrator session |
| `POST` | `/api/auth/logout` | End the current administrator session |
| `GET` | `/api/state` | Load workspace state (authenticated) |
| `PUT` | `/api/state` | Validate and save workspace state (authenticated + CSRF) |
| `POST` | `/api/import` | Import normalized usage rows (authenticated + CSRF) |
| `POST` | `/api/reset` | Restore the demo workspace (authenticated + CSRF) |

The Vite dev server proxies `/api` to the local Node API on port `5179`. A production build is served by the same Node process. Workspace data routes require the administrator session; only health and the authentication bootstrap/session routes are public.

## Run locally

Requirements: Node.js 22.12+ and npm.

    npm install
    npm run dev

Open the local URL printed by Vite, usually `http://127.0.0.1:5173`.

On first run, the API prints a one-time setup token in the local server console. Enter it in the setup screen and choose a password between 14 and 128 characters. MarginLens stores a salted scrypt hash, not the password. There is no public sign-up or default password.

For a production-style local run:

    npm run build
    npm start

The Node API and built app are served from `http://127.0.0.1:5179`.

### Environment

Copy `.env.example` to `.env` only if you want to override defaults. Node does not load `.env` automatically, so set environment variables in your shell or deployment platform.

- `PORT`: API port; default `5179`
- `HOST`: bind address; default `127.0.0.1`
- `MARGINLENS_DATA_DIR`: data directory; default `.data` in the project root
- `NODE_ENV`: set to `production` to enable production checks
- `MARGINLENS_PUBLIC_URL`: required in production; exact HTTPS origin for the custom domain, such as `https://app.example.com`
- `MARGINLENS_ENCRYPTION_KEY`: required in production; base64url-encoded 32-byte key stored outside the repository and data directory
- `MARGINLENS_SETUP_TOKEN`: required for first-run account setup in production; use at least 32 random characters and store it in a secrets manager
- `MARGINLENS_TRUST_PROXY`: unset by default; set to `1` only when a trusted reverse proxy strips inbound `X-Forwarded-For` and writes its own value

Generate an encryption key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Generate a separate random setup token. Do not commit either value or reuse the local development key in production.

Production requires `NODE_ENV=production`, a verified HTTPS custom-domain origin, the encryption key, and a setup token if no administrator exists yet. Put the Node process behind a TLS reverse proxy. DNS and TLS must be configured at the domain and hosting provider; this repository does not create or attach a live domain by itself.

## Import format

CSV headers are case-insensitive. Required columns are `customer_id` and `customer_name`. Token and request counts default to zero/one if omitted.

    event_id,customer_id,customer_name,segment,plan,model,feature,request_count,input_tokens,output_tokens,revenue_usd,cost_usd,recorded_at
    trace-01,acme,Acme AI,Commerce,Growth,gpt-4o,Product search,1200,800000,120000,12500,4.20,2026-11-27T14:00:00.000Z

The JSON API accepts either a bare array of rows or an object with a `rows` array. Example:

    {
      "rows": [
        {
          "event_id": "trace-01",
          "customer_id": "acme",
          "customer_name": "Acme AI",
          "model": "gpt-4o",
          "feature": "Product search",
          "request_count": 1200,
          "input_tokens": 800000,
          "output_tokens": 120000,
          "revenue_usd": 12500,
          "cost_usd": 4.2,
          "recorded_at": "2026-11-27T14:00:00.000Z"
        }
      ]
    }

`revenue_usd` is interpreted as the customer's monthly recurring revenue, not revenue generated by one model call. If multiple rows include revenue for the same customer, the most recently processed value is used. Prefer sending it consistently on every row for that customer or omit it after the account's revenue is established.

## Security and data boundaries

This repository includes security controls for a single-administrator self-hosted deployment. It is **not** a multi-tenant service and has not been deployed or penetration-tested.

- Workspace state is authenticated-encrypted with AES-256-GCM. Development creates a key under ignored `.data/`; production requires `MARGINLENS_ENCRYPTION_KEY` from a secrets manager. Losing the key prevents data recovery.
- Admin passwords are stored as unique-salt scrypt hashes. Sessions use HttpOnly, SameSite=Strict cookies; production cookies are Secure. Mutations require same-origin validation and a CSRF token.
- API requests have per-route IP rate limits, a 5 MB body limit, strict JSON input handling, field and collection validation, and no cross-origin CORS allowance. Security headers include CSP, HSTS for configured HTTPS production, frame protection, and MIME sniffing protection.
- Static serving is rooted at `dist/`; source files, `.data/`, environment files, and the project root are not served. `.env`, `.data/`, `node_modules/`, and build output are ignored by Git.
- The in-memory session and rate-limit stores and local JSON persistence are intended for one Node process. They do not provide cross-instance coordination, tenant isolation, MFA, or managed backups. Use a managed database and shared rate limiter before scaling or offering multi-tenant access.
- No prompt, completion, token count, or customer record is sent to an external model provider or analytics service. React renders imported labels as text; CSV export prefixes formula-leading text cells.
- The current recommendation engine is deterministic. Approval is explicitly a local simulation and does not change billing or model routing.
- Imported rows without `cost_usd` use illustrative model rates in `server/import.mjs`; verify current provider rates before using the results for business decisions.
- See [SECURITY.md](SECURITY.md) for deployment and reporting guidance. The in-app Help & policy section contains Privacy & Security and Terms & Conditions pages.

## Round 2 build roadmap

1. **Operational core:** keep the import, persistence, margin calculations, alert threshold, and human-reviewed recommendation workflow deployable and reproducible.
2. **Data quality and observability:** connect a real OpenTelemetry collector and Stripe Billing in read-only mode; show missing joins, unmapped model prices, and stale customer revenue.
3. **Production scale:** replace local JSON persistence with PostgreSQL, add tenant-aware authorization, shared rate limits, backup and restore, and operational audit retention.
4. **Commercial proof:** demonstrate an account whose usage causes a margin warning, inspect evidence, approve a simulation, and explain a paid tier.

## Technology notes

- [React release notes](https://react.dev/blog)
- [Vite release notes](https://vite.dev/blog)
- [Three.js WebGL renderer](https://threejs.org/docs/pages/WebGLRenderer)
- [OpenTelemetry GenAI conventions](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/)

## License

MarginLens is available under the MIT License. See [LICENSE](LICENSE).

## Interface details

- Dark and light themes are available from the header and persist in the current browser.
- Sidebar destinations switch on hover and click. Settings sections and Intelligence filters are interactive controls.
- The 3D margin constellation stays still until a user drags it or uses the arrow keys.
- Planned connectors are labeled as not connected and have no action buttons.
- There is no “Made with AI” badge, testimonial, customer review, or third-party AI claim. Sample accounts and recommendation values are fictional demo data.

## Credits

Built for the Galuxium Nexus V3 venture SaaS challenge. All seed account names, revenue, usage, and recommendations are fictional demo data.
