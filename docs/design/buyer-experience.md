# Stunt Double · buyer experience · pass 9

**Locked:** On Dec 28, 2026, Ian said "Lets lock it" for this pass 9 Ready hierarchy. Pass 9 is the locked buyer-experience design. Later the same day he asked to replace the pass 8 design on PR 1 with this locked pass 9.

Pass 9 changes only the Ready screens. Everything else is the pass 8 design: pearl-mist studio ground, champagne and periwinkle light pools, Liquid Glass chrome, charcoal ink, cover-first layout, and the pass 8 button material with no horizontal gloss seam. Pass 8 and earlier passes were not modified. `docs/spec.md` is unchanged.

## Decision

On Dec 28, 2026, Ian decided that the PDF stays in v1 but becomes the secondary action. Saving the 8 phone images (JPEGs, 1080×1350) is the primary action, because people post and share images, not PDFs. The PDF remains a keepsake and print download.

The spec still requires separate PDF and JPEG downloads, with no ZIP. **"Save all 8 pages" hands over the 8 JPEGs, not a zip.** On iPhone, the share sheet can save those 8 images straight to Photos.

## New hierarchy on Ready

Under the timer (phone), and under the timer and cover in the left column (desktop):

1. Primary, full width: **Save all 8 pages**
2. Secondary, full width, directly under it: **Download the PDF**
3. Fine print: **All 8 phone images, ready to post. The PDF is the whole issue in one file.**
4. The existing **Phone images** grid, with each page's own **Save**. The individual Saves are unchanged.

The garnet `Download the PDF` button from pass 8 is gone from Ready. Garnet is no longer used for a Ready action.

## Button treatments

- **Save all 8 pages** uses the pass 8 smoked obsidian primary glass (`.go`), the same treatment as `Make my issue`: `rgba(36,35,48,.70)` to `rgba(24,23,34,.74)`, `backdrop-filter: blur(22px) saturate(1.85)`, white label, `1px` hairline rim at `rgba(255,255,255,.34)`, inset top highlight, soft top glow with no seam, diffused shadow underneath.
- **Download the PDF** is quiet translucent light glass (`.go.quiet`): white at about `.56` to `.40` opacity over the pearl ground, charcoal label `#1d1d26`, hairline rim `rgba(34,36,52,.16)` with a soft inner white edge, and a lighter shadow. Same capsule shape and height as the primary, so it reads as a real button, but clearly less prominent. Not garnet, and not a text link.

## Layout notes

- Phone: the cover stays the pass 8 size (198×248 CSS px) and in the same position. Both buttons and the fine print are fully visible on the first 390×844 screen without scrolling. The extra button pushes the first row of page Saves below the fold; the tops of the Cover and Page 2 images still show. The gaps around the button pair were tightened slightly (10px above the primary, 8px between the buttons) instead of shrinking the cover.
- Phone fine print is set as two lines, one sentence per line, so it does not break mid-phrase. Desktop keeps it on one line.
- Desktop: the pair sits in the left column under the timer. The right-side grid is unchanged.

## Unchanged

Copy outside the Ready actions, flow, states, cover treatment, and the rest of the glass system are the same as pass 8. Every screen other than `phone-07-ready` and `desktop-07-ready` is pixel-identical to pass 8.

## Files

Phone: `phone/phone-01-missing-link.png`, `phone-01b-use-unavailable.png`, `phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `phone-02b-checking.png`, `phone-03-rejected.png`, `phone-04-queued.png`, `phone-05-generating.png`, `phone-06-repeat-same-job.png`, `phone-07-ready.png`, `phone-08-failed.png`, `phone-09-expired.png`, `phone-10-expired-resubmit.png`.

Desktop: `desktop/desktop-01-missing-link.png`, `desktop-01b-use-unavailable.png`, `desktop-02-upload-empty.png`, `desktop-02-upload.png`, `desktop-02-upload-hk-zine.png`, `desktop-02b-checking.png`, `desktop-03-rejected.png`, `desktop-05-generating.png`, `desktop-07-ready.png`, `desktop-08-failed.png`, `desktop-09-expired.png`.

Overview: `contact-sheet-phone.png` (labelled pass 9). Close-up of the new Ready button pair, 3x render: `button-closeup-ready-actions.png`. The pass 8 close-up `button-closeup-make-issue.png` still applies to the primary button material. The pass 8 close-up of the garnet `Download the PDF` button is superseded on Ready and is not included here.

## Screens

Relative paths below are from this file, so the images render on GitHub.

### Overview

![Phone contact sheet for pass 9 buyer screens](contact-sheet-phone.png)

### Button close-ups

![Make my issue button, smoked obsidian glass with no mid-button gloss seam](button-closeup-make-issue.png)

![Ready actions: Save all 8 pages as the smoked obsidian primary, Download the PDF as quiet light glass](button-closeup-ready-actions.png)

### Key phone screens

![Phone: missing use code](phone/phone-01-missing-link.png)

![Phone: upload page with cover, look, layout, and story filled](phone/phone-02-upload-filled.png)

![Phone: photo 2 rejected for more than one face](phone/phone-03-rejected.png)

![Phone: generating the issue](phone/phone-05-generating.png)

![Phone: issue ready, with Save all 8 pages primary and Download the PDF secondary](phone/phone-07-ready.png)

![Phone: issue could not be finished](phone/phone-08-failed.png)

![Phone: issue expired and no longer available](phone/phone-09-expired.png)

### Key desktop screens

![Desktop: upload page with cover, look, layout, and story filled](desktop/desktop-02-upload.png)

![Desktop: photo 2 rejected for more than one face](desktop/desktop-03-rejected.png)

![Desktop: generating the issue](desktop/desktop-05-generating.png)

![Desktop: issue ready, with Save all 8 pages primary and Download the PDF secondary](desktop/desktop-07-ready.png)

![Desktop: issue could not be finished](desktop/desktop-08-failed.png)

![Desktop: issue expired and no longer available](desktop/desktop-09-expired.png)

### All phone screens

- [Missing use code](phone/phone-01-missing-link.png)
- [Use unavailable](phone/phone-01b-use-unavailable.png)
- [Upload empty](phone/phone-02-upload-empty.png)
- [Upload filled](phone/phone-02-upload-filled.png)
- [Upload, Indie Film Zine](phone/phone-02-upload-hk-zine.png)
- [Checking photos](phone/phone-02b-checking.png)
- [Rejected photo](phone/phone-03-rejected.png)
- [Queued](phone/phone-04-queued.png)
- [Generating](phone/phone-05-generating.png)
- [Repeat submit, same job](phone/phone-06-repeat-same-job.png)
- [Ready](phone/phone-07-ready.png)
- [Failed](phone/phone-08-failed.png)
- [Expired](phone/phone-09-expired.png)
- [Resubmit after expiry](phone/phone-10-expired-resubmit.png)

### All desktop screens

- [Missing use code](desktop/desktop-01-missing-link.png)
- [Use unavailable](desktop/desktop-01b-use-unavailable.png)
- [Upload empty](desktop/desktop-02-upload-empty.png)
- [Upload filled](desktop/desktop-02-upload.png)
- [Upload, Indie Film Zine](desktop/desktop-02-upload-hk-zine.png)
- [Checking photos](desktop/desktop-02b-checking.png)
- [Rejected photo](desktop/desktop-03-rejected.png)
- [Generating](desktop/desktop-05-generating.png)
- [Ready](desktop/desktop-07-ready.png)
- [Failed](desktop/desktop-08-failed.png)
- [Expired](desktop/desktop-09-expired.png)
