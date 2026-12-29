# Stunt Double v1 spec

**Status:** v1 decisions locked by Ian on Dec 19, 2026. Ready for verification. Design locked in `docs/design/buyer-experience.md` (pass 10, 2026-12-29). The formal spec lock (fresh-context challenge) has not run yet, and nothing here is built.
**Date:** Dec 19, 2026 (UTC+8)
**Format:** structured claim blocks, the shape Ian chose on Dec 17, 2026 for his specs design (latest draft: revision 8, still a proposal and not adopted). One block per requirement, with its pass case, reject case, and how it is checked. No test code or commands live here.
**Reviewed by:** Vera - Verification, Dec 19, 2026, twice, and a third time on Dec 20, 2026; findings of all three reviews fixed (see Changes after Vera's review, Changes after Vera's second review, and Changes after Vera's third review).
**Sources:** Hummingbird spec v1.42 (`lotsofapps/hummingbird` `docs/spec.md`), the Usage API code and creator guide in that repo, `/workspace/sally-todo/todo.md`, `/workspace/sally-todo/notes.md`, and Ian's six locked v1 decisions of Dec 19, 2026.

---

## Background (non-normative)

Stunt Double is Ian's first AI service on Hummingbird. The buyer pays on Hummingbird, opens the use link with no account, uploads 1–3 selfies, picks a style and layout, and may add a short storyline and a name. Stunt Double generates a face-consistent photo set and matching editorial copy, typesets them in an HTML/CSS magazine template, and returns one PDF plus phone-friendly 4:5 JPEGs. The buyer downloads the PDF and the JPEGs separately, and the files are deleted 1 hour after the issue became ready.

Working name: Stunt Double. Market: non-China / global.

This spec draws a line around what verification checks: access, inputs, job states, the shape of the output, and deletion. How good the pictures and the writing look stays outside that line, so prompts and styles can change without breaking a check.

### How Hummingbird hands over a use (checked against the repo)

- After payment, the buyer's use link is `<service_url>?hb_use=<secret>`, or `&hb_use=<secret>` when the service URL already has a query. The creator's server reads `hb_use` from the buyer's request.
- There is no separate "check only" call and no single "consume" call. The Usage API has three calls: `POST /v1/usage/hold`, `POST /v1/usage/settle`, and `POST /v1/usage/release`. Every call needs the creator's server key as `Authorization: Bearer`.
- `hold` takes `access_secret` (the `hb_use` value), `operation`, `units` (a positive integer), `ttl_seconds` (1–3600, default 300), and `idempotency_key`. It both checks the secret and reserves the units. It answers `decision: "allowed"` with `hold_id`, `units_held`, `remaining`, and `expires_at`, or `decision: "denied"` for an expired or revoked entitlement or too little budget. An invalid secret is `403`, and an operation the Plan does not allow is refused.
- `settle` takes `hold_id`, `actual_units`, and `idempotency_key`. `actual_units` must be at least 1 and no more than the units held, so a job that produced nothing cannot settle 0. It must be called while the hold is open.
- `release` takes `hold_id` and `idempotency_key` and returns the whole hold. Settling or releasing a hold that already expired or closed answers `409`.
- A hold that reaches its TTL returns its units once, with no call.
- A hold is "one hold per buyer session". Opening `GET /use` again makes another hold in Hummingbird's own fake creator, so Stunt Double must tie repeats to the job it already made.
- `X-Hummingbird-Mode` and `X-Hummingbird-Params` are sent only on the platform's server-to-server calls to the creator endpoint, such as `POST /v1/availability`. They are not sent on the buyer's use-link request. So a style chosen through a Hummingbird offer cannot arrive in those headers on the buyer's visit.
- The creator service must not log, echo, or redirect the `hb_use` code, and should drop it from the address after reading it.
- A settled use cannot be given back through the Usage API. Returning a use after settle would be a payment refund on the creator's side.

Locked metering for one magazine per use (OD-2): check the photos first, then hold 1 unit, settle 1 when the issue is ready, and release when the job fails before it is ready.

---

## Scope

### In scope for v1
- Hummingbird handoff, use validation, and metering.
- Upload checks and input limits.
- Job states, repeats, refresh, failure, and timeout.
- Output shape: one PDF and the 4:5 JPEGs.
- Separate PDF and JPEG downloads, and deletion by the 1-hour expiry timer.
- Keeping the `hb_use` code secret.
- Answering Hummingbird's availability check.

### Out of scope for v1 (constraining non-goals)
- User accounts, login, or a saved gallery. Kept out by SD-NG-01.
- Keeping results past the 1-hour expiry, a gallery, or email delivery. Kept out by SD-NG-02 and SD-PRIV-02. Downloads within the 1-hour window are allowed, including repeats.
- Grading image quality, likeness, style, or writing. Kept out by SD-NG-03.
- A sandbox/live split inside Stunt Double. Kept out by SD-NG-04.
- The full catalog of 5 layouts and 10 style packs, pricing, and the project landing page. Later work.

### Primary flow
1. Buyer pays on Hummingbird and opens `<service_url>?hb_use=<secret>`.
2. Stunt Double reads the code, removes it from the address, and shows the upload page. No hold yet.
3. Buyer uploads 1–3 selfies, picks style and layout, and optionally enters a storyline and name.
4. Stunt Double checks the inputs. A rejected input stops here and makes no Hummingbird call.
5. Stunt Double holds 1 unit, stores the uploads, and queues the job.
6. The job generates photos and copy, typesets the issue, and renders the PDF and JPEGs.
7. When every output passes the output checks, the job is ready and Stunt Double settles 1 unit.
8. The buyer downloads the PDF and the JPEGs separately, and may download them again, while the job is within 1 hour of becoming ready.
9. One hour after the job became ready, it expires and all of its files are deleted, whether or not anything was downloaded.

---

## Job states

| State | Meaning | Entered when | Files kept |
|---|---|---|---|
| `checking` | Inputs are being validated | Upload submitted | Not stored yet, or stored only for the check |
| `queued` | Hold allowed, job waiting | Hold answers `allowed` | Uploads |
| `generating` | Photos, copy, typesetting, rendering | A worker starts the job | Uploads, partial outputs |
| `ready` | All outputs exist and pass the output checks, the hold is settled, and the PDF and JPEGs can be downloaded separately | Settle succeeds | Uploads, PDF, JPEGs |
| `failed` | The job cannot finish, the 20-minute job deadline passed before its outputs passed, or settle got a definite non-success | Generation error, render error, output check fails, deadline while `queued` or `generating` before outputs pass, definite settle refusal such as `409` | None after cleanup |
| `expired` | One hour has passed since the job became `ready`, whether or not anything was downloaded; downloads are refused | Expiry timer | Until cleanup finishes |
| `deleted` | Every file of the job is gone | Cleanup after expiry or failure finishes | None |

Allowed moves: `checking` → `queued` or back to the upload page; `queued` → `generating` or `failed`; `generating` → `ready` or `failed`; `ready` → `expired`; `expired` → `deleted`; `failed` → `deleted`. `deleted` is final. Downloading is an action inside `ready`, not a state: it does not change the state and does not move or extend the expiry time. There is no `downloaded` state.

Settle timing: a job stays `generating` while its outputs have passed the output checks and its settle has not yet got a definite answer. It moves `generating` → `ready` only on a definite settle success, including the saved success that Hummingbird returns to a retry with the same idempotency key. A settle outcome is unknown when the call times out, has a transport error, or gets a `5xx`, because the settle may have committed and the answer been lost. While the outcome is unknown, the job stays `generating`, its files are kept, the buyer still sees `generating`, and Stunt Double keeps retrying settle with that job's one settle idempotency key and the same body until Hummingbird gives a definite answer. It does not move to `failed`, and it does not call `release`, because the hold may already be settled. A definite `409` on settle, with that job's one settle key, means this key has no saved success, so this job's settle did not settle the hold; the job then moves `generating` → `failed`, its files are deleted under SD-PRIV-03, and the buyer sees the failure state. Another definite refusal that did not commit, such as a `4xx` other than `409`, also moves the job `generating` → `failed` in the same way (SD-HB-11).

Deadline timing: the 20-minute job deadline is counted from when the job was queued. It applies to a job that has not yet passed its output checks. A job still `queued`, or still `generating` without having passed its output checks, at that moment moves to `failed` (SD-JOB-03). A `generating` job whose outputs have passed is waiting on settle, and only a definite settle answer decides it (SD-HB-11). Because the deadline is 20 minutes and the hold lasts 30 minutes, the hold is still open when the deadline passes.

---

## Claim blocks

IDs are stable and never reused. Every claim is `current`. Ian locked the six v1 decisions on Dec 19, 2026, and each claim names its decision in `From` where one applies. Design is locked in `docs/design/buyer-experience.md` (pass 10). The claim blocks below still read `Points to: none`; filling them from the design doc is a pass still to run.

Hummingbird stand-in: an integration claim whose Verify line says `double allowed: yes` may use a stand-in for the Hummingbird Usage API only while SD-HB-12 passes for that stand-in. No claim requires every check to call live Hummingbird.

### SD-HB-01: The use code is read on the server and never exposed
- **Rule**: Stunt Double reads `hb_use` from the buyer's request on the server. A missing, empty, or longer-than-256-character `hb_use` is refused before any Usage API call. The code never appears in page HTML, logs, analytics, redirects, or any later URL, and the address shown after load no longer contains it.
- **Pass**: A buyer opens the use link with a valid code. The upload page loads, and the resulting address and HTML contain no `hb_use` value.
- **Reject**: `hb_use` is absent, empty, or 257 characters. The request is refused and the Usage API is not called. Any log line, HTML, or redirect that contains the code fails.
- **Verify**: integration, UI | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird spec security rule for `hb_use`; `ac-109`
- **Status**: current

### SD-HB-02: Opening the page does not spend or hold a use
- **Rule**: Loading the upload page, and reloading it before an upload is submitted, makes no `hold`, `settle`, or `release` call.
- **Pass**: A buyer opens and reloads the use link three times without submitting. Zero Usage API calls are made.
- **Reject**: Any `hold` call before a valid upload is submitted fails.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Check photos before spending a use (todo item 2); OD-2
- **Status**: current

### SD-HB-03: One unit is held only after inputs pass
- **Rule**: When a submitted upload passes every input check in SD-IN-01 to SD-IN-04, Stunt Double calls `hold` with `units: 1` and the configured `operation`, before any generation starts. Generation starts only when the answer is `decision: "allowed"` with a `hold_id`.
- **Pass**: A valid upload with a valid code. Exactly one `hold` with `units: 1` is made, it answers `allowed`, and the job enters `queued`.
- **Reject**: Generation starts without an `allowed` hold, or a hold is made for an upload that failed an input check.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird metering model (`meter-hold`); OD-2
- **Status**: current

### SD-HB-04: A refused or failed hold starts no job
- **Rule**: When `hold` answers `denied`, `403`, any other error, a timeout, or a transport error, no job is created, no generation runs, and the buyer sees that the use cannot be used, with a way back to the Hummingbird purchase page.
- **Pass**: `hold` answers `denied`. No job exists, and the page shows the use-unavailable message.
- **Reject**: A job is created or generation runs after any answer other than `allowed`.
- **Verify**: integration, UI | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird guide: treat every non-`allowed` answer, timeout, or transport error as refusal
- **Status**: current

### SD-HB-05: A ready issue settles exactly one unit
- **Rule**: When a job's outputs pass the output checks, Stunt Double calls `settle` with `actual_units: 1` for that job's hold, once, and the job moves to `ready` only after that settle succeeds. A settle retry uses the same idempotency key. After `ready`, the unit stays spent even if the buyer never downloads the issue.
- **Pass**: A job finishes with all outputs passing. One settle with `actual_units: 1` is recorded for its hold.
- **Reject**: A job is `ready` with its hold unsettled, settled twice with different keys, or settled with a value other than 1.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird `meter-settle`; OD-2
- **Status**: current

### SD-HB-06: A job that fails before ready returns the use
- **Rule**: When a job enters `failed` before `ready`, Stunt Double calls `release` for that job's hold. Every release call for a job, including every retry, uses that job's one release idempotency key and the same body. Hummingbird looks up the release idempotency key before it checks the hold's state, and a same-key retry of a successful release returns the saved success. So a lost successful release is confirmed by that saved success, not by a `409`.
  A release `409` means the hold is no longer open. Its message can be `hold has expired` or `hold is not open`, and `hold is not open` covers both a hold that was already released and a hold that was already settled. The `409` body is therefore not a reliable way to tell that the unit was returned from that the unit was spent, and a release `409` is not by itself treated as the unit being returned.
  A job enters `failed` after settle only on a definite non-success of that job's one settle key (SD-HB-11), so that key has no saved settle success, and this job did not settle the hold. In that case, a release `409` means the hold was already closed by expiry or by an earlier release, and the unit is already back. If a release `409` happened because the hold was settled, the unit would be spent, and that `409` must not be treated as the unit being returned. While a settle outcome is unknown, the job stays `generating` and does not call `release` (SD-HB-11).
  A job that fails before any settle, such as on a generation error or at the 20-minute deadline before its outputs pass, has not settled its hold. Its release either succeeds, or answers `409` because the hold expired or was already released, and the unit is back.
- **Pass**: Generation fails after the hold. One `release` is made for that hold, and the buyer's unit is back. Separately, a job moves to `failed` after a definite settle `409` on its one settle key, and its release answers `409` with `hold has expired` or `hold is not open`. The unit is already back, because that settle key has no saved success and this job did not settle the hold. Separately, a release succeeds but its answer is lost, and the retry with that job's one release key and the same body returns the saved success. The release is confirmed by that saved success, and the unit is back once.
- **Reject**: A failed job whose hold is still open is left unsettled and unreleased, or a failed job is settled. A release `409` is treated as the unit being returned when the hold was settled. A job calls `release` while its settle outcome is still unknown. A release retry for a job uses a different idempotency key, so a lost successful release comes back as a `409` instead of the saved success.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird `meter-release` and rollback rule "Hold made, operation fails"; OD-2; Vera's third review, Dec 20, 2026 (release `409` when the hold was already settled)
- **Status**: current

### SD-HB-07: The hold lives longer than the job
- **Rule**: The hold uses `ttl_seconds: 1800` (30 minutes), and the job deadline is 20 minutes, so a job that reaches its deadline can still be released while its hold is open.
- **Pass**: A job reaches the 20-minute deadline. Its hold is still open, and the release succeeds.
- **Reject**: A configured TTL less than or equal to the job deadline, or above 3600.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-3; Hummingbird hold TTL limit of 3600 s
- **Status**: current

### SD-HB-08: Repeats map to the same job
- **Rule**: For one use code, at most one job is `queued`, `generating`, or `ready` at a time. A repeated submit, a refresh, or reopening the use link while such a job exists returns that job and makes no new hold. A retry hold after a timeout reuses the same idempotency key and body.
- **Pass**: The buyer submits, refreshes, and submits again while the job is `generating`. One job exists and one hold was made.
- **Reject**: Two holds or two jobs for the same code while one job is active.
- **Verify**: integration, E2E | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Hummingbird hold idempotency; "one hold per buyer session"
- **Status**: current

### SD-HB-09: After a failure the same use can try again
- **Rule**: When a job is `failed` and its unit was returned, the same use code may start a new job by submitting again, which makes a new hold with a new idempotency key. This holds after each failed job, for as long as Hummingbird allows a new hold.
- **Pass**: A job fails and is released. The buyer submits again with the same code. A new job is queued.
- **Reject**: The buyer is refused after a released failure while the entitlement still has the unit.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Follows SD-HB-06; OD-2
- **Status**: current

### SD-HB-10: Availability answers Hummingbird
- **Rule**: `POST /v1/availability` on Stunt Double answers with a valid Hummingbird availability body. It accepts the platform's `X-Hummingbird-Mode` and `X-Hummingbird-Params` headers.
- **Pass**: The platform probes availability. The answer is 2xx with a valid body.
- **Reject**: A non-2xx answer, a timeout, or a body Hummingbird rejects, which shows the offer unavailable.
- **Verify**: integration | oracle: assertion | double allowed: n/a
- **Points to**: none
- **From**: Hummingbird `POST /v1/availability` contract
- **Status**: current

### SD-HB-11: Only a definite settle non-success fails a job waiting on settle
- **Rule**: Every settle call for a job, including every retry, uses that job's one settle idempotency key and the same body, and Stunt Double never settles the same hold with a different key. Hummingbird checks a repeated key before it checks the hold's state, and returns the saved success of the earlier successful settle with that key and body. So a same-key retry of a settle that succeeded answers success, not `409`.
  A settle outcome is unknown when the call times out, has a transport error, or gets a `5xx`, because the settle may have committed and the answer been lost. While the outcome is unknown, the job stays `generating`, its files are kept, the buyer still sees `generating`, and Stunt Double keeps retrying settle with that job's one settle idempotency key and the same body until Hummingbird gives a definite answer. It does not move to `failed`, and it does not call `release`, because the hold may already be settled.
  A definite success, including the saved success returned to a same-key retry, moves the job from `generating` to `ready`.
  A definite `409` on settle, with that job's one settle key and the same body, means this key has no saved success, so this job's settle did not settle the hold. The job then moves from `generating` to `failed`, its files are deleted under SD-PRIV-03, and the buyer sees the failure state. Another definite refusal that did not commit, such as a `4xx` other than `409`, also moves the job from `generating` to `failed` in the same way. A `5xx` is not a definite failure.
  When the job moves to `failed` after settle and its hold is still open, Stunt Double releases the hold under SD-HB-06 so the unit is returned. When the hold is no longer open, a release with that job's one release key answers `409` unless an earlier release with that key already succeeded, and SD-HB-06 says how that answer is read.
  The 20-minute job deadline does not decide a `generating` job whose outputs have passed. That job is waiting on settle, and only a definite settle answer decides it.
- **Pass**: Outputs pass, and settle answers `409` because the hold expired. The job moves to `failed`, its files are deleted, the buyer sees the failure state, and the unit is back through the TTL. Separately, outputs pass, the first settle succeeds but its answer is lost and the call times out, and the retry with the same idempotency key returns the saved success. The job moves to `ready`, and the hold is settled once. Separately, outputs pass, the first settle succeeds but its answer is lost, the same-key retry also times out, later same-key retries continue, and a later same-key retry returns the saved success. The job stays `generating` with its files kept while the outcome is unknown, then moves to `ready`, and the hold is settled once.
- **Reject**: A job becomes `ready` without a definite settle success, such as after a settle that answered `409`; a job moves to `failed`, or releases its hold, only because a same-key settle retry timed out or otherwise left the outcome unknown, including a timeout, a transport error, or a `5xx`; a failed job whose hold is still open is left unreleased; a job sends a settle for its hold with a different idempotency key; or a job whose timed-out settle is later confirmed by a same-key retry is moved to `failed`.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Vera's review, Dec 19, 2026 (no state defined when settle fails); Vera's third review, Dec 20, 2026 (a second same-key settle timeout failed a job whose hold was already settled); Hummingbird rollback rule "Settle fails: retry with the same idempotency key"
- **Status**: current

### SD-HB-12: The Hummingbird stand-in matches the real Usage API
- **Rule**: Any stand-in for the Hummingbird Usage API used by an integration check matches the real Usage API for `hold`, `settle`, and `release`. For the same requests, it gives the same outcome as the real API for: `hold` answering `allowed`; `hold` answering `denied`; `hold` with an invalid secret answering `403`; `settle` with `actual_units: 1` succeeding on an open hold; `settle` or `release` on an expired or closed hold answering `409`; `release` on an open hold returning the unit; and a repeated call with the same idempotency key and body returning the saved answer.
- **Pass**: The same set of hold, settle, and release requests is sent to the stand-in and to the real Usage API in a sandbox or test setup. Every outcome listed in the rule is the same on both.
- **Reject**: Any listed outcome differs between the stand-in and the real Usage API. An integration claim that used that stand-in is then `not_run`, not a pass.
- **Verify**: integration | oracle: differential | double allowed: no
- **Points to**: none
- **From**: Vera's review, Dec 19, 2026 (doubles allowed with no contract check)
- **Status**: current

### SD-HB-13: Resubmitting after expiry starts no new job
- **Rule**: When the same use code is submitted again after its job became `expired` or `deleted`, and that job's unit was settled, no new job starts and no new `hold` is made. The response is the expired result, `410 Gone` for the job's files, and it tells the buyer the issue is no longer available.
- **Pass**: A job reaches `ready` and is settled, then expires 1 hour later. The buyer submits again with the same use code. No job is created, no `hold` is made, and the response is the expired result.
- **Reject**: A new job is created, or a new `hold` is made, for a use code whose settled job has expired.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Vera's review, Dec 19, 2026 (resubmitting after expiry unspecified); OD-2 (after `ready` the use stays spent)
- **Status**: current

### SD-IN-01: One to three selfies
- **Rule**: A submission has 1, 2, or 3 image files. Each file is JPEG, PNG, or WebP, and no larger than 10 MB, where 10 MB means 10,485,760 bytes.
- **Pass**: Two JPEG selfies within the limit are accepted.
- **Reject**: Zero files, four files, a PDF file, or a file of 10,485,761 bytes is refused with a message naming the problem, and no hold is made. A file of exactly 10,485,760 bytes is accepted.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Todo item 2 (1–3 selfies); OD-6
- **Status**: current

### SD-IN-02: A bad photo is rejected before a use is held
- **Rule**: Each selfie is checked before any hold. A file that cannot be decoded, has no detectable face, or has more than one face is rejected. The rejection names which photo failed and makes no Usage API call.
- **Pass**: Three clear single-face selfies pass the check.
- **Reject**: A selfie with no face, a selfie with two faces, or a corrupt image is rejected with no `hold`.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-6 (single-face only); todo item 2
- **Status**: current

### SD-IN-03: Style and layout must be in the v1 catalog
- **Rule**: The buyer picks one layout and one style pack on the Stunt Double page, reached through one Hummingbird offer. The v1 catalog has exactly 2 layouts and 3 style packs. A submission names one layout and one style pack from that catalog. A missing or unknown value is refused before any hold.
- **Pass**: A known layout and a known style pack are accepted. The Stunt Double page offers exactly 2 layouts and exactly 3 style packs, and the service is reached from exactly one Hummingbird offer.
- **Reject**: An unknown layout id or style id is refused with no `hold`. A served catalog with a number of layouts other than 2, or a number of style packs other than 3, fails. More than one Hummingbird offer that leads to this service fails.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-1; OD-4
- **Status**: current

### SD-IN-04: Optional text is length-limited and rendered as text
- **Rule**: The storyline and the name are optional. The name is at most 40 characters, and the storyline is at most 300 characters. Text over its limit is refused before any hold. Accepted text is placed into the template as text, never as HTML or template code.
- **Pass**: A name of 40 characters and a storyline of 300 characters are accepted and appear in the issue as written.
- **Reject**: A name of 41 characters or a storyline of 301 characters is refused with no `hold`. A name containing `<b>` or `{{x}}` appears literally and does not change the page markup.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Product direction (optional storyline or occasion); OD-6
- **Status**: current

### SD-JOB-01: States move only along allowed paths
- **Rule**: A job's state is one of `checking`, `queued`, `generating`, `ready`, `failed`, `expired`, `deleted`, and changes only along the allowed moves in the job states table.
- **Pass**: A normal job moves `checking` → `queued` → `generating` → `ready` → `expired` → `deleted`. Downloading the PDF or JPEGs while `ready` leaves the job `ready`. A job still `queued` at the 20-minute deadline moves `queued` → `failed`.
- **Reject**: Any move not in the table, such as `failed` → `ready` or `deleted` → `ready`, or a download that moves a `ready` job to another state. The listed moves `queued` → `failed` and `generating` → `failed` are allowed.
- **Verify**: unit, integration | oracle: property | double allowed: yes
- **Points to**: none
- **From**: Job lifecycle needed for verification
- **Status**: current

### SD-JOB-02: Status can be read again after refresh or disconnect
- **Rule**: The job status can be read by the buyer's browser after a refresh or reconnect, without the `hb_use` code in the address, and returns the job's current state.
- **Pass**: The buyer refreshes during `generating`. The page shows `generating` for the same job.
- **Reject**: A refresh starts a new job, loses the job, or needs the code in the address.
- **Verify**: E2E, UI | oracle: assertion | double allowed: n/a
- **Points to**: none
- **From**: Buyer flow (progress while generating)
- **Status**: current

### SD-JOB-03: A job past its deadline fails
- **Rule**: A job still `queued`, or still `generating` without having passed its output checks, 20 minutes after it was queued moves to `failed`, by the allowed move `queued` → `failed` or `generating` → `failed`. It then releases its hold under SD-HB-06 and its files are deleted under SD-PRIV-03.
- **Pass**: A job stuck in `generating` without having passed its output checks, past the deadline, becomes `failed`, and its hold is released. A job still `queued` 20 minutes after it was queued becomes `failed`, and its hold is released.
- **Reject**: A job that has not passed its output checks stays `queued` or `generating` after the deadline.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-3 (20-minute job deadline)
- **Status**: current

### SD-JOB-04: A failed job shows an error and a retry
- **Rule**: When a job is `failed`, the page shows the error state and a retry control. It never shows download links.
- **Pass**: Generation fails. The error state and retry control are shown, and no download link is shown.
- **Reject**: A failed job shows a download link, or shows the progress state.
- **Verify**: UI | oracle: assertion | double allowed: n/a
- **Points to**: none
- **From**: Buyer flow states
- **Status**: current

### SD-OUT-01: A ready job has one valid PDF
- **Rule**: A `ready` job has exactly one PDF file. It opens as a PDF, has at least one page, and is larger than 0 bytes. It has exactly 8 pages.
- **Pass**: A ready job has one PDF with 8 pages.
- **Reject**: No PDF, a file that is not a PDF, a 0-byte PDF, or a page count other than 8.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-4
- **Status**: current

### SD-OUT-02: A ready job has the layout's 4:5 JPEGs
- **Rule**: A `ready` job has exactly 8 JPEG files. Each file is a valid JPEG, larger than 0 bytes, and exactly 1080 × 1350 pixels.
- **Pass**: A ready job produces 8 JPEGs, each 1080 × 1350.
- **Reject**: A count other than 8, a non-JPEG file, a 0-byte file, or any image that is not 1080 × 1350.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-4
- **Status**: current

### SD-OUT-03: No unrendered template markers or empty text slots
- **Rule**: The rendered issue contains no template markers such as `{{`, `}}`, `{% `, or `undefined`, and every text slot the layout marks as required has text.
- **Pass**: A ready issue's rendered text contains none of those markers, and every required slot is filled.
- **Reject**: Any rendered page or PDF text containing a template marker, or a required slot left empty.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Output contract needed for verification
- **Status**: current

### SD-OUT-04: The buyer's name appears when given
- **Rule**: When the buyer enters a name, the rendered cover text contains "Starring" followed by that name. When no name is entered, the cover has no empty "Starring" line.
- **Pass**: Name "Mia" is entered. The cover text contains "Starring Mia".
- **Reject**: A name was entered and the cover does not contain it, or no name was entered and "Starring" appears with nothing after it.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Product direction ("Starring [Name]")
- **Status**: current

### SD-OUT-05: PDF and JPEGs download separately
- **Rule**: While a job is `ready` and not expired, the buyer can download the PDF as its own download and each of the 8 JPEGs as its own download, in any order, and can download each again. No download returns an archive: not a ZIP of the PDF and JPEGs, and not an archive of all 8 JPEGs. Every download returns only a file of that job: the PDF download returns that job's PDF, and each JPEG download returns one of that job's JPEGs.
- **Pass**: A ready job 30 minutes after it became ready. The buyer downloads the PDF, then each of the 8 JPEGs one by one, then the PDF again. Each download returns one file of that job, and the 8 JPEG downloads together give all 8 JPEGs.
- **Reject**: A download that returns an archive, including a ZIP of all 8 JPEGs, a download that returns another job's file, or a set of JPEG downloads that does not give all 8 JPEGs of the job.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-5
- **Status**: current

### SD-OUT-06: Output checks run before ready
- **Rule**: A job moves to `ready` only after SD-OUT-01, SD-OUT-02, SD-OUT-03, and SD-OUT-04 pass and its settle succeeds. If any of those output checks fails, the job moves to `failed`.
- **Pass**: Rendering produces a JPEG that is not 1080 × 1350. The job becomes `failed`, not `ready`.
- **Reject**: A job is `ready` while any of SD-OUT-01 to SD-OUT-04 fails, for example a cover that does not contain the name the buyer entered.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Output contract needed for verification
- **Status**: current

### SD-PRIV-01: A download does not delete files
- **Rule**: Completing a PDF or JPEG download never deletes any file of the job and never changes its expiry time. Until 1 hour after the job became `ready`, every output of the job stays available for download.
- **Pass**: The buyer downloads the PDF 5 minutes after `ready`, then the JPEGs 40 minutes after `ready`. Both downloads succeed, and all files of the job still exist.
- **Reject**: Any file of a `ready` job is deleted because a download completed, or a later download within the hour fails because an earlier download deleted files.
- **Verify**: integration, E2E | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-02: Every ready job expires 1 hour after ready
- **Rule**: One hour after a job became `ready`, the job moves to `expired` and every stored file of that job (uploads, PDF, JPEGs) is deleted, whether or not anything was downloaded. Cleanup runs at least every 5 minutes, so every file of the job is gone no later than 5 minutes after the expiry. After cleanup the job is `deleted`.
- **Pass**: A ready job whose PDF was downloaded is left until 1 hour after `ready`. It becomes `expired`, then `deleted`, and its files are gone within 5 minutes after the expiry.
- **Reject**: Any file of a ready job still exists more than 5 minutes after 1 hour passed since it became `ready`.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-3 (1-hour expiry); OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-03: Failed jobs leave no files
- **Rule**: When a job enters `failed`, every stored file of that job is deleted. Cleanup runs at least every 5 minutes, so every file of the job is gone no later than 5 minutes after it entered `failed`.
- **Pass**: Generation fails after two photos were stored. Every file of that job is gone no later than 5 minutes after the job entered `failed`.
- **Reject**: Any upload or partial output of a failed job still exists more than 5 minutes after the job entered `failed`.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Retention of uploaded selfies and generated issues
- **Status**: current

### SD-PRIV-04: An expired or deleted job is gone
- **Rule**: After a job is `expired` or `deleted`, any request for its PDF or JPEGs answers `410 Gone`, and never returns file content.
- **Pass**: The buyer opens the PDF link 1 hour and 1 minute after the job became `ready`. The answer is `410`.
- **Reject**: An expired or deleted job's link returns a file, or answers `200`.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-05: Job links cannot be guessed across jobs
- **Rule**: Job status and download links use an unguessable job token. A request with another job's token or a made-up token never returns this job's files.
- **Pass**: A request with a random token is refused.
- **Reject**: A sequential or predictable id lets one buyer read another job's files.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: Privacy of uploaded selfies
- **Status**: current

### SD-NG-01: No accounts
- **Rule**: Stunt Double never asks the buyer to register, sign in, or give an email address.
- **Pass**: The whole flow from use link to download has no sign-in or email field.
- **Reject**: Any page in the flow asks for sign-in, registration, or an email address.
- **Verify**: E2E, UI | oracle: assertion | double allowed: n/a
- **Points to**: none
- **From**: No-register, no-account, pay-and-go
- **Status**: current

### SD-NG-02: No kept results
- **Rule**: Stunt Double keeps no gallery, history, or hosted result page for finished jobs.
- **Pass**: After deletion there is no route that lists or shows past issues.
- **Reject**: A route lists or serves issues of deleted jobs.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: none
- **From**: No permanent hosting; OD-5
- **Status**: current

### SD-NG-03: Visual quality is outside verification
- **Rule**: No claim checks likeness, image style, art direction, prompt wording, or the quality of the written copy. Changing prompts, style packs, or template design does not change any claim's result, as long as the output shape claims still hold.
- **Pass**: A prompt change produces different-looking images with the same counts and sizes. Every claim keeps its result.
- **Reject**: A check fails only because an image or text looks different.
- **Verify**: review | oracle: review | double allowed: n/a
- **Points to**: none
- **From**: Keep art direction outside the verification boundary
- **Status**: current

### SD-NG-04: One deployment, keys by configuration
- **Rule**: Stunt Double runs as one deployment. Which Hummingbird Usage API base URL and server key it uses comes from configuration, with no separate sandbox and live copies of the app.
- **Pass**: Switching configuration points the same deployment at another Hummingbird key.
- **Reject**: A second deployed copy of the app exists only to serve the other Hummingbird mode.
- **Verify**: integration | oracle: assertion | double allowed: n/a
- **Points to**: none
- **From**: Architecture leaning: single small server
- **Status**: current

---

## Changes after Vera's review

Vera reviewed the spec on Dec 19, 2026 and found it not ready for the formal lock. Ian asked for the findings to be fixed. Ian's six locked decisions are unchanged.

| Finding | Fix |
|---|---|
| Blocking: SD-JOB-03 moved a queued job to `failed`, but `queued` → `failed` was not an allowed move. | `queued` → `failed` is now an allowed move, and SD-JOB-01 names it as allowed. |
| No state was defined when settle fails. | New SD-HB-11. The job stays `generating` until settle succeeds. A failed, timed-out, or hold-expired settle moves it to `failed`, cleans up its files, shows the failure, and returns the unit by release if the hold is open, or by the TTL if it expired. A `409` for a hold this job already settled means success and never settles twice. |
| The cleanup interval in SD-PRIV-02 and SD-PRIV-03 had no bound. | Cleanup runs at least every 5 minutes, and a file is gone no later than 5 minutes after its expiry or failure. |
| SD-NG-04 used review for a runnable integration scope. | Oracle changed to assertion. |
| 24 claims allowed a Hummingbird stand-in with no contract check. | New SD-HB-12 checks the stand-in against the real Usage API for hold, settle, and release, including allowed, denied, 403, and 409. Claims that allow a stand-in depend on SD-HB-12. Not every check has to call live Hummingbird. |
| SD-OUT-06 did not gate `ready` on SD-OUT-04. | `ready` now also requires SD-OUT-04 and a successful settle. |
| SD-IN-03 did not check the catalog size or the one offer. | Pass and reject now check exactly 2 layouts, exactly 3 style packs, and exactly one Hummingbird offer. |
| It was unclear whether all 8 JPEGs may download as one archive. | SD-OUT-05 now says the PDF is its own download and each JPEG is its own download, and any archive is rejected. |
| 10 MB was undefined. | 10 MB means 10,485,760 bytes. |
| Resubmitting after expiry was unspecified. | New SD-HB-13: after a settled job expires, the same use code starts no new job and makes no hold, and the response is the expired result. |
| SD-NG-03 is a rule about the checks, so assertion did not fit. | Verify changed to review, with review as the oracle. |

Defaults chosen for this fix, not chosen by Ian: the 5-minute cleanup bound; a settle timeout is retried with the same idempotency key before the job fails; a `409` because the hold was already settled by this job counts as success (replaced by the second review below); the 20-minute deadline applies only before the outputs pass; each of the 8 JPEGs is a separate download; 10 MB is 10,485,760 bytes.

---

## Changes after Vera's second review

Vera reviewed the revised spec (sha256 `0676edec5f3c090ac65c9dfa3b2e24658de229e76782c38f0ab621b0639c5655`) on Dec 19, 2026, found her earlier findings resolved, and found three new problems. Ian asked for them to be fixed and sent back to Vera. Ian's six locked decisions are unchanged.

| Finding | Fix |
|---|---|
| SD-HB-11's reject case failed a job that becomes `ready` after a timed-out settle, while its rule allows that when the same-key retry confirms the settle. | The reject case now fails a job that becomes `ready` only when the settle failed or answered `409`, or when the timed-out settle's same-key retry did not confirm it. A new pass case covers a timed-out settle whose same-key retry returns the saved success and the job moves to `ready`. |
| SD-HB-11 treated a `409` for an expired hold as failure and a `409` for a hold this job already settled as success, with no way to tell the two apart. | Checked against Hummingbird v1.42 (`packages/db/src/ledger.ts`): settle looks up the idempotency key before it checks whether the hold expired or is open, and returns the saved success for the same key and body. So a same-key retry of a settle that succeeded answers success, not `409`. SD-HB-11 now requires every settle and retry for a job to use that job's one settle key, drops the "409 means already settled" success case, and treats every `409` on settle as not succeeded. |
| SD-PRIV-03's pass case said no file exists afterwards, while its rule allows up to 5 minutes. | The pass case now says every file of the job is gone no later than 5 minutes after the job entered `failed`, matching the rule and SD-PRIV-02. |

Default chosen for this fix, not chosen by Ian: a settle whose retry with the same key also times out counts as not succeeded, and the job moves to `failed`.

---

## Changes after Vera's third review

Vera reviewed the revised spec (sha256 `d71386309b13f8a2a6d7ac889bc072723732afb33fae20fedac6e510f7e318a3`) on Dec 20, 2026, found the three second-review findings resolved, and found one new gap. Ian agreed on Dec 27, 2026 to the fix below. Ian's six locked decisions are unchanged.

| Finding | Fix |
|---|---|
| If the first settle succeeded but its answer was lost, and the same-key retry also times out, SD-HB-11 moved the job to `failed`. The hold is already settled, so the unit stays spent. SD-HB-06 did not say what a release `409` means when the hold was already settled rather than expired. | A settle timeout, transport error, or `5xx` leaves the outcome unknown. The job stays `generating`, keeps its files, the buyer still sees `generating`, and Stunt Double keeps retrying settle with that job's one settle key and the same body until Hummingbird gives a definite answer. It does not move to `failed` and does not call `release`. A definite success, including a saved success returned to a same-key retry, moves it to `ready`. A definite `409` on that key, or another definite refusal that did not commit, moves it to `failed`. The job states "Settle timing" paragraph and the `failed` state meaning now say the same. SD-HB-06 no longer treats every release `409` as the unit being returned: every release retry uses that job's one release key, so a lost successful release is confirmed by the saved success, and after a definite non-success of the job's one settle key, a release `409` means the hold was already closed by expiry or an earlier release, and the unit is already back. |

The earlier default "a same-key retry that also times out counts as not succeeded" is replaced. No retry interval or maximum retry count is set; retries continue until a definite answer.

Hummingbird master is now spec v1.54. The settle and release idempotency behavior used here was rechecked against current `packages/db/src/ledger.ts`: both settle and release look up the idempotency key before the hold-state check, and a same-key retry with the same body returns the saved success. A release `409` says `hold has expired` or `hold is not open`, and `hold is not open` covers an already released hold and an already settled hold.

---

## Locked v1 decisions

Ian locked these six decisions on Dec 19, 2026.

| # | Decision | Locked choice | Claims |
|---|---|---|---|
| OD-1 | How the buyer picks style and layout | Picker on the Stunt Double page, one Hummingbird offer. | SD-IN-03 |
| OD-2 | When a Hummingbird use counts as spent | Hold 1 unit after the upload and inputs pass, settle 1 when `ready`, release on failure before `ready`. After `ready`, the use stays spent even if never downloaded. | SD-HB-02, SD-HB-03, SD-HB-05, SD-HB-06, SD-HB-09 |
| OD-3 | Time limits | 30-minute hold (1800 s), 20-minute job deadline, 1-hour expiry after `ready`. | SD-HB-07, SD-JOB-03, SD-PRIV-02 |
| OD-4 | Starter catalog and output size | 2 layouts and 3 style packs; 8-page PDF and 8 JPEGs at 1080 × 1350. | SD-IN-03, SD-OUT-01, SD-OUT-02 |
| OD-5 | Download and deletion | Separate PDF and JPEG downloads, no combined archive. Files are deleted by the 1-hour expiry timer only, so the buyer can download both within the hour. | SD-OUT-05, SD-PRIV-01, SD-PRIV-02, SD-PRIV-04 |
| OD-6 | Input limits | JPEG, PNG, or WebP up to 10 MB each; name up to 40 characters; storyline up to 300 characters; single-face photos only. | SD-IN-01, SD-IN-02, SD-IN-04 |

Price and the image model remain commercial and implementation choices, outside verification.

---

## Before formal lock

- A fresh-context challenge checks coverage against the decisions, as the specs design describes.
- `Points to` is filled from `docs/design/buyer-experience.md` (pass 10); this has not run yet.
