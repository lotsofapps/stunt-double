# Pass 10 design source

This folder is the pass 10 HTML, CSS, and Python source, edited from
`docs/design/source/pass9/`. It renders the pass 10 screen PNGs in
`docs/design/phone/` and `docs/design/desktop/`. `docs/design/source/pass9/` is
left untouched as the pass 9 reference.

## Pages

Each `phone-*.html` and `desktop-*.html` page is a self-contained screen (CSS is
inlined from `app.css`). `pages.py` generates them; the checked-in HTML is what
the PNGs were rendered from. To regenerate the HTML after a change:

```sh
python3 docs/design/source/pass10/pages.py
```

Screens rendered for pass 10:

- Phone (22): `01-missing-link`, `01b-use-unavailable`, `02-upload-empty`,
  `02-upload-filled`, `02-upload-hk-zine`, `02b-checking`, `03-rejected`,
  `04-queued`, `05-generating`, `06-repeat-same-job`, `07-ready`,
  `08-failed`, `09-expired`, `10-expired-resubmit`, `11-download-expired`,
  `12-timer-last-minute`, `13-save-all-busy`, `14-no-photo`,
  `15-photo-too-large`, `16-photo-wrong-type`, `17-photo-unreadable`,
  `18-photo1-no-face`.
- Desktop (17): `01-missing-link`, `01b-use-unavailable`, `02-upload-empty`,
  `02-upload`, `02-upload-hk-zine`, `02b-checking`, `03-rejected`,
  `04-queued`, `05-generating`, `06-repeat-same-job`, `07-ready`,
  `08-failed`, `09-expired`, `10-expired-resubmit`, `11-download-expired`,
  `12-timer-last-minute`, `14-no-photo`.

The folder also holds HTML for the pass 9 screens that pass 10 did not
re-render (for example `phone-04-queued`, `phone-08-failed`, `desktop-05-generating`);
their pass 9 PNGs in `docs/design/` stay unchanged. The screens rendered for
pass 10 are the ones listed in `docs/design/buyer-experience.md` §10.

## Fonts

The pages name `Fraunces` (serif display, with its italic cut) and `Outfit`
(sans) by family only; there is no `@font-face` or web import. The font files
are not committed. Install them locally before rendering, for example the
variable TTFs `Fraunces.ttf`, `Fraunces-Italic.ttf` and `Outfit.ttf` into
`~/Library/Fonts`, and check that fontconfig sees them:

```sh
fc-match Fraunces
fc-match Outfit
```

## Rendering

Requirements on this Mac: Google Chrome at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (override with
the `CHROME` env var), plus Python packages `pillow` and `websocket-client`
(not in system Python; use `uv`). Run from the repository root.

`shot.py <html> <png> <css-width> <min-height>` drives headless Chrome over the
DevTools protocol at device scale factor 2, trims below the endmark the same
way the pass 9 script did, and writes the PNG.

Phone screens (390 px wide, 844 px minimum height):

```sh
uv run --with pillow --with websocket-client python docs/design/source/pass10/shot.py \
  docs/design/source/pass10/phone-07-ready.html docs/design/phone/phone-07-ready.png 390 844
```

Desktop screens (1280 px wide, 900 px minimum height):

```sh
uv run --with pillow --with websocket-client python docs/design/source/pass10/shot.py \
  docs/design/source/pass10/desktop-07-ready.html docs/design/desktop/desktop-07-ready.png 1280 900
```

The same commands re-rendered the other pass 10 PNGs by swapping the page name
and output path (for example `phone-02-upload-empty.html` →
`docs/design/phone/phone-02-upload-empty.png`, or
`desktop-14-no-photo.html` → `docs/design/desktop/desktop-14-no-photo.png`).

The phone contact sheet (`docs/design/contact-sheet-phone.png`, 22 screens)
uses `sheet.py`, which needs only `pillow` and reads the fonts through
`fc-match`:

```sh
uv run --with pillow python docs/design/source/pass10/sheet.py
```
