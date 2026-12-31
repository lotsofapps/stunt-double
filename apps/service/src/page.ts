import type { CatalogView } from "./catalog.js";
import { MAX_NAME_LENGTH, MAX_PHOTO_BYTES, MAX_PHOTOS, MAX_STORYLINE_LENGTH, MIN_PHOTOS } from "./catalog.js";
import type { PendingSubmission } from "./intake.js";

export interface UploadPageState {
  screen: "upload";
  catalog: CatalogView;
  limits: {
    name: number;
    storyline: number;
    photos: { min: number; max: number; maxBytes: number };
  };
}

export interface CheckingPageState {
  screen: "checking";
  pendingToken: string;
  preview: PendingSubmission["preview"];
  catalog: CatalogView;
}

export type PageState = UploadPageState | CheckingPageState;

export function uploadPageState(catalog: CatalogView): UploadPageState {
  return {
    screen: "upload",
    catalog,
    limits: {
      name: MAX_NAME_LENGTH,
      storyline: MAX_STORYLINE_LENGTH,
      photos: { min: MIN_PHOTOS, max: MAX_PHOTOS, maxBytes: MAX_PHOTO_BYTES },
    },
  };
}

export function checkingPageState(
  catalog: CatalogView,
  pending: PendingSubmission,
): CheckingPageState {
  return {
    screen: "checking",
    pendingToken: pending.token,
    preview: pending.preview,
    catalog,
  };
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Safe to embed inside a <script> element.
export function serializeForScript(value: unknown): string {
  const json = JSON.stringify(value);
  return json.replace(/[<>&\u2028\u2029]/g, (character) => {
    return `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}

export function stylesheetLinks(indexHtml: string): string {
  const links: string[] = [];
  for (const match of indexHtml.matchAll(/<link\b[^>]*href="([^"]+\.css)"[^>]*>/g)) {
    const tag = match[0];
    links.push(tag);
  }
  return links.join("\n");
}

export function renderAppPage(
  indexHtml: string,
  state: PageState,
  cleanPath?: string,
): string {
  const scripts: string[] = [`<script>window.__SD_STATE__=${serializeForScript(state)};</script>`];
  if (cleanPath !== undefined) {
    scripts.push(`<script>history.replaceState(null,"",${serializeForScript(cleanPath)});</script>`);
  }
  const marker = "</head>";
  const index = indexHtml.indexOf(marker);
  if (index === -1) {
    throw new Error("Buyer index.html is missing </head>");
  }
  return `${indexHtml.slice(0, index)}${scripts.join("")}${indexHtml.slice(index)}`;
}

export function renderMissingLinkPage(indexHtml: string, offerPageUrl: string): string {
  const href = escapeHtml(offerPageUrl);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="referrer" content="no-referrer" />
<title>Stunt Double</title>
${stylesheetLinks(indexHtml)}
</head>
<body>
<div id="root">
  <div class="shell">
    <header class="topbar">
      <div class="wordmark">Stunt <i>Double</i></div>
      <div class="now" role="status">Link not recognised</div>
    </header>
    <main id="main" class="shell-main">
      <section class="state-screen">
        <h1>This link is <em>missing</em> its use code.</h1>
        <p class="lede">Stunt Double opens from the use link you get after paying. Open that link again from your purchase.</p>
        <a class="go" href="${href}">Back to your purchase</a>
      </section>
    </main>
  </div>
</div>
</body>
</html>
`;
}

export function renderNotFoundPage(indexHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="referrer" content="no-referrer" />
<title>Stunt Double</title>
${stylesheetLinks(indexHtml)}
</head>
<body>
<div id="root">
  <div class="shell">
    <header class="topbar">
      <div class="wordmark">Stunt <i>Double</i></div>
    </header>
    <main id="main" class="shell-main">
      <section class="state-screen">
        <h1>This page <em>can't be found.</em></h1>
      </section>
    </main>
  </div>
</div>
</body>
</html>
`;
}
