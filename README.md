# Stunt Double

Buyer page and Hummingbird stand-in service for the Stunt Double product.
PR 2 adds the use link, the upload page, and input checks: server-side
`hb_use` intake and the missing-link screen, photo slots and pickers, local
server-side validation, the pending-submission token, and the checking
screen. PR 1 was the service shell. Locked behavior is in `docs/spec.md` and
`docs/design/buyer-experience.md`.

## Toolchain

Bun 1.5.0 (see `.bun-version`), TypeScript, Fastify 5, React 19, Vite,
`onnxruntime-node` and `sharp` for local face detection, and Playwright for UI
tests. The service compiles to `apps/service/dist/` and the buyer page builds
to `apps/buyer/dist/`. The service serves both.

## Commands

```
bun install --frozen-lockfile
bun run build          # build buyer page, then service
bun run typecheck      # both workspaces and tests
bun test               # unit, integration, and UI tests
bun run dev            # build once, then service watch + Vite dev server
bun run start          # run the built service
```

`bun test` integration tests run the built service artifact. When dependencies
or build output are missing or stale, the integration test helper installs
with `--frozen-lockfile` and builds first. UI tests launch a local Chrome if
one exists (override with `CHROME_PATH`), else the Playwright Chromium from
`bunx playwright install --with-deps chromium` (installed in CI).

Spec-gate checks:

```
python3 scripts/verify-docs.py claim SD-HB-01 integration
python3 scripts/verify-docs.py claim SD-HB-01 UI
python3 scripts/verify-docs.py claim SD-HB-02 integration
python3 scripts/verify-docs.py claim SD-IN-01 unit
python3 scripts/verify-docs.py claim SD-IN-01 integration
python3 scripts/verify-docs.py claim SD-IN-02 unit
python3 scripts/verify-docs.py claim SD-IN-02 integration
python3 scripts/verify-docs.py claim SD-IN-03 unit
python3 scripts/verify-docs.py claim SD-IN-03 integration
python3 scripts/verify-docs.py claim SD-IN-04 unit
python3 scripts/verify-docs.py claim SD-IN-04 integration
python3 scripts/verify-docs.py claim SD-HB-10 integration
python3 scripts/verify-docs.py claim SD-NG-04 integration
python3 scripts/verify-docs.py contract SD-NG-04
```

These run the doc checks, then the matching app tests against the built
service or the unit modules. They require the pinned Bun version from
`.bun-version` on `PATH` (or set `BUN` to its path).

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
- `GET /`: buyer page.
  - A valid `hb_use` (1–256 characters) is read once on the server, never
    logged or echoed, and never appears in later URLs. It sets an `HttpOnly`,
    `SameSite=Lax` `sd_session` cookie and serves the upload page with an
    inline `history.replaceState` that strips the query from the address.
  - A missing, empty, repeated, or over-256-character `hb_use` with no valid
    pending-submission token returns `400` with the server-rendered
    `01-missing-link` page: top pill "Link not recognised" and a same-tab
    **Back to your purchase** link to `HUMMINGBIRD_OFFER_PAGE_URL`. No
    redirect, and no `hb_use` in HTML or assets.
  - With a valid session cookie and no `hb_use`, reloads the upload page, or
    the checking page when the session already has a pending submission.
  - `?pending=<token>` for a valid pending submission returns the checking
    page; an unknown token returns `404`.
- `POST /v1/submissions`: JSON body (up to 64 MB)
  `{"layout","style","name","storyline","photos":[{"data_base64",...}]}` with
  the session cookie. No session → `401`. An existing pending submission →
  `200` with the same token. Failed input checks → `400
  {"status":"rejected","banner":{"title","body"}}`. Passed checks → `201
  {"status":"checking","pending_token","preview":{"name","storyline","style","layout"}}`.
  This route does not call the Usage API.
- `GET /v1/status?pending_token=<token>`: `200 {"state":"checking"}` while the
  pending submission is valid, else `404 {"error":"not found"}`. Job tokens
  arrive with the job store in PR 3.

Both `/` and `/v1/*` responses send `Cache-Control: no-store`,
`Referrer-Policy: no-referrer`, and `X-Content-Type-Options: nosniff`.

## Input checks and face detector

All checks run in the service before a pending submission exists; rejected
input never calls the Usage API.

- Photos: 1–3 per submission, JPEG/PNG/WebP confirmed from the file bytes, up
  to 10,485,760 bytes each, decoded with `sharp`, then exactly one face. A
  photo of exactly 10,485,760 bytes is accepted; 10,485,761 is refused.
- Catalog: the two locked layouts (`High-Fashion Gloss`, `Indie Film Zine`)
  and three locked styles (`K-Pop Star for a Day`, `90s Hong Kong Cinema`,
  `Paris Fashion Week`). Unknown or missing values are refused.
- Text: optional name up to 40 characters and storyline up to 300 characters,
  counted as Unicode code points, stored and rendered as text. The upload
  page shows no `maxlength`; the server enforces the limits.
- The buyer page prechecks size, type, and decode on pick and shows the same
  banner copy. The server repeats every check.

Face detector: Ultra-Light-Fast-Generic-Face-Detector-1MB (UltraFace)
RFB-320 ONNX, MIT license (Copyright (c) 2019 linzai), from
`github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB`
(`models/onnx/version-RFB-320.onnx`). The model is committed at
`apps/service/models/version-RFB-320.onnx` (sha256
`34cd7e60aeff28744c657de7a3dc64e872d506741de66987f3426f2b79f88017`) with its
license in `apps/service/models/LICENSE-UltraFace.txt`, so the Docker build
needs no model download. `apps/service/src/face.ts` exposes a small
`FaceDetector` interface (`detect(rgb)` → face count); the default detector
runs the ONNX model with `onnxruntime-node` at score threshold 0.6 and NMS IoU
0.3. Photos never leave the service. Test images and their sources are listed
in `tests/fixtures/README.md`.

## Upload page

The buyer page has the `01-missing-link` server page, the upload page
(`02-upload-*`, with `03-rejected` banners inside it), and the `02b-checking`
screen. Photo 1 is the cover and is replace-only; photos 2 and 3 support
replace and remove, and extra slots compact in order. Banners follow
`docs/design/buyer-experience.md` §4.1 and show one at a time; after a server
rejection the primary button reads **Check again**.

## Staging deployment

`Dockerfile` builds the service and buyer page with Bun 1.5 and runs the built
service with `bun run start`, listening on `HOST`/`PORT` and serving `/healthz`.
The runtime image copies `apps/service/models` alongside `dist`, so face
detection works with no network access.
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

## Not in PR 2

Hold, settle, and release (PR 3; the Usage API is not called at all yet),
jobs and generation (PR 4), downloads and expiry (PR 5), the job-token status
flow, storage/deletion, font files, and deployment.
