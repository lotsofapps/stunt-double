# Stunt Double

Buyer page and Hummingbird stand-in service for the Stunt Double product.
PR 1 is the service shell: configuration, the Hummingbird availability route,
and a static React buyer page shell. Locked behavior is in `docs/spec.md` and
`docs/design/buyer-experience.md`.

## Toolchain

Bun 1.5.0 (see `.bun-version`), TypeScript, Fastify 5, React 19, and Vite.
The service compiles to `apps/service/dist/` and the buyer page builds to
`apps/buyer/dist/`. The service serves both.

## Commands

```
bun install --frozen-lockfile
bun run build          # build buyer page, then service
bun run typecheck      # both workspaces and tests
bun test               # unit and integration tests
bun run dev            # build once, then service watch + Vite dev server
bun run start          # run the built service
```

`bun test` integration tests run the built service artifact. When dependencies
or build output are missing or stale, the integration test helper installs
with `--frozen-lockfile` and builds first.

Spec-gate checks:

```
python3 scripts/verify-docs.py claim SD-HB-10 integration
python3 scripts/verify-docs.py claim SD-NG-04 integration
python3 scripts/verify-docs.py contract SD-NG-04
```

These run the doc checks, then the matching integration test against the built
service. They require the pinned Bun version from `.bun-version` on `PATH` (or
set `BUN` to its path).

## Configuration

All values come from the environment. The service fails fast at startup with a
clear message when a required value is missing or invalid.

Required:

- `HUMMINGBIRD_USAGE_API_BASE_URL`: base URL for the Hummingbird Usage API (http or https).
- `HUMMINGBIRD_API_TOKEN`: server key for the Hummingbird Usage API.
- `STUNT_DOUBLE_OPERATION`: the single `operation` this deployment offers.
- `HUMMINGBIRD_OFFER_PAGE_URL`: buyer offer page URL.
- `HUMMINGBIRD_SERVICE_SECRET`: shared secret Hummingbird sends as `Authorization: Bearer`
  when it calls `/v1/availability`.

Optional:

- `HOST`: bind host, default `0.0.0.0`.
- `PORT`: bind port, default `3000`.

One deployment changes targets through these values only; there are no
sandbox/live copies and no keys or URLs in source.

## Routes

- `GET /healthz`: returns `200 {"status":"ok"}`.
- `POST /v1/availability`: Hummingbird availability contract.
  - Requires `Authorization: Bearer <HUMMINGBIRD_SERVICE_SECRET>`; otherwise
    `401 {"error":"unauthorized"}`.
  - JSON body: `{"product_ref":"...","mode":"sandbox|live","params":{...}}`.
    `product_ref` is required (non-empty, at most 255 characters) and is
    accepted as sent, including the caller's `"probe"` value. `mode` and
    `params` may also arrive as `X-Hummingbird-Mode` and `X-Hummingbird-Params`
    headers; if both header and body supply them they must match.
  - Returns `200 {"available":true}` or
    `200 {"available":false,"reason":"..."}` (reason at most 200 characters).
  - Unavailable when `params.operation` is present and differs from
    `STUNT_DOUBLE_OPERATION`, when `params.layout` is not one of the two locked
    layouts, or when `params.style` is not one of the three locked styles.
    Unknown params are ignored.
- `GET /`: the static buyer page shell (design tokens from
  `docs/design/buyer-experience.md`). No screens or flow yet.

## Staging deployment

`Dockerfile` builds the service and buyer page with Bun 1.5 and runs the built
service with `bun run start`, listening on `HOST`/`PORT` and serving `/healthz`.
`deploy/targets/stg/render.yaml` is the Render staging Blueprint: one free
Docker web service `stunt-double-sg` in Singapore with `/healthz` as its health
check. The five required config values are `sync: false` and are entered in
Render, never committed.

Local image build and run:

```
docker build -t stunt-double:local .
docker run --rm -p 3000:3000 \
  -e HUMMINGBIRD_USAGE_API_BASE_URL=https://usage.example.test \
  -e HUMMINGBIRD_API_TOKEN=placeholder \
  -e STUNT_DOUBLE_OPERATION=placeholder \
  -e HUMMINGBIRD_OFFER_PAGE_URL=https://buyer.example.test/buy/placeholder \
  -e HUMMINGBIRD_SERVICE_SECRET=placeholder \
  stunt-double:local
```

## Not in PR 1

Upload, `hb_use` intake, the Usage API client (hold/settle/release), jobs,
generation, downloads, storage/deletion, font files, and deployment.
