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

1. Start the local API and open the dashboard. A sample workspace loads automatically.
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
- **Persistence:** server-side local JSON storage in `.data/state.json`, written through an atomic temporary-file rename.

## Architecture

    Browser: React 19 + TypeScript + Three.js
                  │ REST /api
                  ▼
    Node.js HTTP API ─── Import validation and normalization
                  │
                  ▼
    Local JSON store: .data/state.json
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
| `GET` | `/api/state` | Load workspace state |
| `PUT` | `/api/state` | Validate and save workspace state |
| `POST` | `/api/import` | Import normalized usage rows |
| `POST` | `/api/reset` | Restore the original demo workspace |

The Vite dev server proxies `/api` to the local Node API on port `5179`. A production build is served by the same Node process.

## Run locally

Requirements: Node.js 22.12+ and npm.

    npm install
    npm run dev

Open the local URL printed by Vite, usually `http://127.0.0.1:5173`.

For a production-style local run:

    npm run build
    npm start

The Node API and built app are served from `http://127.0.0.1:5179`.

### Environment

Copy `.env.example` to `.env` only if you want to override defaults. Node does not load `.env` automatically, so set environment variables in your shell or deployment platform.

- `PORT`: API port; default `5179`
- `HOST`: bind address; default `127.0.0.1`
- `MARGINLENS_DATA_DIR`: data directory; default `.data` in the project root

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

This repository is an executable demo, **not a hosted multi-tenant production service**.

- The API binds to `127.0.0.1` by default and has no authentication or tenant isolation.
- Do not put production customer data in the sample workspace.
- Do not bind this API to a public interface or deploy it publicly until authentication, authorization, tenant isolation, rate limiting, encrypted database storage, and a managed database have been added.
- The included `.data/` directory and environment files are ignored by Git.
- No prompt, completion, token count, or customer record is sent to an external model provider.
- Imported rows without `cost_usd` use the illustrative local rate catalog in `server/import.mjs`; update those rates against your provider contract before using the results for business decisions.

## Round 2 build roadmap

1. **Operational core:** keep the import, persistence, margin calculations, alert threshold, and human-reviewed recommendation workflow deployable and reproducible.
2. **Data quality and observability:** connect a real OpenTelemetry collector and Stripe Billing in read-only mode; show missing joins, unmapped model prices, and stale customer revenue.
3. **Production hardening:** add authentication, tenant isolation, PostgreSQL, background ingestion, audit retention, and per-tenant quotas.
4. **Commercial proof:** demonstrate an account whose usage causes a margin warning, inspect evidence, approve a simulation, and explain a paid tier.

## Technology notes

- [React release notes](https://react.dev/blog)
- [Vite release notes](https://vite.dev/blog)
- [Three.js WebGL renderer](https://threejs.org/docs/pages/WebGLRenderer)
- [OpenTelemetry GenAI conventions](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/)

## License

MarginLens is available under the MIT License. See [LICENSE](LICENSE).

## Credits

Built for the Galuxium Nexus V3 venture SaaS challenge. All seed account names, revenue, usage, and recommendations are fictional demo data.
