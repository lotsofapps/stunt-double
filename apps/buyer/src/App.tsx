import { useEffect, useState } from "react";
import { CheckingScreen } from "./CheckingScreen";
import { ProgressScreen } from "./ProgressScreen";
import { UploadScreen } from "./UploadScreen";
import { UseUnavailableScreen } from "./UseUnavailableScreen";
import type { Bootstrap, Catalog, Preview } from "./types";

const FALLBACK_CATALOG: Catalog = {
  layouts: ["High-Fashion Gloss", "Indie Film Zine"],
  styles: ["K-Pop Star for a Day", "90s Hong Kong Cinema", "Paris Fashion Week"],
};

const FALLBACK_LIMITS = {
  name: 40,
  storyline: 300,
  photos: { min: 1, max: 3, maxBytes: 10_485_760 },
};

type View =
  | {
      screen: "upload";
      catalog: Catalog;
      limits: typeof FALLBACK_LIMITS;
      offerUrl: string;
    }
  | { screen: "checking"; catalog: Catalog; preview: Preview; pendingToken: string }
  | {
      screen: "queued" | "generating" | "repeat";
      catalog: Catalog;
      preview: Preview;
      jobToken: string;
    }
  | { screen: "use_unavailable"; offerUrl: string };

function initialState(): View {
  const bootstrap: Bootstrap | undefined = window.__SD_STATE__;
  if (bootstrap === undefined) {
    return {
      screen: "upload",
      catalog: FALLBACK_CATALOG,
      limits: FALLBACK_LIMITS,
      offerUrl: "/",
    };
  }
  if (bootstrap.screen === "checking") {
    return {
      screen: "checking",
      catalog: bootstrap.catalog,
      preview: bootstrap.preview,
      pendingToken: bootstrap.pendingToken,
    };
  }
  if (bootstrap.screen === "use_unavailable") {
    return { screen: "use_unavailable", offerUrl: bootstrap.offerUrl };
  }
  if (bootstrap.screen === "upload") {
    return {
      screen: "upload",
      catalog: bootstrap.catalog,
      limits: bootstrap.limits,
      offerUrl: bootstrap.offerUrl,
    };
  }
  return {
    screen: bootstrap.screen,
    catalog: bootstrap.catalog,
    preview: bootstrap.preview,
    jobToken: bootstrap.jobToken,
  };
}

function pillFor(view: View): string {
  if (view.screen === "upload") return "Your cover";
  if (view.screen === "checking") return "Checking";
  if (view.screen === "queued") return "In line";
  if (view.screen === "use_unavailable") return "Use unavailable";
  return "Making it";
}

export function App() {
  const [view, setView] = useState<View>(initialState);
  const pendingToken = view.screen === "checking" ? view.pendingToken : undefined;

  useEffect(() => {
    if (pendingToken === undefined) return;
    let stopped = false;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const response = await fetch(
            `/v1/status?pending_token=${encodeURIComponent(pendingToken)}`,
            { credentials: "same-origin" },
          );
          if (stopped) return;
          if (response.status === 200) {
            const body = (await response.json()) as { state?: unknown };
            if (body.state === "checking") return;
          }
          window.location.reload();
        } catch {
          // Keep polling; the page stays on checking.
        }
      })();
    }, 500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [pendingToken]);

  function onChecking(preview: Preview, token: string, catalog: Catalog): void {
    window.history.replaceState(null, "", `/?pending=${encodeURIComponent(token)}`);
    setView({ screen: "checking", catalog, preview, pendingToken: token });
  }

  function onRepeat(preview: Preview, jobToken: string, catalog: Catalog): void {
    window.history.replaceState(null, "", `/?job_token=${encodeURIComponent(jobToken)}`);
    setView({ screen: "repeat", catalog, preview, jobToken });
  }

  function onUnavailable(offerUrl: string): void {
    window.history.replaceState(null, "", "/");
    setView({ screen: "use_unavailable", offerUrl });
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="wordmark">
          Stunt <i>Double</i>
        </div>
        <div className="now" role="status">
          {pillFor(view)}
        </div>
      </header>
      <main id="main" className="shell-main">
        {view.screen === "upload" && (
          <UploadScreen
            catalog={view.catalog}
            limits={view.limits}
            onChecking={(preview, token) => onChecking(preview, token, view.catalog)}
            onRepeat={(preview, jobToken) => onRepeat(preview, jobToken, view.catalog)}
            onUnavailable={onUnavailable}
          />
        )}
        {view.screen === "checking" && (
          <CheckingScreen preview={view.preview} catalog={view.catalog} />
        )}
        {(view.screen === "queued" ||
          view.screen === "generating" ||
          view.screen === "repeat") && (
          <ProgressScreen
            stage={view.screen}
            preview={view.preview}
            catalog={view.catalog}
          />
        )}
        {view.screen === "use_unavailable" && (
          <UseUnavailableScreen offerUrl={view.offerUrl} />
        )}
      </main>
    </div>
  );
}
