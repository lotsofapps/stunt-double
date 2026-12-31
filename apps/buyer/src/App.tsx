import { useState } from "react";
import { CheckingScreen } from "./CheckingScreen";
import { UploadScreen } from "./UploadScreen";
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
  | { screen: "upload"; catalog: Catalog; limits: typeof FALLBACK_LIMITS }
  | { screen: "checking"; catalog: Catalog; preview: Preview; pendingToken: string };

function initialState(): View {
  const bootstrap: Bootstrap | undefined = window.__SD_STATE__;
  if (bootstrap === undefined) {
    return { screen: "upload", catalog: FALLBACK_CATALOG, limits: FALLBACK_LIMITS };
  }
  if (bootstrap.screen === "checking") {
    return {
      screen: "checking",
      catalog: bootstrap.catalog,
      preview: bootstrap.preview,
      pendingToken: bootstrap.pendingToken,
    };
  }
  return { screen: "upload", catalog: bootstrap.catalog, limits: bootstrap.limits };
}

export function App() {
  const [view, setView] = useState<View>(initialState);
  const pill = view.screen === "upload" ? "Your cover" : "Checking";

  function onChecking(preview: Preview, pendingToken: string): void {
    window.history.replaceState(null, "", `/?pending=${encodeURIComponent(pendingToken)}`);
    setView({
      screen: "checking",
      catalog: view.catalog,
      preview,
      pendingToken,
    });
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="wordmark">
          Stunt <i>Double</i>
        </div>
        <div className="now" role="status">
          {pill}
        </div>
      </header>
      <main id="main" className="shell-main">
        {view.screen === "upload" ? (
          <UploadScreen catalog={view.catalog} limits={view.limits} onChecking={onChecking} />
        ) : (
          <CheckingScreen preview={view.preview} catalog={view.catalog} />
        )}
      </main>
    </div>
  );
}
