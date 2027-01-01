# Stunt Double

Buyer page and Hummingbird stand-in service for the Stunt Double product.
PR 3 adds the Usage API hold client, the job state machine and in-memory
store, the `01b-use-unavailable`, `04-queued`, `05-generating`, and
`06-repeat-same-job` screens, and the Hummingbird Usage API stand-in with its
differential check. PR 2 added the use link, upload page, input checks, and
`02b-checking`. PR 1 was the service shell. Locked behavior is in
`docs/spec.md` and `docs/design/buyer-experience.md`.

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
python3 scripts/verify-docs.py claim SD-HB-03 integration
python3 scripts/verify-docs.py claim SD-HB-04 integration
python3 scripts/verify-docs.py claim SD-HB-04 UI
python3 scripts/verify-docs.py claim SD-HB-07 unit
python3 scripts/verify-docs.py claim SD-HB-07 integration
python3 scripts/verify-docs.py claim SD-HB-08 integration
python3 scripts/verify-docs.py claim SD-HB-08 E2E
python3 scripts/verify-docs.py claim SD-HB-12 integration
python3 scripts/verify-docs.py claim SD-NG-04 integration
python3 scripts/verify-docs.py contract SD-NG-04
```

The SD-HB-12 claim needs staging values in the environment (see **SD-HB-12
differential check** below); without them it fails and names the missing
variables. It is never skipped or pointed at the stand-in.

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
- `HUMMINGBIRD_SERVICE_SECRET`: shared secret Hummingbird sends as `Authorization: Bearer`
  when it calls `/v1/availability`.

Optional:

- `HOST`: bind host, default `0.0.0.0`.
- `PORT`: bind port, default `3000`.
- `STUNT_DOUBLE_HOLD_TIMEOUT_MS`: per-attempt `hold` timeout in milliseconds,
  default `5000`.
- `STUNT_DOUBLE_HOLD_RETRY_MS`: first `hold` retry delay in milliseconds,
  default `250`; it doubles each attempt up to the max.
- `STUNT_DOUBLE_HOLD_RETRY_MAX_MS`: maximum `hold` retry delay in
  milliseconds, default `2000`. Each retry adds up to 25% jitter, capped at
  250 ms.

One deployment changes targets through these values only; there are no
sandbox/live copies and no keys or configurable URLs in source. The **Back to
your purchase** destination is one fixed code constant,
`https://buyer.onhummingbird.com/purchases`, for every seller.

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
    **Back to your purchase** link to `https://buyer.onhummingbird.com/purchases`.
    No redirect, and no `hb_use` in HTML or assets.
  - With a valid session cookie and no `hb_use`, reloads the upload page,
    the checking page for a pending submission, the
    `01b-use-unavailable` page after a refused hold, or the current job screen
    (`04-queued`, `05-generating`, or `06-repeat-same-job`).
  - Reopening the use link while an active job (`queued`, `generating`, or
    `ready`) exists shows `06-repeat-same-job` for that same job and makes no
    new hold. Reopening while a hold outcome is unknown shows `02b-checking`
    for the same pending submission and makes no new hold.
  - `?pending=<token>` for a valid pending submission returns the checking
    page; an unknown token returns `404`.
  - `?job_token=<token>` for a valid job returns its progress screen; an
    unknown job token returns `404`.
- `POST /v1/submissions`: JSON body (up to 64 MB)
  `{"layout","style","name","storyline","photos":[{"data_base64",...}]}` with
  the session cookie. No session → `401`. An active job → `200
  {"status":"repeat","job_token","preview"}` for that same job, with no hold.
  An existing pending submission → `200 {"status":"checking","pending_token","preview"}`,
  or `200 {"status":"use_unavailable","offer_url":"https://buyer.onhummingbird.com/purchases"}`
  after a refused hold, with no new hold. Failed input checks → `400
  {"status":"rejected","banner":{"title","body"}}`. Passed checks → `201
  {"status":"checking","pending_token","preview":{"name","storyline","style","layout"}}`.
  Passing the checks starts one `hold` in the background; it does not wait for
  the hold before answering the request.
- `GET /v1/status?pending_token=<token>`: `200 {"state":"checking"}` while the
  pending submission is checking, else `404 {"error":"not found"}`.
  `GET /v1/status?job_token=<token>` returns `200 {"state":"queued"|"generating"|"ready"|"failed"|"expired"|"deleted"}`
  for a valid job token, else `404`.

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

## Upload page and progress screens

The buyer page has the `01-missing-link` server page, the upload page
(`02-upload-*`, with `03-rejected` banners inside it), `02b-checking`, and the
`01b-use-unavailable`, `04-queued`, `05-generating`, and
`06-repeat-same-job` screens. Photo 1 is the cover and is replace-only; photos
2 and 3 support replace and remove, and extra slots compact in order. Banners
follow `docs/design/buyer-experience.md` §4.1 and show one at a time; after a
server rejection the primary button reads **Check again**. While checking,
the page polls `/v1/status` under the pending token every 500 ms; when the
hold is refused or allowed it reloads onto `01b-use-unavailable` or the job
screen. While the hold outcome is unknown, `02b-checking` stays up.

## Hold, jobs, and repeats

- **Usage client** (`apps/service/src/usage.ts`): calls `POST
  /v1/usage/hold` with `Authorization: Bearer <HUMMINGBIRD_API_TOKEN>` and
  `{access_secret, operation, units: 1, ttl_seconds: 1800, idempotency_key}`.
  A `200 allowed` needs a non-empty `hold_id`; a `200 denied` and any `4xx`
  are definite refusals; a timeout, transport error, `5xx`, other status, or
  malformed `200` is unknown. Unknown attempts are retried forever on the
  server with the same key and byte-identical body, with configurable
  exponential backoff and jitter. Logs never contain the access code, tokens,
  Authorization headers, or request bodies. `settle` and `release` request
  shapes are present for PR 4/5.
- **State machine and store** (`apps/service/src/store.ts`): jobs are
  `queued`, `generating`, `ready`, `failed`, `expired`, or `deleted`, with
  only the moves in the spec table. A job records its `holdId`,
  `holdIdempotencyKey`, `queuedAt`, and `deadlineAt = queuedAt + 20 minutes`.
  `MemoryStore` is the PR 3 storage adapter and the interface is the swap
  point for persistent storage later; state is lost on restart.
- **One job per use code**: while a job is `queued`, `generating`, or `ready`,
  a repeated submit, refresh, or reopened use link returns that job and makes
  no new hold.
- **Hold outcome**: a definite refusal shows `01b-use-unavailable` with a
  same-tab **Back to your purchase** link and starts no job. A refused hold
  stays refused for that use session (up to the 24-hour session TTL), so a
  resubmit makes no new hold either. An unknown hold stays on `02b-checking`
  under the pending token until the same-key retry gets a definite answer.

## Hummingbird Usage API stand-in

`tests/support/hummingbird-standin.ts` is a local stand-in for the real
Hummingbird Usage API. It implements `POST /v1/usage/hold`, `/settle`, and
`/release`, plus `GET /v1/entitlements/:id/balance`, matching the real
contract: request validation before authentication, Bearer auth, idempotency
replay and `409 conflict` on a changed body, hold expiry, `allowed` and
`denied` answers, `403` for an invalid secret or unknown operation, `500`
misconfigured, per-hold ledger state, and `request_id` on error bodies.
Integration tests that use it are listed in `scripts/verify-docs.py`
`APP_CHECKS`; the spec allows them while SD-HB-12 passes.

## SD-HB-12 differential check

`tests/integration/hb12-differential.integration.test.ts` sends the same set
of `hold`, `settle`, and `release` requests to the real Usage API and to the
stand-in, then compares the outcomes: hold `allowed`, hold `denied`, invalid
secret `403`, settle `actual_units: 1` on an open hold, `409` on expired or
closed holds, release of an open hold returning the unit, and same-key/body
replays returning the saved answer. Dynamic fields (`hold_id`, `expires_at`,
relative `remaining`) are normalized; status codes, error codes and messages,
field shapes, `request_id` presence, and replay equality are compared.

Required staging values, read only from the environment:

- `SD_HB12_USAGE_API_BASE_URL`: real Usage API base URL.
- `SD_HB12_API_TOKEN`: real Usage API Bearer token for the creator that owns
  both test entitlements.
- `SD_HB12_OPERATION`: a configured operation key on both test entitlements.
- `SD_HB12_ALLOWED_ACCESS_SECRET`: access secret for an entitlement with the
  operation configured and at least 2 units remaining. One run settles 1 unit
  and releases or expires the rest. A rerun needs at least 2 units again.
- `SD_HB12_DENIED_ACCESS_SECRET`: access secret for a second entitlement with
  the operation configured and 0 units remaining (quota exhausted), so `hold`
  answers `200 denied` with `remaining: 0`.

The test takes about 3 seconds because it waits for two 1-second holds to
expire. It never prints credentials and never substitutes the stand-in for
the real API. When any variable is missing, the claim command fails with a
clear message naming the missing variables.

## Staging deployment

`Dockerfile` builds the service and buyer page with Bun 1.5 and runs the built
service with `bun run start`, listening on `HOST`/`PORT` and serving `/healthz`.
The runtime image copies `apps/service/models` alongside `dist`, so face
detection works with no network access.
`deploy/targets/stg/render.yaml` is the Render staging Blueprint: one free
Docker web service `stunt-double-sg` in Singapore with `/healthz` as its health
check. The four required config values are `sync: false` and are entered in
Render, never committed.

Local image build and run:

```
docker build -t stunt-double:local .
docker run --rm -p 3000:3000 \
  -e HUMMINGBIRD_USAGE_API_BASE_URL=https://usage.example.test \
  -e HUMMINGBIRD_API_TOKEN=placeholder \
  -e STUNT_DOUBLE_OPERATION=placeholder \
  -e HUMMINGBIRD_SERVICE_SECRET=placeholder \
  stunt-double:local
```

## Not in PR 3

Generation, templates, output checks, settle on success (PR 4), ready and
download screens and expiry release (PR 5), accounts, persistent storage or a
database, font files, and deployment to Render/Neon. `01b-use-unavailable`
and the progress screens use the pass 10 markup; `settle` and `release` have
client shapes only and no caller yet.
