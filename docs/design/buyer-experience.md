# Stunt Double · buyer experience · pass 8

Pass 8 keeps the pass 7 direction (pearl / alabaster-mist studio ground, champagne and periwinkle light pools, Liquid Glass chrome, charcoal ink, deep garnet accent, cover-first layout) and fixes the primary button Ian flagged. Pass 7 and earlier passes, the spec, and git repos were not modified.

## Primary buttons

The dark CTA (`Make my issue`, `Check again`, `Try again`, `Back to your purchase`) and the garnet `Download the PDF` had a white gloss layer that stopped at 50% of the button height. That hard horizontal line read as old glossy plastic.

- Removed that mid-button gloss layer completely. There is no horizontal seam on any primary button.
- Dark CTA: smoked obsidian glass, `rgba(36,35,48,.70)` to `rgba(24,23,34,.74)`, `backdrop-filter: blur(22px) saturate(1.85)`. The pearl ground lightens it slightly compared with pass 7, and white text stays crisp.
- `Download the PDF`: deep garnet glass, `rgba(138,28,70,.76)` to `rgba(116,22,58,.78)`, same blur and saturation.
- Depth now comes from the edge: a `1px` hairline rim at `rgba(255,255,255,.34)` (`.38` on garnet), inset top highlight `inset 0 1px 1px rgba(255,255,255,.45)`, faint inset bottom highlight `rgba(255,255,255,.10)`, a soft top glow that fades out with no edge, and a diffused shadow underneath.

## Small polish

- Completed step discs (`Photos checked`, `In line`) and the current-step disc had no hard band, but they were nearly opaque with a glossy cap. They now use the same smooth translucent glass and rim as the buttons.
- `phone-03-rejected` and `desktop-03-rejected`: the rejected slot is widened to fit Replace and Remove, and its 68px thumbnail was left-aligned inside it, so "Photo 2" and the pills sat right of the thumbnail. The thumbnail is now centered, and the caption, thumbnail and pills line up.
- `phone-09-expired` and the other quiet states: the body paragraph inherited the shared glass `backdrop-filter`, which drew a faint rectangle behind the text inside the sheet. The paragraph is plain text now.

## Unchanged

Copy, flow, states, cover treatment, and the rest of the glass system are the same as pass 7. The open questions from pass 7 still stand: whether the recovery button names Hummingbird, whether photo 1 can be removed, and the final style and layout names.

## Files

Phone: `phone/phone-01-missing-link.png`, `phone-01b-use-unavailable.png`, `phone-02-upload-empty.png`, `phone-02-upload-filled.png`, `phone-02-upload-hk-zine.png`, `phone-02b-checking.png`, `phone-03-rejected.png`, `phone-04-queued.png`, `phone-05-generating.png`, `phone-06-repeat-same-job.png`, `phone-07-ready.png`, `phone-08-failed.png`, `phone-09-expired.png`, `phone-10-expired-resubmit.png`.

Desktop: `desktop/desktop-01-missing-link.png`, `desktop-01b-use-unavailable.png`, `desktop-02-upload-empty.png`, `desktop-02-upload.png`, `desktop-02-upload-hk-zine.png`, `desktop-02b-checking.png`, `desktop-03-rejected.png`, `desktop-05-generating.png`, `desktop-07-ready.png`, `desktop-08-failed.png`, `desktop-09-expired.png`.

Overview: `contact-sheet-phone.png`. Button close-ups (3x renders): `button-closeup-make-issue.png`, `button-closeup-pdf.png`. Source: `src/`.

## Screens

Relative paths below are from this file, so the images render on GitHub.

### Overview

![Phone contact sheet for pass 8 buyer screens](contact-sheet-phone.png)

### Button close-ups

![Make my issue button, smoked obsidian glass with no mid-button gloss seam](button-closeup-make-issue.png)

![Download the PDF button, deep garnet glass with no mid-button gloss seam](button-closeup-pdf.png)

### Key phone screens

![Phone: missing use code](phone/phone-01-missing-link.png)

![Phone: upload page with cover, look, layout, and story filled](phone/phone-02-upload-filled.png)

![Phone: photo 2 rejected for more than one face](phone/phone-03-rejected.png)

![Phone: generating the issue](phone/phone-05-generating.png)

![Phone: issue ready, with PDF download and separate JPEG saves](phone/phone-07-ready.png)

![Phone: issue could not be finished](phone/phone-08-failed.png)

![Phone: issue expired and no longer available](phone/phone-09-expired.png)

### Key desktop screens

![Desktop: upload page with cover, look, layout, and story filled](desktop/desktop-02-upload.png)

![Desktop: photo 2 rejected for more than one face](desktop/desktop-03-rejected.png)

![Desktop: generating the issue](desktop/desktop-05-generating.png)

![Desktop: issue ready, with PDF download and separate JPEG saves](desktop/desktop-07-ready.png)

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
