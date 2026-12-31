<!-- design:locked:923f5d9 2026-12-31 type=visual-design -->
# Stunt Double · buyer experience · pass 10 (locked)

**Locked:** On 2026-12-29, Ian said "Apply it to the Stunt Double repo" for this pass 10 design. Pass 10
is the locked buyer-experience design. Written 2026-12-28 by iris (design owner) from the pass 9 lock, the
readiness review, and the fix list. Pass 10 replaces pass 9's change-note form: it is
self-contained, so a dev at HEAD can build from this file and the screens without reading pass 8, pass 7,
or any uncommitted source.

Pass 9 remains the visual reference for every screen it covers. Pass 10 changes only the items marked
**Changed** or **New**; everything else restates pass 9 so nothing is lost.

## 1. Decisions locked in pass 10

The five items marked Owner in the fix list. Each is a design-owner decision, confirmed by Ian when he said "Apply it to the Stunt Double repo" on 2026-12-29.

| # | Decision | Rule |
|---|---|---|
| D1 | What "Save all 8 pages" does | Share sheet where the browser can share files; otherwise 8 separate downloads. Never an archive. Full rule §7.2. |
| D2 | Where "Back to your purchase" goes | One anchor, label stays "Back to your purchase", same destination on both error screens: the Hummingbird offer page for this service, set by configuration. Opens in the same tab. |
| D3 | Retry after failure | Failed always shows **Try again**. It returns to the upload page with photos cleared and look, layout, name and story kept. A new job and a new hold start only when the buyer submits again. Retry is allowed again after each failure for as long as Hummingbird allows a new hold; a refused hold lands on `use-unavailable`. |
| D4 | Pill sizes | **Changed.** Every pill control is at least 44 px tall on phone and 32 px tall on desktop (was ~22 px). Full rule §5. |
| D5 | Photo 1 and the catalog names | Photo 1 has **Replace cover photo** only, never Remove (a submission needs 1–3 photos, SD-IN-01). Names locked: looks K-Pop Star for a Day, 90s Hong Kong Cinema, Paris Fashion Week; layouts High-Fashion Gloss, Indie Film Zine. |

## 2. Tokens

Values in §2.1 are sampled from the pass 9 renders (PNG at 2×) unless marked "set". Values marked "set" are
fixed by this pass because the renders did not pin them. The pass 10 source is `docs/design/source/pass10/`
(edited from `docs/design/source/pass9/`): the font families are Fraunces (serif) and Outfit (sans); the
exact ground gradient stops and other exact values are in its CSS. Record them with the implementation. The
specimen's stand-in font stacks are in `specimen-pass10.html`.

### 2.1 Color

| Token | Value | Used for |
|---|---|---|
| `--ink` | `#1d1d26` (set; renders read `#18181f`) | Headings, labels, quiet button label |
| `--ink-muted` | `#4c4f5c` | Body paragraphs, fine print, captions |
| `--ink-soft` | `#5f6066` | Secondary captions ("Each of the 8 images has its own Save.") |
| `--accent` | `#8a1c46` | Italic accent word in headings, Save pill label (renders read `#7a1c40`), done step discs, selected-card ring |
| `--accent-text` | `#7a1c40` | Text on light pills and rings (contrast ≥ 6:1 on `#f8f8fa`) |
| Ground warm | `#e5dad0` top-left, `#e2dbd6` right-middle, `#e3dcd7` bottom-right | Pearl studio ground, champagne side |
| Ground cool | `#c3cfe7` top-right, `#d1d5e3` bottom-left, `#dedde5` centre | Same ground, periwinkle side |
| Page art pink | `#ffddeb` top → `#fed0e3` bottom | Cover and page previews (sample content, not UI chrome) |
| Glass card | `rgba(255,255,255,.55)` over the ground; renders ≈ `#e8e5ec`–`#f3eff6` | Timer card, story card, step rows, top bar |
| Glass card rim | hairline `rgba(34,36,52,.10)` + inner top edge `rgba(255,255,255,.7)` | Same |
| Pill fill | `#f8f8fa` | Save, Replace, Remove, Replace cover photo, "Optional" badge |
| Input fill | `rgba(255,255,255,.72)`, rim `rgba(34,36,52,.12)` | Name and storyline fields |
| Primary `.go` | `linear-gradient(rgba(36,35,48,.70), rgba(24,23,34,.74))` + `backdrop-filter: blur(22px) saturate(1.85)`; label `#ffffff` | Make my issue, Check again, Try again, Back to your purchase, Save all 8 pages |
| Quiet `.go.quiet` | `linear-gradient(rgba(255,255,255,.56), rgba(255,255,255,.40))` + `backdrop-filter: blur(22px) saturate(1.6)`; label `#1d1d26` | Download the PDF only |
| Focus ring | `2px solid #1d1d26`, offset `3px` | Every focusable control |

Garnet is not the fill of any Ready action. It stays for the italic accent word, Save labels, done step
discs and selection rings.

### 2.2 Type (set in this pass)

Families: display serif with an italic cut for the accent word and the wordmark's second word; UI sans for
everything else. The pass 9 renders show both; the exact families must be recorded with the implementation.

| Role | Phone (≤760 px) | Desktop (>760 px) | Weight / style |
|---|---|---|---|
| Wordmark "Stunt *Double*" | 22/26 | 24/28 | serif, "Double" italic |
| H1 | 36/42 | 46/54 | serif; one word or phrase per heading italic in `--accent` |
| H2 section ("Pick a look", "Phone images") | 18/24 | 18/24 | sans 700, `--ink` |
| Eyebrow ("The cover you put together") | 14/20 | 14/20 | sans 600, `--ink-muted` |
| Body | 16/24 | 16/24 | sans 400, `--ink-muted` |
| Fine print | 14/22 | 14/22 | sans 400, `--ink-muted` |
| Button label (all `.go` buttons) | 17/22 | 17/22 | sans 600 |
| Pill label (Save, Replace, Remove…) | 14/20 | 14/20 | sans 600 |
| Status pill (top bar) | 13/18 | 13/18 | sans 600, `--ink` |
| Input text | 16/24 | 16/24 | sans 400, `--ink`; placeholder `--ink-soft` |
| Counters ("3 of 40") | 14/20 | 14/20 | sans 400, `--ink-soft` |

### 2.3 Space, radius, elevation

- 4 px grid. Phone page gutter 16 px; desktop page gutter 76 px at 1280, never under 32 px.
- Desktop content width 1150 px (two columns: left ~340 px, right the rest).
- Section gap 24 px phone. Card padding 20 px phone, 24 px desktop. Card radius 28 px. Input radius 16 px.
  Page-preview radius 14 px. Pills and buttons: full capsule radius.
- Button height 48 px (pass 9 renders read 47). Pill: min-height 44 px phone / 32 px desktop (§5).
- Shadows: card `0 18px 40px rgba(40,38,60,.14)`; pill `0 6px 14px rgba(40,38,60,.16)`; primary button
  rim `rgba(255,255,255,.34)`, `inset 0 1px 1px rgba(255,255,255,.45)`, soft top glow `inset 0 -1px 1px
  rgba(255,255,255,.10)` + `0 -10px 24px rgba(255,255,255,.18)`, diffused shadow below `0 14px 26px
  rgba(30,28,46,.28)`; quiet button rim `rgba(34,36,52,.16)` + `inset 0 1px 1px rgba(255,255,255,.8)`,
  shadow `0 10px 20px rgba(40,38,60,.14)` (the shadow and gradient values are also in `specimen-pass10.html`).
- No backdrop-filter support: primary fills `#3f3e4c`, quiet `#e7e9f2`, card `#f1eef4`; everything else
  already opaque.

## 3. Layout and breakpoints (set in this pass)

| Width | Layout |
|---|---|
| ≤760 px (phone, reference 390×844) | One column, cover first. |
| 761–1023 px (tablet) | One column, content max-width 560 px centred, 32 px gutters. Same order as phone. |
| ≥1024 px (desktop, reference 1280×900) | Two columns: cover and (on Ready) timer + actions in the left; heading, steps or grid in the right. |

- Phone cover is 198×248 CSS px, at the top of the page (cover first); the Ready layout keeps that size.
- Phone Ready fold rule (pass 9, kept): both buttons and the fine print fit on the first 390×844 screen.
  In the pass 9 render the fine print ends at ~602 CSS px. The first row of page cards starts at ~669 CSS px;
  its Save pills may sit below the fold.
- Phone fine print is two lines, one sentence per line. Desktop and tablet fine print is one line when the
  column allows; it wraps as ordinary text otherwise.
- Desktop Ready: heading "Your issue is ready." sits at the top of the right column, above "Phone images".
  Left column, top to bottom: cover, timer card, Save all 8 pages, Download the PDF, fine print.
- Phone Ready, top to bottom: top bar, heading, cover, timer card, Save all 8 pages, Download the PDF,
  fine print, "Phone images" heading and caption, the grid, bottom note.

## 4. Screens and states

State names shown to the buyer stay plain words; spec job states stay internal.

| Screen | Top pill | Spec state / rule | Notes |
|---|---|---|---|
| `01-missing-link` | Link not recognised | SD-HB-01 | "This link is missing its use code." + **Back to your purchase** (D2) |
| `01b-use-unavailable` | Use unavailable | SD-HB-04 | "This use can't be used." + **Back to your purchase** (D2) |
| `02-upload-empty`, `-filled`, `-hk-zine` | Your cover | — | Photos, look, layout, story. **Changed:** pills at new size; **New:** zero-photo banner, picker-error banners (§4.1), check badge on the chosen card (§5) |
| `03-rejected` | Your cover | checking → back to upload | Banner names the photo and the problem (§4.1). **Changed:** pills at new size |
| `02b-checking` | Checking | checking | Steps 1–4, step 1 current |
| `04-queued` | In line | queued | Steps, step 2 current |
| `05-generating` | Making it | generating | Steps, steps 1–2 done, step 3 current |
| `06-repeat-same-job` | Making it | SD-HB-08 | As generating plus the "This is the issue you already started…" banner |
| `07-ready` | Ready | ready | Pass 9 hierarchy; **Changed:** Save pills at new size; **New:** busy/error states (§7) |
| `08-failed` | Not finished | failed | **Try again** → D3 |
| `09-expired` | Expired | expired / deleted | No controls |
| `10-expired-resubmit` | Expired | SD-HB-13 | Expired plus the "use is spent" banner |
| `11-download-expired` | Expired | SD-PRIV-04 | **New.** Expired screen plus the "The hour ran out." banner (§7.4) |
| `12-timer-last-minute` | Ready | ready | **New.** Ready with the timer in its last minute (§7.3) |
| `13-save-all-busy` | Ready | ready | **New.** Save all 8 pages busy, "Saving 8 images…" (§7.2); phone only |
| `14-no-photo` | Your cover | — | **New.** Zero-photo banner (§4.1) |
| `15-photo-too-large`, `16-photo-wrong-type`, `17-photo-unreadable`, `18-photo1-no-face` | Your cover | — | **New.** Banner copy variants (§4.1) |

Phone has 22 screens in all, all in `docs/design/phone/`: the 14 pass 9 screens (five re-rendered for pass
10 — the three `02` upload screens, `03-rejected` and `07-ready`) plus eight new ones for pass 10 —
`11-download-expired`, `12-timer-last-minute` and `13`–`18` (§10). The table above lists all 22 phone files
(`02` names three, and `15`–`18` are banner copy variants). Desktop has 17 screens in
`docs/design/desktop/`: the 11 pass 9 screens (five re-rendered) plus `queued`, `repeat-same-job`,
`resubmit-after-expiry`, `download-expired`, `timer-last-minute` and the one desktop banner twin
(`desktop-14-no-photo`); its layout is the phone layout mapped through §3.

### 4.1 Banners on the upload page

One banner component: glass card at the top of the left column (phone: full width under the H1; desktop:
full width of the left column), title bold `--ink` 16/22, body 16/24 `--ink-muted`. It names the photo and
the problem (SD-IN-01, SD-IN-02). Copy, with `N` the 1-based photo number:

| Case | Title | Body |
|---|---|---|
| More than one face (existing; N can be 2 or 3) | Photo N shows more than one face. | Each photo needs exactly one face: yours. Replace photo N, or remove it. Your use wasn't spent. Your other photos and choices are still here. |
| No face (N can be 2 or 3) | Photo N shows no face. | Each photo needs exactly one face: yours. Replace photo N, or remove it. Your use wasn't spent. Your other photos and choices are still here. |
| Any check failure on photo 1 | Photo 1 <problem>, with the same problem phrases: "shows more than one face", "shows no face" | Replace photo 1. Your use wasn't spent. Your look, layout and story are still here. |
| Too large (over 10,485,760 bytes) | Photo N is too large. | Each photo can be up to 10 MB. Choose a smaller file for photo N. |
| Not an image | Photo N isn't an image. | Use a JPEG, PNG or WebP selfie for photo N. |
| Cannot be opened | Photo N can't be opened. | The file looks damaged. Choose another photo for photo N. |
| No photo when Make my issue is tapped | Add your cover photo first. | Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue. |

- The file-type, too-large and unreadable banners appear as soon as the file is picked (before any check or
  submit). They replace the file with nothing; the slot stays as it was before the pick. They do not say
  "Your use wasn't spent" because no use was involved.
- The face banners appear after the check (SD-IN-02). Only one banner shows at a time; the newest replaces
  the previous one.
- **Make my issue** stays enabled with zero photos; the tap shows the zero-photo banner. Do not disable it.

## 5. Controls and states

Every interactive control has the same five states. Motion is 140 ms ease-out on background and transform;
under `prefers-reduced-motion: reduce` there is no transform and no transition.

| State | Primary `.go` | Quiet `.go.quiet` | Pill (Save, Replace, Remove, Replace cover photo) | Look/layout card |
|---|---|---|---|---|
| Rest | As §2.1 | As §2.1 | `#f8f8fa`, rim `rgba(34,36,52,.10)`, small shadow | Glass tile, ring transparent |
| Hover | Fill `rgba(36,35,48,.84)` → `rgba(24,23,34,.88)` | Fill `.74` → `.58`, rim `rgba(34,36,52,.28)` | Fill `#ffffff`, rim `rgba(34,36,52,.22)` | Ring `rgba(138,28,70,.35)` |
| Pressed | Fill `rgba(24,23,34,.86)` → `rgba(18,17,26,.90)`, `translateY(1px)` | Fill `.50` → `.36`, `translateY(1px)` | `translateY(1px)`, fill `#f1f1f4` | Ring `rgba(138,28,70,.55)` |
| Focus-visible | 2 px `#1d1d26` outline, 3 px offset | Same | Same | Same, outside the card |
| Disabled / busy | Opacity are not used for busy; busy keeps the rest fill, shows the busy label and `aria-busy="true"`, ignores taps | Same | Busy label "Saving…", ignores taps | — |
| Selected | — | — | — | 2 px ring `#8a1c46` + check badge (§ below) |

- **Selected look and layout:** the chosen card carries the ring and a 24 px disc at its top-right corner,
  `--accent` fill with a white check mark. Never a ring alone (colour is not the only cue). Markup is a
  `radiogroup` with `radio` cards (`aria-checked`); arrow keys move, Space selects.
- **Pill sizes (Changed, D4):** min-height 44 px on phone (≤760 px), 32 px on desktop (>760 px); min-width
  44 px; horizontal padding 16 px phone / 14 px desktop; capsule. This covers Save (all 8 on Ready),
  Replace, Remove, Replace cover photo, Replace photo N. The "Optional" badge is a label, not a control,
  and stays as rendered. Cards, inputs and `.go` buttons already clear 44 px.
- **Hit area:** pills keep the same visual size on desktop; their clickable area is the pill plus 4 px on
  every side, as long as neighbouring targets stay 8 px apart.
- Destructive-looking Remove uses the same pill treatment as Replace (no red).

## 6. Ready hierarchy (pass 9, kept)

Under the timer on phone; under timer and cover in the left column on desktop:

1. Primary, full width: **Save all 8 pages** (`.go`).
2. Secondary, full width, directly under it: **Download the PDF** (`.go.quiet`). Same capsule and height 48.
3. Fine print: "All 8 phone images, ready to post. The PDF is the whole issue in one file." Two lines on
   phone, one sentence per line; one line on desktop.
4. "Phone images" heading (H2), caption "Each of the 8 images has its own Save.", then the 2-column phone
   grid (4-column on desktop) of the 8 pages with label and **Save** pill on each: Cover, Page 2 … Page 8.
5. Bottom note: "Saving doesn't delete anything. You can come back and download again within the hour."

Spacing: 10 px above the primary button, 8 px between the buttons, 15 px from the quiet button to the fine
print, 21 px from the fine print to the "Phone images" heading. Timer card sits 16 px above the primary.

The timer card reads "Available for" / "52 min more" and, right-aligned, "Deleted 1 hour after your issue is
ready, even if you never download it."

## 7. Behaviour of the Ready actions (New; this is what pass 9 left open)

### 7.1 Files and names
- The 8 images are the job's 8 JPEGs at 1080×1350. The PDF is the job's 8-page PDF.
- File names: `stunt-double-issue.pdf`; `stunt-double-page-1.jpg` … `stunt-double-page-8.jpg` (page 1 is
  the cover). Each Save pill downloads its own page's JPEG with that name.
- Every download is a single file response (SD-OUT-05). No archive, ever.

### 7.2 Save all 8 pages (D1)
On tap the page fetches the 8 JPEGs, then:
- **Share path.** If `navigator.canShare` exists and accepts the 8 files (`navigator.canShare({ files })`),
  call `navigator.share({ files, title: 'Stunt Double issue' })`. This covers iPhone and Android browsers
  that support file sharing; on iPhone the share sheet offers Save 8 Images to Photos.
- **Download path.** Otherwise, start 8 single-file downloads in page order, 300 ms apart, one per JPEG.
  This is the desktop path and the fallback on any browser without file sharing.
- While working the label is **Saving 8 images…**, `aria-busy="true"`; taps are ignored. The label returns
  to **Save all 8 pages** when the share sheet closes, or 1.5 s after the last download starts (about 4 s
  total).
- A live region announces the result: "8 images saved." on share success, or "8 images sent to your
  downloads." on the download path.
- The buyer cancelled the share sheet: no message; label returns.
- Share failed or a JPEG could not be fetched: the label returns, and one error line shows under the fine
  print: "The images couldn't be prepared. Save each page below instead." Clears on the next tap.
- Nothing is deleted, and the expiry time does not change (SD-PRIV-01).

### 7.3 Timer (New)
- The page counts down from the job's expiry time (server time, not the device clock).
- The label reads "N min more" with N the whole minutes remaining rounded up, so the last full minute reads
  "1 min more"; in the last 60 seconds it reads "Under 1 min". The value never wraps to a second line; it
  keeps the timer card's width (icon-free, left column).
- When the timer reaches zero while the page is open, the screen switches to `09-expired` by itself. No
  control is shown on the expired screen.

### 7.4 Downloads and their errors (New)
- **Download the PDF** (quiet button) and each **Save** pill fetch their file, then save it. If a response
  takes longer than 150 ms, the control shows its busy label ("Preparing the PDF…", "Saving…") until the
  file is handed to the browser; taps are ignored meanwhile.
- Any download that answers `410 Gone` (SD-PRIV-04) switches the page to `11-download-expired`: the expired
  screen with one banner at the top of its card: title "The hour ran out.", body "This download didn't
  finish because the issue was deleted."
- Any other failure shows one error line in place of the bottom note: "That file didn't save. Check your
  connection and try again." It clears on the next Save. With Save all, the error line is the one in §7.2.

## 8. Other behaviour that pass 10 pins

- **Failed (D3).** `08-failed` shows **Try again** (primary `.go`, full width). Tapping it returns to the
  upload page in its empty state with look, layout, name and story kept and all photos cleared. Nothing is
  sent and no hold is made until the buyer taps **Make my issue**. If the new hold is refused the page
  shows `01b-use-unavailable`.
- **Back to your purchase (D2).** An anchor styled as the dark primary `.go` button, same label on
  `01-missing-link`, `01b-use-unavailable` and any later refused submission. Destination: the Hummingbird
  offer page for this service, one configured URL per offer: `https://<buyer-host>/buy/<link_id>`, where
  `link_id` is the offer's public buy-link id (12 characters, `[A-Za-z0-9_-]`); every buyer of the offer gets
  the same URL. Staging host is `hummingbird-buyer-sg.onrender.com`; no production buyer host exists yet.
  Same tab.
- **Copy kept verbatim** from pass 9: the expired, resubmit-after-expiry, failed, use-unavailable,
  missing-link, checking, queued, generating, repeat-same-job text; the story card labels ("Name on the
  cover", "Storyline or occasion", "3 of 40", "72 of 300", "Optional", placeholders "Add a name" /
  "An occasion or a short story, if you like"); the helper line "One face per photo, just you. JPEG, PNG or
  WebP, up to 10 MB each."; the bottom lines "We check your photos first. Your use is only held once they
  pass." (upload/checking), "You can close this page. Come back with the same link, or refresh. You'll see
  this same issue, not a new one." (in progress), and the Ready bottom note.

## 9. Accessibility (checked in pass 10)

- Contrast, sampled from the pass 9 renders: fine print 5.5:1; "Each of the 8 images…" 5.1:1; Ready bottom
  note 5.8:1; quiet button label 13.2:1; white on the dark primary 10:1. All pass AA for their size.
- Targets: `.go` buttons 48 px; pills 44 px phone / 32 px desktop; cards and inputs larger. All pass the
  24×24 WCAG 2.2 AA minimum and the 44 px phone guideline.
- Focus-visible ring on every control (§2.1, §5); keyboard order follows visual order; look and layout are
  radio groups; the timer and download results announce through live regions (`aria-live="polite"`), the
  timer not on every tick (only at 5, 1 and 0 minutes).
- Status pill and card titles are real headings; the timer card uses `<dl>` or labelled text so "Available
  for 52 min more" reads as one statement.
- Never colour alone: selected card = ring + check badge; errors = banner with words; bullets/discs use a
  check mark or number.

## 10. Screens added or re-rendered for pass 10

Rendered for pass 10 from `docs/design/source/pass10/` (edited from the pass 9 source in
`docs/design/source/pass9/`). The other pass 9 PNGs and the pass 9 folders are unchanged.

| File | Why |
|---|---|
| `phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `desktop-02-upload-empty.png`, `desktop-02-upload.png` and `desktop-02-upload-hk-zine.png` | Pill size, check badge on the chosen look and layout |
| `phone-03-rejected.png`, `desktop-03-rejected.png` | Pill size; check badge |
| `phone-07-ready.png`, `desktop-07-ready.png` | Save pills at 44 px (phone) and 32 px (desktop) |
| `phone-12-timer-last-minute.png`, `desktop-12-timer-last-minute.png` (new) | §7.3 |
| `phone-13-save-all-busy.png` (new, phone only) | "Saving 8 images…" and the busy state |
| `phone-11-download-expired.png`, `desktop-11-download-expired.png` (new) | §7.4 |
| `phone-14-no-photo.png`, `desktop-14-no-photo.png` (new) | Zero-photo banner |
| `phone-15-photo-too-large.png`, `phone-16-photo-wrong-type.png`, `phone-17-photo-unreadable.png`, `phone-18-photo1-no-face.png` (new, phone; one desktop twin of the banner is enough) | §4.1 copy variants |
| `desktop-04-queued.png`, `desktop-06-repeat-same-job.png`, `desktop-10-expired-resubmit.png` (new) | Desktop screens missing since pass 8 |
| `contact-sheet-phone.png` | Rebuilt with the new screens |

`specimen-pass10.html` beside this file (its render is `specimen-pass10.png`) shows the new pieces (states, pills, banners, check badge, copy) as HTML
over the real ground and glass. The PNGs above were rendered from `docs/design/source/pass10/`.
