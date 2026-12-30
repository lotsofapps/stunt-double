# Stunt Double v1 spec

**Status:** v1 decisions locked by Ian on Dec 19, 2026. Ready for verification. Design locked in `docs/design/buyer-experience.md` (pass 10, 2026-12-29). The formal spec lock (fresh-context challenge) ran on Dec 30, 2026. Run 1 returned BLOCKED with 4 blocking and 15 non-blocking findings; Ian approved the answers to F1 to F4, F15, and F18 on Dec 30, 2026 and all 19 run 1 findings are resolved. Run 2 returned LOCKED, with no blocking findings and 23 non-blocking findings; Ian chose to fix those findings first and all 23 run 2 findings are resolved. Run 3 returned BLOCKED with 1 blocking finding and 12 non-blocking findings; all 13 run 3 findings were fixed on Dec 30, 2026. Run 4 returned LOCKED, with no blocking findings and 16 non-blocking findings recorded as open under Formal spec lock. Nothing here is built.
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
7. When every output passes the output checks, Stunt Double settles 1 unit; when settle succeeds, the job is ready.
8. The buyer downloads the PDF and the JPEGs separately, and may download them again, while the job is within 1 hour of becoming ready.
9. One hour after the job became ready, it expires and all of its files are deleted, whether or not anything was downloaded.

---

## Job states

| State | Meaning | Entered when | Files kept |
|---|---|---|---|
| `checking` | Inputs are being validated; no job exists yet | Upload submitted | No stored job files; a temporary check copy may exist during `checking` and is deleted when the check ends, before the job's uploads are stored in `queued` |
| `queued` | Hold allowed, job waiting | Hold answers `allowed` | Uploads |
| `generating` | Photos, copy, typesetting, rendering | A worker starts the job | Uploads, partial outputs |
| `ready` | All outputs exist and pass the output checks, the hold is settled, and the PDF and JPEGs can be downloaded separately | Settle succeeds | Uploads, PDF, JPEGs |
| `failed` | The job cannot finish, the 20-minute job deadline passed before its outputs passed, or settle got a definite non-success | Generation error, render error, output check fails, deadline while `queued` or `generating` before outputs pass, definite settle refusal such as `409` | None after cleanup |
| `expired` | One hour has passed since the job became `ready`, whether or not anything was downloaded; downloads are refused | Expiry timer | Until cleanup finishes |
| `deleted` | Every file of the job is gone | Cleanup after expiry or failure finishes | None |

Allowed moves: `checking` → `queued` on an `allowed` hold, back to the upload page when an input is rejected, or ends with no job and the page shows `01b-use-unavailable` when the hold is refused; `queued` → `generating` or `failed`; `generating` → `ready` or `failed`; `ready` → `expired`; `expired` → `deleted`; `failed` → `deleted`. `deleted` is final. Downloading is an action inside `ready`, not a state: it does not change the state and does not move or extend the expiry time. There is no `downloaded` state.

Settle timing: a job stays `generating` while its outputs have passed the output checks and its settle has not yet got a definite answer. It moves `generating` → `ready` only on a definite settle success, including the saved success that Hummingbird returns to a retry with the same idempotency key. A settle outcome is unknown when the call times out, has a transport error, or gets a `5xx`, because the settle may have committed and the answer been lost. While the outcome is unknown, the job stays `generating`, its files are kept, the buyer still sees the generating screen (`05-generating`), and Stunt Double keeps retrying settle with that job's one settle idempotency key and the same body until Hummingbird gives a definite answer. It does not move to `failed`, and it does not call `release`, because the hold may already be settled. A definite `409` on settle, with that job's one settle key, means this key has no saved success, so this job's settle did not settle the hold; the job then moves `generating` → `failed`, its files are deleted under SD-PRIV-03, and the buyer sees the failure state. Another definite refusal that did not commit, such as a `4xx` other than `409`, also moves the job `generating` → `failed` in the same way (SD-HB-11).

Deadline timing: the 20-minute job deadline is counted from when the job was queued. It applies to a job that has not yet passed its output checks. A job still `queued`, or still `generating` without having passed its output checks, at that moment moves to `failed` (SD-JOB-03). A `generating` job whose outputs have passed is waiting on settle, and only a definite settle answer decides it (SD-HB-11). The 20-minute deadline is 10 minutes shorter than the 30-minute hold TTL, so when the `allowed` answer arrives promptly the hold is still open when the deadline passes. No retry limit is set for `hold` (SD-HB-04): when `hold` retries after a timeout delay the `allowed` answer by 10 minutes or more, the hold can expire before or at the job deadline. In that case the release at the deadline answers `409` and the unit is already back by the TTL (SD-HB-06).

---

## Claim blocks

IDs are stable and never reused. Every claim is `current`. Ian locked the six v1 decisions on Dec 19, 2026, and each claim names its decision in `From` where one applies. Design is locked in `docs/design/buyer-experience.md` (pass 10, 2026-12-29). Every claim's `Points to` names the pass 10 section, line, control, state, copy, token or screen file that carries it, and names what the design doc does not cover. Line numbers are in `docs/design/buyer-experience.md` at `923f5d9`. There are 36 claim blocks.

Hummingbird stand-in: an integration claim whose Verify line says `double allowed: yes` may use a stand-in for the Hummingbird Usage API only while SD-HB-12 passes for that stand-in. No claim requires every check to call live Hummingbird.

### SD-HB-01: The use code is read on the server and never exposed
- **Rule**: Stunt Double reads `hb_use` from the buyer's request on the server. A missing, empty, or longer-than-256-character `hb_use` is refused before any Usage API call. The code never appears in page HTML, logs, analytics, redirects, or any later URL, and the address shown after load no longer contains it.
- **Pass**: A buyer opens the use link with a valid code. The upload page loads, and the resulting address and HTML contain no `hb_use` value.
- **Reject**: `hb_use` is absent, empty, or 257 characters. The request is refused and the Usage API is not called. Any log line, HTML, or redirect that contains the code fails.
- **Verify**: integration, UI | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `01-missing-link` (line 114: top pill "Link not recognised", copy "This link is missing its use code.", **Back to your purchase**), §8 **Back to your purchase (D2)** (lines 255–260); `docs/design/phone/phone-01-missing-link.png`, `docs/design/desktop/desktop-01-missing-link.png`. Not in the design doc: reading `hb_use` on the server, the 256-character limit, an empty code, removing the code from the address, and the rule that it never appears in page HTML, logs, analytics or redirects.
- **From**: Hummingbird spec security rule for `hb_use`; `ac-109`
- **Status**: current

### SD-HB-02: Opening the page does not spend or hold a use
- **Rule**: Loading the upload page, and reloading it before an upload is submitted, makes no `hold`, `settle`, or `release` call.
- **Pass**: A buyer opens and reloads the use link three times without submitting. Zero Usage API calls are made.
- **Reject**: Any `hold`, `settle`, or `release` call before a valid upload is submitted fails.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `02-upload-empty`, `-filled`, `-hk-zine` (line 116), §4.1 face banner copy "Your use wasn't spent." (lines 148–150) and the bullet that file-type, too-large and unreadable banners do not say it (lines 156–158), §8 copy kept verbatim: upload bottom line "We check your photos first. Your use is only held once they pass." (lines 265–266); `docs/design/phone/phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `docs/design/desktop/desktop-02-upload-empty.png`, `desktop-02-upload.png`, `desktop-02-upload-hk-zine.png`. Not in the design doc: reloads before a submit, and the rule that opening or reloading makes no `hold`, `settle` or `release` call.
- **From**: Check photos before spending a use (todo item 2); OD-2
- **Status**: current

### SD-HB-03: One unit is held only after inputs pass
- **Rule**: When a submitted upload passes every input check in SD-IN-01 to SD-IN-04, Stunt Double calls `hold` with `units: 1` and the configured `operation`, before any generation starts. Generation starts only when the answer is `decision: "allowed"` with a `hold_id`.
- **Pass**: A valid upload with a valid code. Exactly one `hold` with `units: 1` and the configured `operation` is made, its answer is `allowed` with a `hold_id`, and the job enters `queued`.
- **Reject**: Generation starts without an `allowed` hold, a `hold` uses an operation other than the configured one, or a hold is made for an upload that failed an input check.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `02b-checking` (line 118) and `04-queued` (line 119: top pill "In line", steps, step 2 current), §8 copy kept verbatim for checking and queued text (line 262), upload fine print (lines 265–266); queued copy "Your photos passed and your use is held." on `docs/design/phone/phone-04-queued.png`, `docs/design/desktop/desktop-04-queued.png` (source `docs/design/source/pass10/pages.py` `progress('queued')`); also `docs/design/phone/phone-02b-checking.png`, `docs/design/desktop/desktop-02b-checking.png`. Not in the design doc: the `hold` call, `units: 1`, the configured `operation`, the `allowed` decision, and that `queued` is entered only on an `allowed` hold.
- **From**: Hummingbird metering model (`meter-hold`); OD-2
- **Status**: current

### SD-HB-04: A refused or failed hold starts no job
- **Rule**: When `hold` answers a definite non-`allowed` answer such as `denied`, `403`, or another `4xx`, no job is created, no generation runs, and the buyer sees that the use cannot be used, with a way back to the Hummingbird purchase page. When `hold` times out, has a transport error, or gets a `5xx`, the outcome is unknown: Stunt Double keeps the page on `02b-checking` and retries `hold` with the same idempotency key and body (SD-HB-08) until a definite answer. A definite `allowed` answer creates the job in `queued`; a definite non-`allowed` answer shows `01b-use-unavailable` with no job. The retry runs on the server and does not depend on the page staying open. A reload or re-open of the page while the hold outcome is unknown shows `02b-checking` for that same submission (SD-JOB-02) and makes no new `hold`; a resubmit of the same upload while the outcome is unknown also makes no new `hold` and waits on the same-key retry (SD-HB-08).
- **Pass**: `hold` answers `denied`. No job exists, and the page shows the use-unavailable message with a **Back to your purchase** link to the configured Hummingbird offer page that opens in the same tab. Separately, `hold` times out, and a retry with the same idempotency key and body answers `allowed`. One hold is recorded and one job exists in `queued`. Separately, the buyer reloads the page while the hold outcome is unknown. The page shows `02b-checking` again, no new `hold` is made, and when the same-key retry answers `allowed`, one hold is recorded and one job exists in `queued`.
- **Reject**: A job is created or generation runs after a definite answer other than `allowed`; a timeout, transport error, or `5xx` on `hold` is treated as a final refusal with no retry; or a retry `hold` after a timeout uses a different idempotency key or body; or a reload or resubmit while the hold outcome is unknown makes a new `hold`; or a refused-use page has no **Back to your purchase** link, does not point to the configured Hummingbird offer page, or opens it in another tab.
- **Verify**: integration, UI | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `01b-use-unavailable` (line 115: top pill "Use unavailable", "This use can't be used.", **Back to your purchase**), §8 **Back to your purchase (D2)** (lines 255–260), §8 **Failed (D3)** final sentence (lines 253–254: a refused new hold shows `01b-use-unavailable`), §2.1 primary `.go` (line 48), §5 primary `.go` control states (lines 168–175); `docs/design/phone/phone-01b-use-unavailable.png`, `docs/design/desktop/desktop-01b-use-unavailable.png`. Not in the design doc: the `denied`, `403`, error, timeout and transport-error cases, and the no-job/no-generation rule; the design draws one screen for all refused uses. The checking page shown while the hold outcome is unknown is `02b-checking` (design §4, line 118).
- **From**: Hummingbird guide: treat every non-`allowed` answer as refusal; Hummingbird hold idempotency. Treating a timeout, transport error, or `5xx` as an unknown outcome that retries the same key, rather than a final refusal, is a spec choice made for consistency with SD-HB-11.
- **Status**: current

### SD-HB-05: A ready issue settles exactly one unit
- **Rule**: When a job's outputs pass the output checks, Stunt Double settles that job's hold once, with `actual_units: 1`; any retry of that settle uses the same idempotency key and body under SD-HB-11. The job moves to `ready` only after that settle succeeds. After `ready`, the unit stays spent even if the buyer never downloads the issue.
- **Pass**: A job finishes with all outputs passing. One settle with `actual_units: 1` is recorded for its hold. A `ready` job is never downloaded; no `release` is called and the unit stays spent.
- **Reject**: A job is `ready` with its hold unsettled, settled twice with different keys, or settled with a value other than 1. A `release` is called, or the unit is returned, for a job that reached `ready`.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `07-ready` (line 122), §6 Ready hierarchy (lines 188–204: "Deleted 1 hour after your issue is ready, even if you never download it.", "Saving doesn't delete anything. You can come back and download again within the hour."), §7.1 (lines 208–212), §7.2 (lines 214–229); `docs/design/phone/phone-07-ready.png`, `docs/design/desktop/desktop-07-ready.png`. Not in the design doc: the `settle` call, `actual_units: 1`, the job's one settle idempotency key, `ready` gated on settle success, and the unit staying spent when nothing is downloaded.
- **From**: Hummingbird `meter-settle`; OD-2
- **Status**: current

### SD-HB-06: A job that fails before ready returns the use
- **Rule**: When a job enters `failed` before `ready`, Stunt Double calls `release` for that job's hold. Every release call for a job, including every retry, uses that job's one release idempotency key and the same body. Hummingbird looks up the release idempotency key before it checks the hold's state, and a same-key retry of a successful release returns the saved success. So a lost successful release is confirmed by that saved success, not by a `409`.
  A release `409` means the hold is no longer open. Its message can be `hold has expired` or `hold is not open`, and `hold is not open` covers both a hold that was already released and a hold that was already settled. The `409` body is therefore not a reliable way to tell that the unit was returned from that the unit was spent, and a release `409` is not by itself treated as the unit being returned.
  A job enters `failed` after settle only on a definite non-success of that job's one settle key (SD-HB-11), so that key has no saved settle success, and this job did not settle the hold. In that case, a release `409` means the hold was already closed by expiry, and the unit is already back; an earlier successful release would not answer `409`, because its same-key retry returns the saved success. If a release `409` happened because the hold was settled, the unit would be spent, and that `409` must not be treated as the unit being returned. While a settle outcome is unknown, the job stays `generating` and does not call `release` (SD-HB-11).
  A job that fails before any settle, such as on a generation error or at the 20-minute deadline before its outputs pass, has not settled its hold. Its release either succeeds, or answers `409` because the hold expired, and the unit is back.
  A release outcome is unknown when the call times out, has a transport error, or gets a `5xx`, because the release may have committed and the answer been lost. While the outcome is unknown, the job stays `failed`, and Stunt Double keeps retrying release with that job's one release idempotency key and the same body until Hummingbird gives a definite answer. A same-key retry returns the saved success if the release committed. A `409` on that retry means the release did not commit and the hold has since closed by expiry, so the unit is back by the TTL. Either way the unit is back. No release retry interval or maximum retry count is set.
- **Pass**: Generation fails after the hold. One `release` is made for that hold, and the buyer's unit is back. Separately, a job moves to `failed` after a definite settle `409` on its one settle key, and its release answers `409` with `hold has expired` or `hold is not open`. The unit is already back, because that settle key has no saved success and this job did not settle the hold. Separately, a release succeeds but its answer is lost, and the retry with that job's one release key and the same body returns the saved success. The release is confirmed by that saved success, and the unit is back once. Separately, a release times out while its outcome is unknown. The job stays `failed`, and Stunt Double retries release with the same key and body; a later same-key retry returns the saved success or answers `409` after the hold expired, and the unit is back once.
- **Reject**: A failed job whose hold is still open is left unsettled and unreleased, or a failed job is settled. A release `409` is treated as the unit being returned when the hold was settled. A job calls `release` while its settle outcome is still unknown. A release retry for a job uses a different idempotency key, so a lost successful release comes back as a `409` instead of the saved success. A release timeout, transport error, or `5xx` is treated as a final answer with no retry.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `08-failed` (line 123: top pill "Not finished", state failed, **Try again** → D3), §8 **Failed (D3)** (lines 251–254), §8 copy kept verbatim for failed text (line 262); failed copy "Your use was returned..." on `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`. Not in the design doc: the `release` call, the job's one release idempotency key, its retry body, unknown release outcomes, and the `409` rules.
- **From**: Hummingbird `meter-release` and rollback rule "Hold made, operation fails"; OD-2; Vera's third review, Dec 20, 2026 (release `409` when the hold was already settled)
- **Status**: current

### SD-HB-07: The hold lives longer than the job
- **Rule**: The hold uses `ttl_seconds: 1800` (30 minutes), and the job deadline is 20 minutes, counted from when the job is queued. When the `allowed` answer arrives less than 10 minutes after the first `hold` call, the hold is still open when the job reaches its deadline and the job's release succeeds. No retry limit is set for `hold` (SD-HB-04). When `hold` retries after a timeout delay the `allowed` answer by 10 minutes or more, the hold can expire before or at the job deadline; the release at the deadline then answers `409` and the unit is already back by the TTL (SD-HB-06).
- **Pass**: A `hold` request carries `ttl_seconds: 1800`, and its `allowed` answer arrives less than 10 minutes after the first `hold` call. The job reaches the 20-minute deadline, its hold is still open, and the release succeeds. Separately, `hold` retries after a timeout delay the `allowed` answer by 10 minutes or more, the hold expires before or at the 20-minute deadline, and the release at the deadline answers `409`; the unit is already back by the TTL.
- **Reject**: A `hold` request with `ttl_seconds` other than 1800.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: Not in the design doc: the design shows no 30-minute hold TTL and no 20-minute job deadline. The only timer in the design is the 1-hour expiry timer (§6 timer card, lines 203–204; §7.3, lines 231–237; `docs/design/phone/phone-07-ready.png`, `phone-12-timer-last-minute.png`, `docs/design/desktop/desktop-12-timer-last-minute.png`).
- **From**: OD-3; Hummingbird hold TTL limit of 3600 s
- **Status**: current

### SD-HB-08: Repeats map to the same job
- **Rule**: For one use code, at most one job is `queued`, `generating`, or `ready` at a time. A repeated submit, a refresh, or reopening the use link while such a job exists returns that job and makes no new hold. A retry hold after a timeout reuses the same idempotency key and body. While a hold outcome is unknown, a reload or a resubmit of the same upload makes no new hold and waits on the same-key retry (SD-HB-04).
- **Pass**: The buyer submits, refreshes, and submits again while the job is `generating`. One job exists and one hold was made. Separately, the buyer reloads and resubmits while a hold outcome is unknown. No job exists yet, and no new hold is made. When the same-key retry answers `allowed`, one hold is recorded and one job exists in `queued`.
- **Reject**: Two holds or two jobs for the same code while one job is active, or a new hold on a reload or resubmit while a hold outcome is unknown.
- **Verify**: integration, E2E | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `06-repeat-same-job` (line 121: top pill "Making it", as generating plus the "This is the issue you already started…" banner), §4 `05-generating` (line 120), §8 copy kept verbatim for repeat-same-job text and the in-progress bottom line "You can close this page. Come back with the same link, or refresh. You'll see this same issue, not a new one." (lines 262, 266–267); `docs/design/phone/phone-06-repeat-same-job.png`, `docs/design/desktop/desktop-06-repeat-same-job.png`, `docs/design/phone/phone-05-generating.png`, `docs/design/desktop/desktop-05-generating.png`. Not in the design doc: one active job per use code, no new `hold` on a repeat, and reuse of the hold idempotency key and body.
- **From**: Hummingbird hold idempotency; "one hold per buyer session"
- **Status**: current

### SD-HB-09: After a failure the same use can try again
- **Rule**: When a job is `failed` and its unit was returned, the same use code may start a new job by submitting again, which makes a new hold with a new idempotency key. This holds after each failed job, for as long as Hummingbird allows a new hold. While a failed job's release outcome is still unknown (SD-HB-06), a resubmit of that use code makes no new hold and starts no new job; it waits on the same-key release retry until Hummingbird gives a definite answer, and only then may the same use code start a new job with a new hold and a new idempotency key.
- **Pass**: A job fails and is released. The buyer submits again with the same code. A new job is queued. Separately, the buyer resubmits while a failed job's release outcome is unknown; no new hold is made and no new job starts, and after the same-key release retry returns a definite answer the same use code can submit again and queue a new job.
- **Reject**: The buyer is refused after a released failure while the entitlement still has the unit; or a new hold or new job starts while a failed job's release outcome is unknown.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §1 D3 (line 20: retry after each failure for as long as Hummingbird allows a new hold; a refused hold lands on `use-unavailable`), §4 `08-failed` (line 123), §8 **Failed (D3)** (lines 251–254), §4 `01b-use-unavailable` (line 115); `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`, `docs/design/phone/phone-01b-use-unavailable.png`, `docs/design/desktop/desktop-01b-use-unavailable.png`. Not in the design doc: the new `hold` call and the new hold idempotency key; the wait for a definite release answer before the next hold is a spec choice following SD-HB-06's same-key retry pattern.
- **From**: Follows SD-HB-06 (same-key release retry; no new hold while the release outcome is unknown); OD-2
- **Status**: current

### SD-HB-10: Availability answers Hummingbird
- **Rule**: `POST /v1/availability` on Stunt Double accepts the platform's `X-Hummingbird-Mode` and `X-Hummingbird-Params` headers and answers `200` with a Hummingbird availability body for that mode and those params, as defined by the Hummingbird Usage API availability contract.
- **Pass**: The platform probes availability. The answer is `200` with a valid body.
- **Reject**: Any answer other than `200`, a timeout, or a body Hummingbird rejects, which shows the offer unavailable.
- **Verify**: integration | oracle: assertion | double allowed: n/a
- **Points to**: Not in the design doc: `POST /v1/availability` and the `X-Hummingbird-Mode` and `X-Hummingbird-Params` headers are server-side; the design has no screen, control, state or copy for them.
- **From**: Hummingbird `POST /v1/availability` contract
- **Status**: current

### SD-HB-11: Only a definite settle non-success fails a job waiting on settle
- **Rule**: Every settle call for a job, including every retry, uses that job's one settle idempotency key and the same body, and Stunt Double never settles the same hold with a different key. Hummingbird checks a repeated key before it checks the hold's state, and returns the saved success of the earlier successful settle with that key and body. So a same-key retry of a settle that succeeded answers success, not `409`.
  A settle outcome is unknown when the call times out, has a transport error, or gets a `5xx`, because the settle may have committed and the answer been lost. While the outcome is unknown, the job stays `generating`, its files are kept, the buyer still sees the generating screen (`05-generating`), and Stunt Double keeps retrying settle with that job's one settle idempotency key and the same body until Hummingbird gives a definite answer. It does not move to `failed`, and it does not call `release`, because the hold may already be settled.
  A definite success, including the saved success returned to a same-key retry, moves the job from `generating` to `ready`.
  A definite `409` on settle, with that job's one settle key and the same body, means this key has no saved success, so this job's settle did not settle the hold. The job then moves from `generating` to `failed`, its files are deleted under SD-PRIV-03, and the buyer sees the failure state. Another definite refusal that did not commit, such as a `4xx` other than `409`, also moves the job from `generating` to `failed` in the same way. A `5xx` is not a definite failure.
  When the job moves to `failed` after settle and its hold is still open, Stunt Double releases the hold under SD-HB-06 so the unit is returned. When the hold is no longer open, a release with that job's one release key answers `409` unless an earlier release with that key already succeeded, and SD-HB-06 says how that answer is read.
  The 20-minute job deadline does not decide a `generating` job whose outputs have passed. That job is waiting on settle, and only a definite settle answer decides it.
- **Pass**: Outputs pass, and settle answers `409` because the hold expired. The job moves to `failed`, its files are deleted, the buyer sees the failure state, and the unit is back through the TTL. Separately, outputs pass, the first settle succeeds but its answer is lost and the call times out, and the retry with the same idempotency key returns the saved success. The job moves to `ready`, and the hold is settled once. Separately, outputs pass, the first settle succeeds but its answer is lost, the same-key retry also times out, later same-key retries continue, and a later same-key retry returns the saved success. The job stays `generating` with its files kept while the outcome is unknown, then moves to `ready`, and the hold is settled once. Separately, a job's outputs pass before 20 minutes and its settle outcome is still unknown when the 20-minute deadline passes. The job stays `generating`, keeps its files, and does not call `release`; a later same-key settle retry returns the saved success and the job moves to `ready`.
- **Reject**: A job becomes `ready` without a definite settle success, such as after a settle that answered `409`; a job moves to `failed`, or releases its hold, only because a same-key settle retry timed out or otherwise left the outcome unknown, including a timeout, a transport error, or a `5xx`; a failed job whose hold is still open is left unreleased; a job sends a settle for its hold with a different idempotency key; or a job whose timed-out settle is later confirmed by a same-key retry is moved to `failed`; or a `generating` job whose outputs passed moves to `failed` only because the 20-minute deadline passed.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `05-generating` (line 120) and `08-failed` (line 123), §8 **Failed (D3)** (lines 251–254), §8 copy kept verbatim for generating and failed text (line 262); `docs/design/phone/phone-05-generating.png`, `docs/design/desktop/desktop-05-generating.png`, `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`. Not in the design doc: settle idempotency, definite versus unknown settle outcomes, `409`, settle retries, and the deadline not deciding a job waiting on settle.
- **From**: Vera's review, Dec 19, 2026 (no state defined when settle fails); Vera's third review, Dec 20, 2026 (a second same-key settle timeout failed a job whose hold was already settled); Hummingbird rollback rule "Settle fails: retry with the same idempotency key"
- **Status**: current

### SD-HB-12: The Hummingbird stand-in matches the real Usage API
- **Rule**: Any stand-in for the Hummingbird Usage API used by an integration check matches the real Usage API for `hold`, `settle`, and `release`. For the same requests, it gives the same outcome as the real API for: `hold` answering `allowed`; `hold` answering `denied`; `hold` with an invalid secret answering `403`; `settle` with `actual_units: 1` succeeding on an open hold; `settle` or `release` on an expired or closed hold answering `409`; `release` on an open hold returning the unit; and a repeated call with the same idempotency key and body returning the saved answer.
- **Pass**: The same set of hold, settle, and release requests is sent to the stand-in and to the real Usage API in a sandbox or test setup. Every outcome listed in the rule is the same on both.
- **Reject**: Any listed outcome differs between the stand-in and the real Usage API. An integration claim that used that stand-in is then `not_run`, not a pass.
- **Verify**: integration | oracle: differential | double allowed: no
- **Points to**: Not in the design doc: the design shows no API calls or Usage API contract; this claim compares a stand-in with the real Hummingbird Usage API.
- **From**: Vera's review, Dec 19, 2026 (doubles allowed with no contract check)
- **Status**: current

### SD-HB-13: Resubmitting after expiry starts no new job
- **Rule**: When the same use code is submitted again after its job became `expired` or `deleted`, and that job's unit was settled, no new job starts and no new `hold` is made. The resubmit answers with the expired-resubmit page (`10-expired-resubmit`), which tells the buyer the issue is no longer available and returns no file. Requests for the job's files answer `410 Gone` under SD-PRIV-04. To refuse the resubmit after `deleted`, Stunt Double keeps the minimal settled marker allowed by SD-NG-02.
- **Pass**: A job reaches `ready` and is settled, then expires 1 hour later. The buyer submits again with the same use code. No job is created, no `hold` is made, and the page shows the expired-resubmit screen (`10-expired-resubmit`: top pill "Expired", the "use is spent" banner). A request for the job's PDF answers `410 Gone` (SD-PRIV-04).
- **Reject**: A new job is created, or a new `hold` is made, for a use code whose settled job has expired; a resubmit after expiry returns a file or shows any page other than `10-expired-resubmit`; or a request for an expired or deleted job's file answers other than `410 Gone` (SD-PRIV-04).
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `10-expired-resubmit` (line 125: top pill "Expired", the "use is spent" banner) and `09-expired` (line 124), §8 copy kept verbatim for expired and resubmit-after-expiry text (line 262), §7.4 (lines 243–245: the `410 Gone` download path to `11-download-expired`, line 126); `docs/design/phone/phone-10-expired-resubmit.png`, `docs/design/desktop/desktop-10-expired-resubmit.png`, `docs/design/phone/phone-09-expired.png`, `docs/design/desktop/desktop-09-expired.png`, `docs/design/phone/phone-11-download-expired.png`, `docs/design/desktop/desktop-11-download-expired.png`. Not in the design doc: the server rule that a resubmit starts no new job and makes no new `hold`, the resubmit answer (`10-expired-resubmit`), and `410 Gone` on the file requests (the design shows the screen for a 410 download). The resubmit answer is the `10-expired-resubmit` page itself; no HTTP status is pinned for it. `410 Gone` belongs to the file requests under SD-PRIV-04.
- **From**: Vera's review, Dec 19, 2026 (resubmitting after expiry unspecified); OD-2 (after `ready` the use stays spent)
- **Status**: current

### SD-IN-01: One to three selfies
- **Rule**: A submission has 1, 2, or 3 image files. Each file is JPEG, PNG, or WebP, and no larger than 10 MB, where 10 MB means 10,485,760 bytes.
- **Pass**: One JPEG selfie within the limit is accepted. Two JPEG selfies within the limit are accepted. Three PNG selfies within the limit are accepted. A PNG selfie and a WebP selfie within the limit are accepted. A file of exactly 10,485,760 bytes is accepted.
- **Reject**: Zero files, four files, a PDF file, or a file of 10,485,761 bytes is refused with a message naming the problem, and no hold is made.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §1 D5 (line 22: 1–3 photos; Photo 1 has **Replace cover photo** only, never Remove), §4.1 banner table (lines 151–154: over 10,485,760 bytes, not an image, no photo) and zero-photo rule (lines 156–161), §8 copy kept verbatim: helper line "One face per photo, just you. JPEG, PNG or WebP, up to 10 MB each." (lines 264–265); upload intro "Add 1–3 selfies." and slots Photo 1 / Add photo 2 / Add photo 3 on `docs/design/phone/phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-14-no-photo.png`, `phone-15-photo-too-large.png`, `phone-16-photo-wrong-type.png`, `docs/design/desktop/desktop-02-upload-empty.png`, `desktop-14-no-photo.png`. Not in the design doc: the server refusal and no-hold rule for zero files or a fourth file, and the exact boundary that accepts 10,485,760 bytes and refuses 10,485,761 (the design gives the 10,485,760-byte too-large threshold at line 151).
- **From**: Todo item 2 (1–3 selfies); OD-6
- **Status**: current

### SD-IN-02: A bad photo is rejected before a use is held
- **Rule**: Each selfie is checked before any hold. A file that cannot be decoded, has no detectable face, or has more than one face is rejected. The rejection names which photo failed and makes no Usage API call.
- **Pass**: Three clear single-face selfies pass the check. A rejection names the photo that failed.
- **Reject**: A selfie with no face, a selfie with two faces, or a corrupt image is rejected with no `hold`, or the rejection does not name which photo failed.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4.1 banners (lines 140–161): rows "More than one face" (line 148), "No face" (line 149), "Any check failure on photo 1" (line 150), "Cannot be opened" (line 153), "No photo" (line 154); bullets that face banners appear after the check (SD-IN-02) and that only one banner shows at a time (lines 159–160); §4 `03-rejected` (line 117) and `02b-checking` (line 118); `docs/design/phone/phone-03-rejected.png`, `docs/design/desktop/desktop-03-rejected.png`, `docs/design/phone/phone-02b-checking.png`, `docs/design/desktop/desktop-02b-checking.png`, `docs/design/phone/phone-17-photo-unreadable.png`, `docs/design/phone/phone-18-photo1-no-face.png`. Not in the design doc: the rule that a rejected photo makes no Usage API call (the copy says "Your use wasn't spent.") and that checks run before any hold.
- **From**: OD-6 (single-face only); todo item 2
- **Status**: current

### SD-IN-03: Style and layout must be in the v1 catalog
- **Rule**: The buyer picks one layout and one style pack on the Stunt Double page, reached through one Hummingbird offer. The v1 catalog has exactly 2 layouts, High-Fashion Gloss and Indie Film Zine, and exactly 3 style packs, K-Pop Star for a Day, 90s Hong Kong Cinema, and Paris Fashion Week. A submission names one layout and one style pack from that catalog. A missing or unknown value is refused before any hold.
- **Pass**: A known layout and a known style pack are accepted. The Stunt Double page offers exactly 2 layouts, High-Fashion Gloss and Indie Film Zine, and exactly 3 style packs, K-Pop Star for a Day, 90s Hong Kong Cinema, and Paris Fashion Week, and the service is reached from exactly one Hummingbird offer.
- **Reject**: A missing or unknown layout id or style id is refused with no `hold`. A served catalog with a layout other than High-Fashion Gloss or Indie Film Zine, or a style pack other than K-Pop Star for a Day, 90s Hong Kong Cinema, or Paris Fashion Week, fails. More than one Hummingbird offer that leads to this service fails.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §1 D5 (line 22: locked look names K-Pop Star for a Day, 90s Hong Kong Cinema, Paris Fashion Week; layout names High-Fashion Gloss, Indie Film Zine), §4 `02-upload-empty`, `-filled`, `-hk-zine` (line 116: check badge on the chosen card), §5 Selected card state (line 175: 2 px ring `#8a1c46` + check badge) and selected look and layout bullet (lines 177–179: 24 px `--accent` disc with a white check mark, `radiogroup`/`radio` with `aria-checked`), §2.1 `--accent` (line 39); upload screens `docs/design/phone/phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `docs/design/desktop/desktop-02-upload-empty.png`, `desktop-02-upload.png`, `desktop-02-upload-hk-zine.png` (3 looks and 2 layouts shown). Not in the design doc: the catalog-size rule (exactly 2 layouts and 3 style packs), the one-Hummingbird-offer rule, and refusal of a missing or unknown layout or style id before any hold.
- **From**: OD-1; OD-4
- **Status**: current

### SD-IN-04: Optional text is length-limited and rendered as text
- **Rule**: The storyline and the name are optional. The name is at most 40 characters, and the storyline is at most 300 characters. Text over its limit is refused before any hold. Accepted text is placed into the template as text, never as HTML or template code.
- **Pass**: A name of 40 characters and a storyline of 300 characters are accepted and appear in the issue as written. A name containing `<b>` or `{{x}}` appears literally and does not change the page markup.
- **Reject**: A name of 41 characters or a storyline of 301 characters is refused with no `hold`. Accepted buyer text is interpreted as HTML or template code instead of appearing literally.
- **Verify**: unit, integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §8 copy kept verbatim: story card labels "Name on the cover", "Storyline or occasion", "3 of 40", "72 of 300", "Optional", placeholders "Add a name" / "An occasion or a short story, if you like" (lines 262–264); §2.2 Input text and Counters (lines 71–72); §2.1 Input fill (line 47); upload screens showing "Optional", 0 of 40 / 0 of 300 and 3 of 40 / 72 of 300: `docs/design/phone/phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `phone-03-rejected.png`, `docs/design/desktop/desktop-02-upload-empty.png`, `desktop-02-upload.png`, `desktop-02-upload-hk-zine.png`. Not in the design doc: refusal of text over 40 or 300 characters before any hold, and the rule that accepted text is placed in the template as text, never as HTML or template code.
- **From**: Product direction (optional storyline or occasion); OD-6
- **Status**: current

### SD-JOB-01: States move only along allowed paths
- **Rule**: A job's state is one of `queued`, `generating`, `ready`, `failed`, `expired`, `deleted`, and changes only along the allowed moves in the job states table; `queued` → `failed` and `generating` → `failed` are allowed moves in that table. A submission is `checking` before a job exists: it moves to `queued` only when `hold` answers `allowed`, returns to the upload page when an input is rejected, and ends with no job when `hold` is refused (SD-HB-04). A temporary check copy made during `checking` is deleted when the check ends, before the job's uploads are stored in `queued`.
- **Pass**: A normal submission moves `checking` → `queued`, then the job moves `queued` → `generating` → `ready` → `expired` → `deleted`. A refused hold leaves `checking` with no job. Downloading the PDF or JPEGs while `ready` leaves the job `ready`. A job still `queued` at the 20-minute deadline moves `queued` → `failed`.
- **Reject**: Any move not in the table, such as `failed` → `ready` or `deleted` → `ready`, or a download that moves a `ready` job to another state. A job exists or generation runs after a refused hold, or a temporary check copy still exists after the check ends.
- **Verify**: unit, integration | oracle: property | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 screens and states table (lines 110–130: buyer-facing plain words, spec states internal; `02b-checking` checking, `04-queued` queued, `05-generating` generating, `07-ready` ready, `08-failed` failed, `09-expired` expired/deleted, `03-rejected` checking → back to upload), §7.2 line 229 and §6 line 198 (saving deletes nothing and does not change the expiry time), §7.3 lines 236–237 (timer zero switches the open page to `09-expired`); screens for each state under `docs/design/phone/` and `docs/design/desktop/`. Not in the design doc: the allowed-moves table, `failed` → `deleted`, `expired` → `deleted`, and that a download never changes state (the design says only that saving does not delete or change expiry). The `checking` row is pre-job: no job exists until `hold` answers `allowed`.
- **From**: Job lifecycle needed for verification
- **Status**: current

### SD-JOB-02: Status can be read again after refresh or disconnect
- **Rule**: The job status can be read by the buyer's browser after a refresh or reconnect, without the `hb_use` code in the address, and returns the job's current state.
- **Pass**: The buyer refreshes during `generating`. The page shows the generating screen (`05-generating`) for the same job.
- **Reject**: A refresh starts a new job, loses the job, or needs the code in the address.
- **Verify**: E2E, UI | oracle: assertion | double allowed: n/a
- **Points to**: `docs/design/buyer-experience.md` §4 `06-repeat-same-job` (line 121) and `05-generating` (line 120), §8 copy kept verbatim for the in-progress bottom line "You can close this page. Come back with the same link, or refresh. You'll see this same issue, not a new one." (lines 266–267) and repeat-same-job text (line 262), §7.3 line 232 (timer counts from server time, not the device clock); `docs/design/phone/phone-05-generating.png`, `phone-06-repeat-same-job.png`, `docs/design/desktop/desktop-05-generating.png`, `desktop-06-repeat-same-job.png`. Not in the design doc: reading job status without the `hb_use` code in the address, and the reconnection or status-read path.
- **From**: Buyer flow (progress while generating)
- **Status**: current

### SD-JOB-03: A job past its deadline fails
- **Rule**: A job still `queued`, or still `generating` without having passed its output checks, 20 minutes after it was queued moves to `failed`, by the allowed move `queued` → `failed` or `generating` → `failed`. It then releases its hold under SD-HB-06 and its files are deleted under SD-PRIV-03.
- **Pass**: A job stuck in `generating` without having passed its output checks, past the deadline, becomes `failed`, and its hold is released. A job still `queued` 20 minutes after it was queued becomes `failed`, and its hold is released. Separately, a job whose outputs pass before the deadline stays `generating` at the 20-minute deadline while its settle outcome is unknown, and is not failed by the deadline; it moves to `ready` when a same-key settle retry returns the saved success.
- **Reject**: A job that has not passed its output checks stays `queued` or `generating` after the deadline, or a `generating` job whose outputs passed before the deadline moves to `failed` only because the deadline passed.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `08-failed` (line 123), §8 **Failed (D3)** (lines 251–254); failed copy on `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`. Not in the design doc: the 20-minute job deadline, the `queued` → `failed` and `generating` → `failed` moves at the deadline, the `release` call, and deletion of the job's files.
- **From**: OD-3 (20-minute job deadline)
- **Status**: current

### SD-JOB-04: A failed job shows an error and a retry
- **Rule**: When a job is `failed`, the page shows the error state and a retry control. **Try again** returns to the upload page in its empty state with the photos cleared and the look, layout, name, and story kept, and makes no `hold` until the buyer submits again. It never shows download links.
- **Pass**: Generation fails. The error state and retry control are shown, and no download link is shown. Tapping **Try again** shows the upload page with no photos, the same look, layout, name, and story, and no new `hold`.
- **Reject**: A failed job shows a download link, or shows the progress state; or **Try again** keeps a photo, loses the look, layout, name, or story, or makes a `hold` before the buyer submits.
- **Verify**: UI | oracle: assertion | double allowed: n/a
- **Points to**: `docs/design/buyer-experience.md` §4 `08-failed` (line 123: top pill "Not finished", state failed, **Try again** → D3), §8 **Failed (D3)** (lines 251–254: **Try again** is full-width primary `.go`; tapping returns to the upload page empty with look, layout, name and story kept and photos cleared), §1 D3 (line 20), §2.1 primary `.go` (line 48), §5 primary `.go` control states (lines 168–175); `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`. The design shows no download link or download control on `08-failed`, but does not state the no-download-links rule.
- **From**: Buyer flow states
- **Status**: current

### SD-OUT-01: A ready job has one valid PDF
- **Rule**: A `ready` job has exactly one PDF file, named `stunt-double-issue.pdf`. It opens as a PDF, has at least one page, and is larger than 0 bytes. It has exactly 8 pages.
- **Pass**: A ready job has one PDF named `stunt-double-issue.pdf`, with 8 pages.
- **Reject**: No PDF, more than one PDF, a file that is not a PDF, a 0-byte PDF, a PDF with a name other than `stunt-double-issue.pdf`, or a page count other than 8.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `07-ready` (line 122), §6 Ready hierarchy (lines 188–204: **Download the PDF**, fine print "The PDF is the whole issue in one file."), §7.1 Files and names (lines 208–212: the job's 8-page PDF, file name `stunt-double-issue.pdf`), §7.4 (lines 239–242: PDF download busy label "Preparing the PDF…"); `docs/design/phone/phone-07-ready.png`, `docs/design/desktop/desktop-07-ready.png`, `docs/design/phone/phone-13-save-all-busy.png`. Not in the design doc: that the PDF opens as a PDF, has at least one page, and is larger than 0 bytes; the 8-page count is at line 209.
- **From**: OD-4
- **Status**: current

### SD-OUT-02: A ready job has the layout's 4:5 JPEGs
- **Rule**: A `ready` job has exactly 8 JPEG files, named `stunt-double-page-1.jpg` through `stunt-double-page-8.jpg`, with page 1 the cover. Each file is a valid JPEG, larger than 0 bytes, and exactly 1080 × 1350 pixels.
- **Pass**: A ready job produces 8 JPEGs named `stunt-double-page-1.jpg` through `stunt-double-page-8.jpg`, each 1080 × 1350.
- **Reject**: A count other than 8, a file name other than `stunt-double-page-1.jpg` through `stunt-double-page-8.jpg`, a non-JPEG file, a 0-byte file, or any image that is not 1080 × 1350.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §7.1 Files and names (lines 208–212: the 8 images are the job's 8 JPEGs at 1080×1350; `stunt-double-page-1.jpg` … `stunt-double-page-8.jpg`), §6 item 4 (lines 196–197: 8 page cards labelled Cover, Page 2 … Page 8, each with a Save pill), §7.2 (lines 214–229); `docs/design/phone/phone-07-ready.png`, `docs/design/desktop/desktop-07-ready.png`, `docs/design/phone/phone-13-save-all-busy.png`. Not in the design doc: that each file is a valid JPEG larger than 0 bytes.
- **From**: OD-4
- **Status**: current

### SD-OUT-03: No unrendered template markers or empty text slots
- **Rule**: The rendered issue contains no template marker such as `{{`, `}}`, `{% `, or `undefined` in template or generated text, and every text slot the layout marks as required has text. Buyer-entered text is placed literally under SD-IN-04 and is not a template marker.
- **Pass**: A ready issue's template and generated text contains none of those markers, and every required slot is filled. A name of `{{x}}` appears as written and is not a marker (SD-IN-04).
- **Reject**: Any template or generated text on a rendered page or in the PDF containing a template marker, or a required slot left empty.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: Not in the design doc: the design states no template-marker or required-text-slot rule. The only related visuals are the filled page previews on `07-ready` (§6 item 4, lines 196–197; `docs/design/phone/phone-07-ready.png`, `docs/design/desktop/desktop-07-ready.png`), which are sample content (§2.1 line 43). Buyer-entered text is placed literally (SD-IN-04) and is excluded from the marker check.
- **From**: Output contract needed for verification
- **Status**: current

### SD-OUT-04: The buyer's name appears when given
- **Rule**: When the buyer enters a name, the rendered cover text contains "Starring" followed by that name. When no name is entered, the cover has no empty "Starring" line.
- **Pass**: Name "Mia" is entered. The cover text contains "Starring Mia".
- **Reject**: A name was entered and the cover does not contain it, or no name was entered and "Starring" appears with nothing after it.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §8 copy kept verbatim for the story label "Name on the cover" (lines 262–263), §2.2 Input text (line 71), §2.1 Input fill (line 47); cover copy "Starring Mia" on upload and ready screens with the name field filled: `docs/design/phone/phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `phone-07-ready.png`, `docs/design/desktop/desktop-02-upload.png`, `desktop-02-upload-hk-zine.png`, `desktop-07-ready.png`; no-name cover copy "Starring you" on `docs/design/phone/phone-02-upload-empty.png`, `docs/design/desktop/desktop-02-upload-empty.png`. Not in the design doc: the "Starring <name>" text rule for the rendered cover (shown only as cover preview copy) and the no-empty-Starring-line rule; the design's empty cover reads "Starring you".
- **From**: Product direction ("Starring [Name]")
- **Status**: current

### SD-OUT-05: PDF and JPEGs download separately
- **Rule**: While a job is `ready` and not expired, the buyer can download the PDF as its own download and each of the 8 JPEGs as its own download, in any order, and can download each again. No download returns an archive: not a ZIP of the PDF and JPEGs, and not an archive of all 8 JPEGs. Every download returns only a file of that job: the PDF download returns that job's PDF named `stunt-double-issue.pdf`, and each JPEG download returns one of that job's JPEGs named `stunt-double-page-1.jpg` through `stunt-double-page-8.jpg`. **Save all 8 pages** fetches the 8 JPEGs and, where the browser can share the 8 files, opens the browser share sheet with them; otherwise it starts 8 single-file JPEG downloads in page order. It never returns an archive.
- **Pass**: A ready job 30 minutes after it became ready. The buyer downloads the PDF (`stunt-double-issue.pdf`), then each of the 8 JPEGs (`stunt-double-page-1.jpg` through `stunt-double-page-8.jpg`) one by one, then the PDF again. Each download returns one file of that job, and the 8 JPEG downloads together give all 8 JPEGs. Separately, the buyer taps **Save all 8 pages**. On a browser that can share files the share sheet opens with the 8 JPEGs; on a browser without file sharing, 8 single-file JPEG downloads start in page order. Neither path returns an archive.
- **Reject**: A download that returns an archive, including a ZIP of all 8 JPEGs, a download that returns another job's file, a download with a file name other than the locked name for that file, or a set of JPEG downloads that does not give all 8 JPEGs of the job.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §1 D1 (line 18: share sheet where supported, otherwise 8 separate downloads, never an archive), §7.1 (lines 208–212: every download is a single file response, no archive ever; file names), §7.2 (lines 214–229: **Save all 8 pages** share path and 8-download path, busy label, live-region messages), §7.4 (lines 239–247: **Download the PDF** and each **Save** pill, busy labels, error lines), §6 (lines 190–198: the two buttons, 8 Save pills, bottom note "You can come back and download again within the hour."), §2.1 primary `.go` (line 48), quiet `.go.quiet` (line 49), pill fill (line 46), §5 pill sizes (lines 180–183); `docs/design/phone/phone-07-ready.png`, `docs/design/desktop/desktop-07-ready.png`, `docs/design/phone/phone-13-save-all-busy.png`, `docs/design/phone/phone-11-download-expired.png`, `docs/design/desktop/desktop-11-download-expired.png`. Not in the design doc: the rule that every download returns only a file of that job (server-side ownership); the design names one file per Save pill only. Save all 8 pages share and download paths are claimed; busy label, timings, and live-region copy are design review only.
- **From**: OD-5
- **Status**: current

### SD-OUT-06: Output checks run before ready
- **Rule**: A job moves to `ready` only after SD-OUT-01, SD-OUT-02, SD-OUT-03, and SD-OUT-04 pass (SD-HB-05 gives the settle gate). If any of those output checks fails, the job moves to `failed`.
- **Pass**: Rendering produces a JPEG that is not 1080 × 1350. The job becomes `failed`, not `ready`.
- **Reject**: A job is `ready` while any of SD-OUT-01 to SD-OUT-04 fails, for example a cover that does not contain the name the buyer entered.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `07-ready` (line 122) and `08-failed` (line 123), §8 **Failed (D3)** (lines 251–254); `docs/design/phone/phone-07-ready.png`, `phone-08-failed.png`, `docs/design/desktop/desktop-07-ready.png`, `desktop-08-failed.png`. Not in the design doc: the output checks SD-OUT-01 to SD-OUT-04, the settle-success gate for `ready`, and what moves a job to `failed`.
- **From**: Output contract needed for verification
- **Status**: current

### SD-PRIV-01: A download does not delete files
- **Rule**: Completing a PDF or JPEG download never deletes any file of the job and never changes its expiry time. Until 1 hour after the job became `ready`, every output of the job stays available for download.
- **Pass**: The buyer downloads the PDF 5 minutes after `ready`, then the JPEGs 40 minutes after `ready`. Both downloads succeed, and all files of the job still exist.
- **Reject**: Any file of a `ready` job is deleted because a download completed, or a later download within the hour fails because an earlier download deleted files.
- **Verify**: integration, E2E | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §6 item 5 bottom note "Saving doesn't delete anything. You can come back and download again within the hour." (line 198), §7.2 final bullet "Nothing is deleted, and the expiry time does not change (SD-PRIV-01)." (line 229), §7.3 timer and §6 timer card (lines 203–204, 231–237), §7.4 (lines 239–247); `docs/design/phone/phone-07-ready.png`, `phone-12-timer-last-minute.png`, `docs/design/desktop/desktop-07-ready.png`, `desktop-12-timer-last-minute.png`. Not in the design doc: server-side file deletion and keeping every output available until 1 hour after `ready` (the design states the buyer-facing rule).
- **From**: OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-02: Every ready job expires 1 hour after ready
- **Rule**: One hour after a job became `ready`, the job moves to `expired` and every stored file of that job (uploads, PDF, JPEGs) is deleted, whether or not anything was downloaded. Cleanup runs at least every 5 minutes, so every file of the job is gone no later than 5 minutes after the expiry. After cleanup the job is `deleted`. When the expiry time passes while a page for the job is open, the page switches to `09-expired` by itself and shows no controls.
- **Pass**: A ready job whose PDF was downloaded is left until 1 hour after `ready`. It becomes `expired`, then `deleted`, and its files are gone within 5 minutes after the expiry. Separately, a page for a ready job is open when the expiry time passes; the page switches to `09-expired` by itself and shows no controls.
- **Reject**: Any file of a ready job still exists more than 5 minutes after 1 hour passed since it became `ready`; or an open page for a ready job does not switch to `09-expired` when the expiry time passes, or shows a control on `09-expired`.
- **Verify**: integration, UI | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §6 timer card "Deleted 1 hour after your issue is ready, even if you never download it." (lines 203–204), §7.3 timer (lines 231–237: countdown from the job's expiry time, "Under 1 min", at zero switches the open page to `09-expired`), §4 `09-expired` (line 124: top pill "Expired", no controls) and `10-expired-resubmit` (line 125); expired copy "It was deleted 1 hour after it was ready, along with your photos. Nothing from it is kept." on `docs/design/phone/phone-09-expired.png`, `docs/design/desktop/desktop-09-expired.png`; also `docs/design/phone/phone-07-ready.png`, `phone-10-expired-resubmit.png`, `phone-12-timer-last-minute.png`, `docs/design/desktop/desktop-07-ready.png`, `desktop-12-timer-last-minute.png`. Not in the design doc: the 5-minute cleanup bound, the `deleted` state after cleanup, and server-side deletion of the stored PDF and JPEGs.
- **From**: OD-3 (1-hour expiry); OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-03: Failed jobs leave no files
- **Rule**: When a job enters `failed`, every stored file of that job is deleted. Cleanup runs at least every 5 minutes, so every file of the job is gone no later than 5 minutes after it entered `failed`. After cleanup the job is `deleted`. This failure cleanup is separate from OD-5's "deleted by the 1-hour expiry timer only": OD-5 scopes the deletion of a ready job's downloadable files, which only the expiry timer deletes and no download deletes, while a failed job never reaches `ready` and its files are deleted here under OD-2.
- **Pass**: Generation fails after two photos were stored. Every file of that job is gone no later than 5 minutes after the job entered `failed`, and the job is `deleted`.
- **Reject**: Any upload or partial output of a failed job still exists more than 5 minutes after the job entered `failed`, or the job is not `deleted` after cleanup.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `08-failed` (line 123), §8 **Failed (D3)** (lines 251–254: **Try again** returns to the upload page in its empty state with photos cleared), §8 copy kept verbatim for failed text (line 262); failed copy "The photos from this try were deleted, so nothing from it is kept." on `docs/design/phone/phone-08-failed.png`, `docs/design/desktop/desktop-08-failed.png`. Not in the design doc: the 5-minute cleanup bound, deletion of partial outputs, and the cleanup job.
- **From**: Retention of uploaded selfies and generated issues
- **Status**: current

### SD-PRIV-04: An expired or deleted job is gone
- **Rule**: After a job is `expired` or `deleted`, any request for its PDF or JPEGs answers `410 Gone`, and never returns file content. When a download answers `410 Gone`, the page switches to `11-download-expired` with the "The hour ran out." banner. Any other failure of a **Download the PDF** or **Save** download shows one error line in place of the bottom note and clears on the next save attempt. A **Save all 8 pages** failure shows the error line under the fine print (design §7.2) and clears on the next tap.
- **Pass**: The buyer opens the PDF link 1 hour and 1 minute after the job became `ready`. The answer is `410`. Separately, a PDF download answers `410 Gone`, and the page switches to `11-download-expired`. Separately, a PDF download fails with a network error, and the page shows one error line in place of the bottom note. Separately, **Save all 8 pages** fails to fetch a JPEG, and the page shows the error line under the fine print.
- **Reject**: An expired or deleted job's link returns a file, or answers anything other than `410 Gone`; or a failed download other than `410 Gone` shows no error line, or the error line does not clear on the next save attempt or tap.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §7.4 (lines 243–245: any download that answers `410 Gone` (SD-PRIV-04) switches the page to `11-download-expired` with banner "The hour ran out." / "This download didn't finish because the issue was deleted."; lines 246–247: error line in place of the bottom note, and with Save all the error line is the one in §7.2), §7.2 (lines 227–228: Save all error line under the fine print), §4 `11-download-expired` (line 126); `docs/design/phone/phone-11-download-expired.png`, `docs/design/desktop/desktop-11-download-expired.png`. Not in the design doc: the server's `410 Gone` answer on the PDF and JPEG links, and the rule that it never returns file content.
- **From**: OD-5 (delete on timer only)
- **Status**: current

### SD-PRIV-05: Job links cannot be guessed across jobs
- **Rule**: Job status and download links use an unguessable job token. A request with another job's token or a made-up token never returns this job's files.
- **Pass**: A request with a random token is refused. A request for one job with a valid token from another job is refused and returns none of this job's files.
- **Reject**: A sequential or predictable id lets one buyer read another job's files, or a request with another job's valid token returns any file of this job.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: Not in the design doc: job tokens, job status and download links have no screen, control, state or copy in the design; nothing in the design covers guessing or reusing another job's token.
- **From**: Privacy of uploaded selfies
- **Status**: current

### SD-NG-01: No accounts
- **Rule**: Stunt Double never asks the buyer to register, sign in, or give an email address.
- **Pass**: The whole flow from use link to download has no sign-in or email field.
- **Reject**: Any page in the flow asks for sign-in, registration, or an email address.
- **Verify**: E2E, UI | oracle: assertion | double allowed: n/a
- **Points to**: `docs/design/buyer-experience.md` §4 screens table (lines 112–130): every flow screen (`01-missing-link`, `01b-use-unavailable`, `02-upload-*`, `02b-checking`, `03-rejected`, `04-queued`, `05-generating`, `06-repeat-same-job`, `07-ready`, `08-failed`, `09-expired`, `10-expired-resubmit`, `11-download-expired`, `12`–`18`) has no sign-in, registration or email field; §8 story card fields are only "Name on the cover" and "Storyline or occasion" (lines 262–264); screens under `docs/design/phone/` and `docs/design/desktop/`. Not in the design doc: an explicit no-accounts rule; the screens simply show no such control.
- **From**: No-register, no-account, pay-and-go
- **Status**: current

### SD-NG-02: No kept results
- **Rule**: Stunt Double keeps no gallery, history, or hosted result page for finished jobs. For a job whose unit was settled, it keeps one marker per use code with the job's final state and the settled fact, for as long as the code could be presented again. The marker holds no file, photo, buyer text, or rendered page, and no route lists or serves it.
- **Pass**: After deletion there is no route that lists or shows past issues, and no file, photo, buyer text, or rendered page of the job remains. The settled marker for the use code still refuses a resubmit under SD-HB-13.
- **Reject**: A route lists or serves issues of deleted jobs; or a kept marker holds any file, photo, buyer text, or rendered page, or is reachable by a route.
- **Verify**: integration | oracle: assertion | double allowed: yes
- **Points to**: `docs/design/buyer-experience.md` §4 `09-expired` (line 124: "No controls") and `10-expired-resubmit` (line 125), §7.3 (lines 236–237: at zero the screen switches to `09-expired`, no control shown), §8 **Failed (D3)** (line 252: retry returns to the upload page); expired copy "Nothing from it is kept." on `docs/design/phone/phone-09-expired.png`, `phone-10-expired-resubmit.png`, `docs/design/desktop/desktop-09-expired.png`, `desktop-10-expired-resubmit.png`. Not in the design doc: a rule that no gallery, history or hosted result page exists for finished jobs (no route or list is shown or named). Not in the design doc: the minimal settled marker kept after deletion for SD-HB-13, and the rule that it holds no content and no route serves it.
- **From**: No permanent hosting; OD-5
- **Status**: current

### SD-NG-03: Visual quality is outside verification
- **Rule**: No claim checks likeness, image style, art direction, prompt wording, or the quality of the written copy. Changing prompts, style packs, or template design does not change any claim's result, as long as the output shape claims still hold.
- **Pass**: A prompt change produces different-looking images with the same counts and sizes. Every claim keeps its result.
- **Reject**: A check fails only because an image or text looks different.
- **Verify**: review | oracle: review | double allowed: n/a
- **Points to**: Not in the design doc: this claim sets the verification boundary; the design doc names no check, oracle or quality rule. Its page previews are sample content only (§2.1 line 43).
- **From**: Keep art direction outside the verification boundary
- **Status**: current

### SD-NG-04: One deployment, keys by configuration
- **Rule**: Stunt Double runs as one deployment. Which Hummingbird Usage API base URL and server key it uses comes from configuration, with no separate sandbox and live copies of the app.
- **Pass**: Switching configuration points the same deployment at another Hummingbird key.
- **Reject**: A second deployed copy of the app exists only to serve the other Hummingbird mode.
- **Verify**: integration | oracle: assertion | double allowed: n/a
- **Points to**: `docs/design/buyer-experience.md` §8 **Back to your purchase (D2)** (lines 255–260) is the only configured URL in the design: one configured Hummingbird offer buy-page URL per offer (`https://<buyer-host>/buy/<link_id>`; staging host `hummingbird-buyer-sg.onrender.com`; no production buyer host yet). That is the purchase destination, not the Usage API configuration. Not in the design doc: the number of deployments, the Hummingbird Usage API base URL, and the server key configuration.
- **From**: Architecture leaning: single small server
- **Status**: current

---

## Changes after Vera's review

Vera reviewed the spec on Dec 19, 2026 and found it not ready for the formal lock. Ian asked for the findings to be fixed. Ian's six locked decisions are unchanged.

| Finding | Fix |
|---|---|
| Blocking: SD-JOB-03 moved a queued job to `failed`, but `queued` → `failed` was not an allowed move. | `queued` → `failed` is now an allowed move, and SD-JOB-01 names it as allowed. |
| No state was defined when settle fails. | New SD-HB-11. The job stays `generating` until settle succeeds. A failed, timed-out, or hold-expired settle moves it to `failed`, cleans up its files, shows the failure, and returns the unit by release if the hold is open, or by the TTL if it expired. A `409` for a hold this job already settled means success and never settles twice. (replaced by the third review, Dec 27, 2026: a timed-out settle stays `generating` and retries with the same key until a definite answer; see lines 189 and 472) |
| The cleanup interval in SD-PRIV-02 and SD-PRIV-03 had no bound. | Cleanup runs at least every 5 minutes, and a file is gone no later than 5 minutes after its expiry or failure. |
| SD-NG-04 used review for a runnable integration scope. | Oracle changed to assertion. |
| 24 claims allowed a Hummingbird stand-in with no contract check. | New SD-HB-12 checks the stand-in against the real Usage API for hold, settle, and release, including allowed, denied, 403, and 409. Claims that allow a stand-in depend on SD-HB-12. Not every check has to call live Hummingbird. |
| SD-OUT-06 did not gate `ready` on SD-OUT-04. | `ready` now also requires SD-OUT-04 and a successful settle. |
| SD-IN-03 did not check the catalog size or the one offer. | Pass and reject now check exactly 2 layouts, exactly 3 style packs, and exactly one Hummingbird offer. |
| It was unclear whether all 8 JPEGs may download as one archive. | SD-OUT-05 now says the PDF is its own download and each JPEG is its own download, and any archive is rejected. |
| 10 MB was undefined. | 10 MB means 10,485,760 bytes. |
| Resubmitting after expiry was unspecified. | New SD-HB-13: after a settled job expires, the same use code starts no new job and makes no hold, and the response is the expired result. |
| SD-NG-03 is a rule about the checks, so assertion did not fit. | Verify changed to review, with review as the oracle. |

Defaults chosen for this fix, not chosen by Ian: the 5-minute cleanup bound; a settle timeout is retried with the same idempotency key before the job fails; a `409` because the hold was already settled by this job counts as success (replaced by the second review below); the 20-minute deadline applies only before the outputs pass; each of the 8 JPEGs is a separate download; 10 MB is 10,485,760 bytes. (replaced by the third review, Dec 27, 2026: a timed-out settle stays `generating` and retries with the same key until a definite answer; see lines 189 and 472)

---

## Changes after Vera's second review

Vera reviewed the revised spec (sha256 `0676edec5f3c090ac65c9dfa3b2e24658de229e76782c38f0ab621b0639c5655`) on Dec 19, 2026, found her earlier findings resolved, and found three new problems. Ian asked for them to be fixed and sent back to Vera. Ian's six locked decisions are unchanged.

| Finding | Fix |
|---|---|
| SD-HB-11's reject case failed a job that becomes `ready` after a timed-out settle, while its rule allows that when the same-key retry confirms the settle. | The reject case now fails a job that becomes `ready` only when the settle failed or answered `409`, or when the timed-out settle's same-key retry did not confirm it. A new pass case covers a timed-out settle whose same-key retry returns the saved success and the job moves to `ready`. |
| SD-HB-11 treated a `409` for an expired hold as failure and a `409` for a hold this job already settled as success, with no way to tell the two apart. | Checked against Hummingbird v1.42 (`packages/db/src/ledger.ts`): settle looks up the idempotency key before it checks whether the hold expired or is open, and returns the saved success for the same key and body. So a same-key retry of a settle that succeeded answers success, not `409`. SD-HB-11 now requires every settle and retry for a job to use that job's one settle key, drops the "409 means already settled" success case, and treats every `409` on settle as not succeeded. |
| SD-PRIV-03's pass case said no file exists afterwards, while its rule allows up to 5 minutes. | The pass case now says every file of the job is gone no later than 5 minutes after the job entered `failed`, matching the rule and SD-PRIV-02. |

Default chosen for this fix, not chosen by Ian: a settle whose retry with the same key also times out counts as not succeeded, and the job moves to `failed`. (replaced by the third review, Dec 27, 2026: a timed-out settle stays `generating` and retries with the same key until a definite answer; see lines 189 and 472)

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

## Formal spec lock

### Run 1 (Dec 30, 2026)

- **Challenger:** a fresh-context Claude subagent, created for this challenge, given `docs/spec.md` and `docs/design/buyer-experience.md` cold with no author reasoning; read-only, no edits.
- **Scope:** coverage against the six locked v1 decisions (OD-1 to OD-6), scope and primary flow; unnamed behavior inside claims; explanation versus claims; stale or wrong `Points to`; claim prose rules.
- **Verdict:** BLOCKED. 4 blocking findings and 15 non-blocking findings. F5 to F7 were fixed in `Points to`; the other 16 stayed open until Ian's approval of Dec 30, 2026 (see Resolution). Under the specs design an unresolved finding blocked the lock, so run 1 did not close the lock.
- **Points to:** filled from `docs/design/buyer-experience.md` (pass 10) on all 36 claim blocks before the challenge. Findings F5 to F7 were pointer wording errors in that pass and were fixed.

Line numbers in the finding text are in `docs/spec.md` at sha `562d1f0` unless marked design doc or a design doc section.

| # | Severity | Claim | Finding | Status |
|---|---|---|---|---|
| F1 | blocking | SD-IN-04, SD-OUT-03 | Opposite results for buyer text with a template marker. SD-IN-04 Rule and Reject (lines 246, 248) say a name containing `{{x}}` appears literally. SD-OUT-03 Rule and Reject (lines 309, 311) reject any rendered page or PDF text containing `{{` or `undefined`. | Resolved Dec 30, 2026: Ian approved. SD-OUT-03 Rule, Pass, Reject and Points to scope the marker check to template and generated text and exclude buyer-entered text (SD-IN-04). |
| F2 | blocking | SD-HB-04, SD-JOB-01 | SD-HB-04 Rule (line 121) says a refused hold creates no job, and its Pass says no job exists. But the state table (line 71) enters `checking` on upload submit, and the allowed moves (line 79) exit `checking` only to `queued` or the upload page; no move leads to `01b-use-unavailable`. Uploads "stored only for the check" (line 71) also have no cleanup claim on a refused hold or rejected input. | Resolved Dec 30, 2026: Ian approved. `checking` is pre-job; job states start at `queued`; the `checking` row, allowed moves, and SD-JOB-01 Rule, Pass, Reject and Points to updated; uploads kept during the check are deleted when it ends. |
| F3 | blocking | SD-HB-04, SD-HB-08 | SD-HB-04 Rule (line 121) makes a hold timeout or transport error a final refusal, with no job and `01b-use-unavailable`. SD-HB-08 Rule (line 160) says a retry hold after a timeout reuses the same idempotency key and body, which can still answer `allowed`. | Resolved Dec 30, 2026: Ian approved. A hold timeout, transport error, or `5xx` is an unknown outcome that retries the same key and body until a definite answer; SD-HB-04 Rule, Pass, Reject, Points to and From updated. |
| F4 | blocking | SD-HB-13 | Rule (line 210) says "The response is the expired result, `410 Gone` for the job's files", which mixes the resubmit response with SD-PRIV-04's file `410`. "The expired result" is not defined, and Pass and Reject (lines 211–212) do not settle the resubmit response. | Resolved Dec 30, 2026: Ian approved. The resubmit answers the `10-expired-resubmit` page; `410 Gone` belongs to file requests (SD-PRIV-04); SD-HB-13 Rule, Pass, Reject and Points to updated. |
| F5 | non-blocking | SD-JOB-02 | Cited design doc §7.3 line 233 for the server-clock timer sentence; that sentence is design doc line 232. | Fixed in `Points to` |
| F6 | non-blocking | SD-HB-04, SD-JOB-04 | Cited design doc §5 state table (lines 168–175) as if it were a job or refusal state table; it is the control-states table. | Fixed in `Points to`: now cites §5 primary `.go` control states |
| F7 | non-blocking | SD-NG-04 | Cited §8 D2 for configuration without saying D2 is the purchase destination, not the Usage API configuration. | Fixed in `Points to`: reworded to say so |
| F8 | non-blocking | SD-HB-05, OD-2 | "After `ready`, the unit stays spent even if the buyer never downloads the issue" (lines 130, 484) has no pass or reject case; no case rejects a `release` or returned unit for a job that reached `ready`. | Resolved Dec 30, 2026: SD-HB-05 Pass and Reject cases for a `ready` job never downloaded and for a `release` after `ready` added. |
| F9 | non-blocking | SD-HB-02 | Rule (line 103) forbids `hold`, `settle` and `release` on load; Reject (line 105) fails only a `hold`. | Resolved Dec 30, 2026: SD-HB-02 Reject now names `hold`, `settle`, and `release`. |
| F10 | non-blocking | SD-HB-04 | Rule (line 121) covers a timeout or transport error; Reject (line 123) says only "any answer other than `allowed`", which does not cover a timeout. | Resolved Dec 30, 2026: covered by the SD-HB-04 Reject rewrite under F3. |
| F11 | non-blocking | SD-IN-02 | Rule (line 228) says the rejection names which photo failed; Pass and Reject (lines 229–230) do not check that the message names the photo. | Resolved Dec 30, 2026: SD-IN-02 Pass and Reject now check that the rejection names the failed photo. |
| F12 | non-blocking | SD-IN-01 | Rule (line 219) allows JPEG, PNG or WebP; Pass (line 220) tests only JPEG, and Reject (line 221) ends with an acceptance sentence ("A file of exactly 10,485,760 bytes is accepted"). | Resolved Dec 30, 2026: SD-IN-01 Pass accepts PNG and WebP and the exact limit; the acceptance sentence moved out of Reject. |
| F13 | non-blocking | SD-IN-03 | Rule (line 237) refuses a missing or unknown layout or style value; Reject (line 239) names only an unknown id. | Resolved Dec 30, 2026: SD-IN-03 Reject now names a missing id as well as an unknown id. |
| F14 | non-blocking | SD-HB-10 | Rule (line 178) says the endpoint accepts the two Hummingbird headers with no stated effect, and "a valid Hummingbird availability body" (lines 178–180) is not defined in this spec. | Resolved Dec 30, 2026: SD-HB-10 Rule now names the headers' effect, `200`, and the Hummingbird availability contract under SD-HB-12. |
| F15 | non-blocking | SD-OUT-05, SD-JOB-04; no claim | Design-locked behavior is cited in `Points to` but in no Rule: Save all 8 pages share and download paths, busy label and result messages (design doc §7.2, lines 214–229); timer labels and switch at zero (design doc §7.3, lines 231–237); download busy labels and error lines (design doc §7.4, lines 239–247); the result of **Try again** (design doc §8, lines 251–254). Question for Ian: are these inside the verification line? | Resolved Dec 30, 2026: Ian approved. SD-OUT-05, SD-PRIV-02, SD-PRIV-04 and SD-JOB-04 Rules and Pass cases now claim the Save all 8 pages paths, the timer switch at zero, the `410 Gone` screen and download error line, and the **Try again** result; busy labels, timings, and live-region copy stay design review only. |
| F16 | non-blocking | SD-HB-05, SD-HB-11, SD-OUT-06 | Requirements written twice: the settle retry key in SD-HB-05 (line 130) and SD-HB-11 (line 187); the settle-success gate for `ready` in SD-OUT-06 (line 336) and SD-HB-05 (line 130). | Resolved Dec 30, 2026: the settle retry key sentence removed from SD-HB-05 (kept in SD-HB-11); the settle gate removed from SD-OUT-06 (kept in SD-HB-05). |
| F17 | non-blocking | Changes after Vera's review | Spec lines 434 and 445 still say a timed-out settle moves the job to `failed`; the third review replaced that rule (lines 188, 471). | Resolved Dec 30, 2026: change-log lines 434 and 445 now note the third review replaced the timed-out settle rule. |
| F18 | non-blocking | SD-HB-13, SD-NG-02 | SD-HB-13 (line 210) requires a resubmit after `deleted` to be refused, but a `deleted` job has no files (line 77) and SD-NG-02 (line 399) keeps no history. No claim names the minimal record kept after `deleted` (for example a settled or expired marker per use code) or says SD-NG-02 allows it. | Resolved Dec 30, 2026: Ian approved. SD-NG-02 allows one content-free settled marker per use code; SD-HB-13 Rule and SD-NG-02 Rule, Pass, Reject and Points to updated. |
| F19 | non-blocking | SD-JOB-02 | Pass (line 265) says "The page shows `generating`"; the design keeps spec state names internal and shows the plain word "Making it" on `05-generating` (design doc §4, lines 110, 120). | Resolved Dec 30, 2026: SD-JOB-02 Pass now names the generating screen (`05-generating`). |

Resolution (Dec 30, 2026): Ian approved all six recommended answers in the draft ("Approve all six") for F1, F2, F3, F4, F15, and F18, and the closing fixes for F8 to F14, F16, F17, and F19 were applied with them; F5 to F7 were already fixed. Every finding in run 1 is closed, and no locked v1 decision changed. Run 2 below challenged the revised spec.

### Run 2 (Dec 30, 2026)

- **Challenger:** a new fresh-context Claude subagent, created for this challenge, given the revised `docs/spec.md` and `docs/design/buyer-experience.md` cold with no author reasoning; read-only, no edits.
- **Scope:** the same as run 1: coverage against the six locked v1 decisions (OD-1 to OD-6), scope and primary flow; unnamed or contradictory behavior inside claims; explanation versus claims; stale or wrong `Points to`; claim prose rules.
- **Verdict:** LOCKED: no blocking findings, 23 non-blocking findings (N1 to N23). The challenger judged the content and state rules consistent after the run 1 fixes and the non-blocking items not to block the lock. The specs skill says an unresolved finding blocks the lock, so N1 to N15 and N17 to N23 were recorded as open at the close of run 2; the lock was recorded as closed on blocking findings only at that point, which the specs skill does not allow, and Ian then ordered all 23 findings fixed before run 3.
- **Resolution:** at the close of run 2, no locked v1 decision and no claim Rule, Pass, or Reject had been changed; N1 to N15 and N17 to N23 were left open for a later pass or Ian's decision, and N16 was addressed by this record (the Status line was updated and this Run 2 section added). Ian then chose to fix the open findings first; see Post-run-2 fixes below.

Line numbers below are in `docs/spec.md` as challenged, 527 lines, after the run 1 fixes.

| # | Severity | Claim | Finding | Status |
|---|---|---|---|---|
| N1 | non-blocking | SD-HB-11 | Rule (lines 188, 81) says "the buyer still sees `generating`", but the design keeps internal state names private (design §4 line 110), and `05-generating`'s top pill is "Making it" (design line 120). | Fixed Dec 30, 2026: SD-HB-11 Rule and the Settle timing paragraph now name the generating screen (`05-generating`). |
| N2 | non-blocking | SD-PRIV-02 | Rule (lines 354–356) says "When the expiry time passes while a page for the job is open, the page switches to `09-expired` by itself", but neither Pass (355) nor Reject (356) tests the open-page switch. | Fixed Dec 30, 2026: SD-PRIV-02 Pass and Reject now test the open-page switch to `09-expired` at timer zero and its no-controls rule. |
| N3 | non-blocking | SD-HB-11, SD-JOB-03 | Rule (lines 192–194) says "The 20-minute job deadline does not decide a `generating` job whose outputs have passed", but no case (SD-HB-11 lines 193–194, SD-JOB-03 lines 273–275) tests a job whose outputs passed and stays `generating` past the deadline. | Fixed Dec 30, 2026: SD-HB-11 and SD-JOB-03 Pass and Reject now test a job whose outputs passed that stays `generating` past the deadline and moves to `ready` on settle success. |
| N4 | non-blocking | SD-HB-10 | Rule (line 178) says "answers `200`", but Pass (line 179) says "The answer is 2xx" and Reject (line 180) "A non-2xx answer"; a 204 would pass the Pass case and break the Rule. | Fixed Dec 30, 2026: SD-HB-10 Pass asks for `200` and Reject fails any answer other than `200`. |
| N5 | non-blocking | SD-HB-10, SD-HB-12 | SD-HB-10 (line 178) says the availability contract is "(checked against Hummingbird under SD-HB-12)", but SD-HB-12's Rule (line 201) covers only a stand-in's hold, settle and release outcomes, not `POST /v1/availability`. | Fixed Dec 30, 2026: the SD-HB-12 reference was dropped from SD-HB-10 Rule. |
| N6 | non-blocking | SD-IN-04 | Reject (line 248) asserts acceptance behavior: "A name containing `<b>` or `{{x}}` appears literally and does not change the page markup", while Pass (line 247) never tests the as-text rule. | Fixed Dec 30, 2026: the literal-text check moved to SD-IN-04 Pass, and Reject now fails text interpreted as HTML or template code. |
| N7 | non-blocking | SD-JOB-01 | The `checking` row (line 71) says uploads are "deleted when the check ends" and Reject (line 257) fails "an upload kept during the check still exists after the check ends", while the `queued` row (line 72) keeps "Uploads" across the `checking` → `queued` move (line 79); this conflicts if "the check" ends at the `allowed` hold answer. | Fixed Dec 30, 2026: the `checking` row and SD-JOB-01 Reject now say only a temporary check copy is deleted when the check ends, before the job stores its uploads in `queued`. |
| N8 | non-blocking | SD-HB-06 | Line 141 says a release `409` after a settle non-success means the hold was "already closed by expiry or by an earlier release", but line 139 says a same-key retry of a successful release returns the saved success and every release for a job uses that job's one release key, so an earlier successful release would not answer `409`. | Fixed Dec 30, 2026: SD-HB-06 now says a release `409` after a settle non-success means expiry only, and explains that an earlier successful release would return its saved success. |
| N9 | non-blocking | SD-HB-06 | No rule names the outcome of a release that times out, has a transport error, or gets a `5xx`, or says to retry it, while hold (SD-HB-04 line 121) and settle (SD-HB-11 line 188) both define an unknown outcome. | Fixed Dec 30, 2026: SD-HB-06 now defines an unknown release outcome (timeout, transport error, `5xx`), same-key retry until a definite answer, and its Pass and Reject cases. |
| N10 | non-blocking | SD-PRIV-04 | Rule (line 372) says "Any other download failure shows one error line in place of the bottom note", but the design says "With Save all, the error line is the one in §7.2" (design lines 246–247), which puts it "under the fine print" (design lines 227–228). | Fixed Dec 30, 2026: SD-PRIV-04 Rule, Pass, Reject and Points to now put the PDF and Save error line in place of the bottom note and the Save all error line under the fine print (§7.2). |
| N11 | non-blocking | SD-HB-02, SD-HB-03 | SD-HB-02 (line 107) cites design lines 266–267 for the upload bottom line "We check your photos first…" (it is on design lines 265–266) and cites design line 158 as "'Your use wasn't spent.' banner copy", but that line says these banners "do not say 'Your use wasn't spent'". | Fixed Dec 30, 2026: SD-HB-02 cites the face banners (lines 148–150) and the bullet that file banners do not say it (lines 156–158); upload bottom line and fine print now cite lines 265–266. |
| N12 | non-blocking | SD-OUT-04, SD-IN-03 | SD-OUT-04 (line 322) cites design line 263 for the label "Name on the cover" (it spans design lines 262–263); SD-IN-03 (line 241) cites design lines 177–179 for the 2 px ring, which is at design line 175. | Fixed Dec 30, 2026: SD-OUT-04 cites lines 262–263 for "Name on the cover"; SD-IN-03 cites line 175 for the 2 px ring and lines 177–179 for the check badge and radiogroup. |
| N13 | non-blocking | SD-NG-01 | The claim (line 394) says "every flow screen" but the screen list omits `03-rejected`. | Fixed Dec 30, 2026: `03-rejected` added to the SD-NG-01 screen list. |
| N14 | non-blocking | SD-HB-07 | Rule (lines 151–153) requires `ttl_seconds: 1800`, but Pass never asserts the TTL sent and Reject only rejects "less than or equal to the job deadline, or above 3600", so a configured 2400 s TTL passes both. | Fixed Dec 30, 2026: SD-HB-07 Pass asserts `ttl_seconds: 1800`, and Reject fails any `hold` request with another TTL. |
| N15 | non-blocking | SD-IN-01 | Rule (lines 219–221) accepts "1, 2, or 3 image files", but Pass tests only two-file submissions and Reject tests 0 and 4; no case accepts a 1-file or 3-file submission. | Fixed Dec 30, 2026: SD-IN-01 Pass now accepts a one-file submission and a three-file submission. |
| N16 | non-blocking | n/a (status text) | Status (line 3) said "the rest are open, so the lock is not closed" while the run 1 resolution said "Every finding in run 1 is closed", and the run 1 resolution referred to "Run 2 below" before a Run 2 section existed. | Addressed in this record: Status updated and this Run 2 section added. |
| N17 | non-blocking | historical text | The second-review section (line 459) still says "a settle whose retry with the same key also times out counts as not succeeded, and the job moves to `failed`", contradicting SD-HB-11 lines 188 and 190 ("It does not move to `failed`") and line 471 ("is replaced"); F17 noted only lines 434 and 445. | Fixed Dec 30, 2026: the second-review default now notes it was replaced by the third review, and change-log line references updated to lines 189 and 472. |
| N18 | non-blocking | Primary flow | Step 7 (line 61) reads "the job is ready and Stunt Double settles 1 unit", while SD-HB-05 (line 130) says it moves to `ready` "only after that settle succeeds". | Fixed Dec 30, 2026: primary flow step 7 now settles 1 unit, then the job is ready when settle succeeds. |
| N19 | non-blocking | OD-5 | OD-5 (line 487) says "Files are deleted by the 1-hour expiry timer only", while SD-PRIV-03 (line 363) says "When a job enters `failed`, every stored file of that job is deleted". | Resolved Dec 30, 2026 by clarification, OD-5 text unchanged: SD-PRIV-03 Rule scopes OD-5's "only" to a ready job's downloadable files (deleted by the expiry timer, never by a download) and states the failed-job cleanup under OD-2 separately. |
| N20 | non-blocking | SD-HB-04, SD-HB-07 | Line 83 says "Because the deadline is 20 minutes and the hold lasts 30 minutes, the hold is still open when the deadline passes", but a timeout retry of `hold` (SD-HB-04 line 121) delays the `allowed` answer and the queue time without resetting the hold TTL, so the hold can expire before the deadline if retries outlast 10 minutes. | Fixed Dec 30, 2026 without a retry limit: SD-HB-07 Rule and Pass and the Deadline timing paragraph state the 10-minute assumption, and that later hold retries can let the hold expire before the deadline, when the deadline release answers `409` and the unit is already back by the TTL. |
| N21 | non-blocking | SD-HB-04, SD-HB-08 | A hold outcome still unknown across a page reload is undefined: SD-HB-04's same-key retry (line 121) is written for the open page, and SD-HB-08's repeat rule (line 160) applies only while a `queued`, `generating`, or `ready` job exists, but during `checking` no job exists. | Fixed Dec 30, 2026: SD-HB-04 and SD-HB-08 now say a reload or resubmit during an unknown hold makes no new `hold` and waits on the same-key retry (the page shows `02b-checking`). |
| N22 | non-blocking | SD-PRIV-04 | Reject (line 374) says "or answers `200`" while the Rule (line 372) requires `410 Gone`; a 403 or 404 response would pass Reject. | Fixed Dec 30, 2026: SD-PRIV-04 Reject now fails any answer other than `410 Gone`. |
| N23 | non-blocking | SD-HB-05, SD-HB-11 | SD-HB-05 (line 130) says "calls `settle` … once", while SD-HB-11 (line 187) requires repeated retries with the same key, so "once" can be read as one call. | Fixed Dec 30, 2026: SD-HB-05 Rule now says the job's hold is settled once, with same-key retries under SD-HB-11. |

Post-run-2 fixes (Dec 30, 2026): Ian chose "Fix non-blocking findings first" (item 503). N1 to N15 and N17 to N23 were fixed in `docs/spec.md` as listed in the Status column; N16 was already addressed. No locked v1 decision changed. Run 3 below challenged the revised spec.

### Run 3 (Dec 30, 2026)

- **Challenger:** a new fresh-context Claude subagent, created for this challenge, given the revised `docs/spec.md` and `docs/design/buyer-experience.md` cold with no author reasoning; read-only, no edits.
- **Scope:** the same as run 1 and run 2: coverage against the six locked v1 decisions (OD-1 to OD-6), scope and primary flow; unnamed or contradictory behavior inside claims; explanation versus claims; stale or wrong `Points to`; claim prose rules; and consistency of the Formal spec lock record and Status with the current text.
- **Verdict:** BLOCKED. 1 blocking finding (R3-1) and 12 non-blocking findings (R3-2 to R3-13). R3-1 is a Pass case in SD-HB-08 added while fixing run 2 N21. Under the specs design an unresolved finding blocks the lock, so run 3 did not close the lock. All 13 findings are recorded as open; none was fixed before this record.
- **Resolution:** none yet. R3-1 to R3-13 are open for Ian's decision. No locked v1 decision changed after run 3.

Line numbers below are in `docs/spec.md` as challenged, 565 lines, after the run 2 fixes.

| # | Severity | Claim | Finding | Status |
|---|---|---|---|---|
| R3-1 | blocking | SD-HB-08 | Pass (line 162; cf. lines 121, 71) says "the buyer reloads and resubmits while a hold outcome is unknown; no new hold is made, one hold is recorded, and one job exists." While the hold outcome is unknown no job exists: SD-HB-04 line 121 says a definite `allowed` answer creates the job, and the state table line 71 says `checking` means no job exists yet. The Pass omits the step where the retry answers `allowed`. | Fixed Dec 30, 2026: SD-HB-08 Pass now says no job exists and no new hold is made while the outcome is unknown, and that when the same-key retry answers `allowed`, one hold is recorded and one job exists in `queued`. |
| R3-2 | non-blocking | Status, Formal spec lock record | Status (line 3) said "23 non-blocking findings recorded as open under Formal spec lock", while line 565 said they were fixed and lines 541–563 mark them resolved. Line 534 also says an unresolved finding blocks the lock while closing the lock on blocking findings only. | Fixed Dec 30, 2026: Status updated for the run 3 fixes, and the run 2 verdict wording (line 534) now says the lock was recorded as closed on blocking findings only at the close of run 2, which the specs skill does not allow, and Ian then ordered all 23 findings fixed before run 3. |
| R3-3 | non-blocking | SD-HB-07 | Rule and Pass (lines 152–153) say "within 10 minutes" leaves the hold still open at the 20-minute deadline, but at exactly 10 minutes the 20-minute job deadline and the 30-minute hold TTL coincide, so the hold need not still be open and the release need not succeed. | Fixed Dec 30, 2026: SD-HB-07 Rule and Pass and the Deadline timing paragraph now say "less than 10 minutes" for the hold still open at the deadline, and "10 minutes or more" for the late case where the hold can expire before or at the deadline. |
| R3-4 | non-blocking | Job states table, SD-JOB-01 | The `checking` row (line 71) says "No stored files; any temporary check copy is deleted when the check ends", so "No stored files" contradicts the same cell allowing a temporary check copy; SD-JOB-01 Rule (line 256) does not state the cleanup requirement, only Reject (line 258) does. | Fixed Dec 30, 2026: the `checking` row now says no stored job files and allows a temporary check copy; SD-JOB-01 Rule now states the cleanup rule. |
| R3-5 | non-blocking | SD-IN-03 | Rule, Pass and Reject (lines 238–240) check only that the catalog has 2 layouts and 3 style packs, while design D5 (design line 22) locks their names (K-Pop Star for a Day, 90s Hong Kong Cinema, Paris Fashion Week; High-Fashion Gloss, Indie Film Zine). | Fixed Dec 30, 2026: SD-IN-03 Rule, Pass and Reject now require the locked layout and style names from design D5. |
| R3-6 | non-blocking | SD-OUT-01, SD-OUT-02, SD-OUT-05 | File names appear only in `Points to` (line 296 `stunt-double-issue.pdf`; line 305 `stunt-double-page-1.jpg` … `stunt-double-page-8.jpg`; lines 328–332), and no Rule, Pass or Reject requires them, so differently named files pass. | Fixed Dec 30, 2026: SD-OUT-01, SD-OUT-02 and SD-OUT-05 Rules, Pass and Reject now require the locked PDF and JPEG file names. |
| R3-7 | non-blocking | SD-HB-04 | Rule (line 121) says "with a way back to the Hummingbird purchase page", but Pass (line 122) checks only the message and Reject (line 123) does not check the link; design D2 (design lines 19, 255–260) also locks its destination and same-tab behavior. | Fixed Dec 30, 2026: SD-HB-04 Pass and Reject now test the **Back to your purchase** link, its configured Hummingbird offer destination, and same-tab opening. |
| R3-8 | non-blocking | SD-HB-09, SD-HB-06 | SD-HB-09 (lines 170–172) allows a new job "When a job is `failed` and its unit was returned", but SD-HB-06 (line 143) allows `failed` while a release outcome is unknown; SD-HB-08 covers only `queued`, `generating`, or `ready`; no rule says whether a resubmit may make a new hold before the release is definite, while design D3 says retry is allowed after each failure as Hummingbird allows. | Fixed Dec 30, 2026: SD-HB-09 Rule, Pass and Reject now say a resubmit while a failed job's release outcome is unknown makes no new hold or job and waits on the same-key release retry; the spec choice is named in Points to and From. |
| R3-9 | non-blocking | SD-PRIV-03 | Rule (lines 363–366) says every file of a failed job is deleted, but unlike SD-PRIV-02 (line 355) it never says the job then enters `deleted`, and SD-JOB-01 Pass (line 257) does not exercise `failed` → `deleted`. | Fixed Dec 30, 2026: SD-PRIV-03 Rule and Pass now say the job is `deleted` after cleanup, and Reject fails a job that is not `deleted` after cleanup. |
| R3-10 | non-blocking | SD-OUT-01 | Rule (lines 292–294) says "exactly one PDF file", but Reject lists no PDF, non-PDF, 0 bytes and wrong page count, not more than one PDF. | Fixed Dec 30, 2026: SD-OUT-01 Reject now includes more than one PDF. |
| R3-11 | non-blocking | SD-JOB-01 | Reject (line 258) contains an acceptance statement: "The listed moves `queued` → `failed` and `generating` → `failed` are allowed." | Fixed Dec 30, 2026: the allowed-moves sentence moved from SD-JOB-01 Reject to Rule. |
| R3-12 | non-blocking | SD-PRIV-05 | Rule (line 382) says a request with another job's token or a made-up token never returns this job's files, but Pass (line 383) tests only a random token and Reject (line 384) says only "a sequential or predictable id". Neither tests a valid token from another job. | Fixed Dec 30, 2026: SD-PRIV-05 Pass and Reject now test a request with a valid token from another job. |
| R3-13 | non-blocking | SD-HB-03 | Rule (line 112) says hold with `units: 1` and the configured `operation`, but Pass (line 113) checks `units: 1` and not the operation or `hold_id`, and Reject (line 114) does not fail a wrong operation. | Fixed Dec 30, 2026: SD-HB-03 Pass now checks the configured `operation` and `hold_id`; Reject fails a hold with the wrong operation. |

Post-run-3 fixes (Dec 30, 2026): Ian chose to fix the findings before merging. R3-1 to R3-13 were fixed in `docs/spec.md` as listed in the Status column, and the Status line was updated. No locked v1 decision changed. Run 4 below challenged the revised spec.

### Run 4 (Dec 30, 2026)

- **Challenger:** a new fresh-context Claude subagent, created for this challenge, given the revised `docs/spec.md` and `docs/design/buyer-experience.md` cold with no author reasoning; read-only, no edits.
- **Scope:** the same as runs 1 to 3: coverage against the six locked v1 decisions (OD-1 to OD-6), scope and primary flow; unnamed or contradictory behavior inside claims; explanation versus claims; stale or wrong `Points to`; claim prose rules; and consistency of the Formal spec lock record and Status with the current text.
- **Verdict:** LOCKED. No blocking findings, 16 non-blocking findings (R4-1 to R4-16). The challenger found OD-1 to OD-6 coverage, scope, primary flow, the state table and allowed moves, the timing logic, all 36 claim blocks, and their `Points to` line numbers consistent. Under the specs skill an unresolved finding blocks the lock, so the lock is not closed while these 16 findings stay open. R4-2 is addressed by this record; the others are open.
- **Resolution:** R4-2 is addressed by adding this Run 4 section and updating the Status line. R4-1 and R4-3 to R4-16 are open for Ian's decision. No locked v1 decision changed after run 4.

Line numbers below are in `docs/spec.md` as challenged, 592 lines, after the run 3 fixes.

| # | Severity | Claim | Finding | Status |
|---|---|---|---|---|
| R4-1 | non-blocking | Formal spec lock record, Run 3 Resolution | Lines 571–572 vs 3, 592. Quote (line 572): "Resolution: none yet. R3-1 to R3-13 are open for Ian's decision." Line 3 says "all 13 run 3 findings were fixed on Dec 30, 2026", line 592 records the post-run-3 fixes, and each R3 row says "Fixed". | Open: update the Run 3 Resolution to point to Post-run-3 fixes, as Run 2's does. |
| R4-2 | non-blocking | Formal spec lock record, Status | Line 592: "Run 4 below challenged the revised spec." No Run 4 section exists and line 3 stops at run 3. | Addressed by this record: the Run 4 section is added and the Status line now records run 4. |
| R4-3 | non-blocking | Deadline timing, SD-HB-07 | Line 83: "when the `allowed` answer arrives promptly the hold is still open"; lines 152–153 say "less than 10 minutes after the first `hold` call". Line 580 (R3-3 Status) says the Deadline timing paragraph now says "less than 10 minutes", which it does not. | Open: use "less than 10 minutes after the first `hold` call" at line 83. |
| R4-4 | non-blocking | Job states table `checking` row, SD-JOB-01 | Lines 71, 256: "deleted when the check ends, before the job's uploads are stored in `queued`". SD-HB-03 line 112 calls `hold` only after every input check passes, and SD-HB-04 line 121 can keep `checking` through an unbounded hold retry. "The check ends" is undefined and, read as input validation, leaves no copy from which the `queued` uploads are stored. | Open: name the moment and state how uploads survive until `queued`. |
| R4-5 | non-blocking | SD-HB-01 vs SD-JOB-02 | Lines 94, 96: "A missing, empty, or longer-than-256-character `hb_use` is refused"; lines 265–266: status "can be read … after a refresh or reconnect, without the `hb_use` code in the address". A refresh or status request has no `hb_use` and would fall under the refusal. | Open: scope the SD-HB-01 refusal to a use-link request with no valid job token or session, and refer to SD-JOB-02. |
| R4-6 | non-blocking | SD-HB-01 | Lines 94–96, 98. `Points to` names `01-missing-link` (design line 114: pill, copy, **Back to your purchase**, D2), but Rule, Pass and Reject only say "refused" and never require that screen, its copy, or the D2 link and same-tab on it. | Open: claim it as SD-HB-04 does for `01b-use-unavailable`, or say screen copy is design review only. |
| R4-7 | non-blocking | SD-HB-08 | Lines 161–162, 165. Pass confirms one job and one hold after submit, refresh and submit, but never checks the `06-repeat-same-job` screen (design line 121, "This is the issue you already started…" banner) named in `Points to`. | Open: assert the repeat view shows `06-repeat-same-job`. |
| R4-8 | non-blocking | SD-HB-06, SD-HB-11 | Lines 139, 145 and 188, 195. Rules require each retry to use the same idempotency key "and the same body"; Reject fails only "a different idempotency key" (SD-HB-04 line 123 does say "key or body"). | Open: add "or a different body" to both Reject cases. |
| R4-9 | non-blocking | SD-HB-06 | Line 145: "A release `409` is treated as the unit being returned when the hold was settled." Under SD-HB-11 line 191, a job entering `failed` after settle never has a successful settle, so a settled hold cannot occur for a failed job's release and this case cannot be exercised. | Open: reword as the general read rule: fail a release `409` read as returned without the SD-HB-06 evidence. |
| R4-10 | non-blocking | SD-IN-01, SD-IN-02 | Line 224 (SD-IN-01): "Photo 1 has **Replace cover photo** only, never Remove" (design D5 line 22); line 233 (SD-IN-02): "only one banner shows at a time (lines 159–160)". Neither appears in Rule, Pass or Reject. | Open: claim them or state they are design review only. |
| R4-11 | non-blocking | Locked v1 decisions table, Claims column | Line 485 (OD-2) omits SD-HB-13, whose From (line 216) names OD-2; line 488 (OD-5) omits SD-NG-02, whose From (line 405) names OD-5. | Open: add both, or mark the column as not exhaustive. |
| R4-12 | non-blocking | Background | Line 25: "Settling or releasing a hold that already expired or closed answers `409`." Unqualified, it conflicts with lines 139–141, 188 and 474 (idempotency key is checked first; a same-key retry with the same body returns the saved success). | Open: qualify with "a key that has no saved success". |
| R4-13 | non-blocking | Sources | Line 7: "Hummingbird spec v1.42"; line 474: "Hummingbird master is now spec v1.54" and the ledger recheck. | Open: record the version the settle and release rules were rechecked against, or update the Sources line. |
| R4-14 | non-blocking | SD-JOB-01 | Line 257 exercises `queued` → `failed` but not `failed` → `deleted`, though the move is in line 79. R3-9 (line 586) named SD-JOB-01 Pass; the fix changed only SD-PRIV-03 (line 365 covers it). | Open: add a `failed` → `deleted` case to SD-JOB-01 Pass. |
| R4-15 | non-blocking | F16 record, SD-HB-05 | Line 523 says "the settle retry key sentence removed from SD-HB-05"; line 130 still reads "any retry of that settle uses the same idempotency key and body under SD-HB-11" (re-added by N23, line 563). | Open: correct the F16 wording or drop the clause. |
| R4-16 | non-blocking | Points to prose | Line 404 (SD-NG-02) has two consecutive "Not in the design doc:" sentences; line 332 (SD-OUT-05) puts design-covered content ("Save all 8 pages share and download paths are claimed; busy label, timings, and live-region copy are design review only.") inside the "Not in the design doc:" sentence. | Open: merge into one list and move the scope note out of the "Not in the design doc" clause. |

Resolution: run 4 returned LOCKED with no blocking findings and 16 non-blocking findings (R4-1 to R4-16). Under the specs skill an unresolved finding blocks the lock, so the lock is not closed while these 16 findings stay open. R4-2 was addressed by this record; R4-1 and R4-3 to R4-16 are open for Ian's decision. No locked v1 decision changed.
