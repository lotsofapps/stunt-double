import { Cover } from "./Cover";
import type { Catalog, Preview } from "./types";

type Stage = "queued" | "generating" | "repeat";

export function ProgressScreen({
  stage,
  preview,
  catalog,
}: {
  stage: Stage;
  preview: Preview;
  catalog: Catalog;
}) {
  const styleName = catalog.styles.includes(preview.style)
    ? preview.style
    : (catalog.styles[0] ?? preview.style);
  const layoutName = catalog.layouts.includes(preview.layout)
    ? preview.layout
    : (catalog.layouts[0] ?? preview.layout);
  const fine =
    "You can close this page. Come back with the same link, or refresh. You’ll see this same issue, not a new one.";

  return (
    <div className="checking-screen">
      <div className="checking-cover">
        <div className="stage">
          <Cover
            styleName={styleName}
            layoutName={layoutName}
            name={preview.name}
            placeholder="art"
          />
        </div>
        <p className="photocap">The cover you put together</p>
      </div>
      <div className="checking-copy">
        {stage === "queued" ? (
          <>
            <h1>
              Your issue is <em>in line.</em>
            </h1>
            <p className="lede">
              Your photos passed and your use is held. We’ll start making it in a moment.
            </p>
            <ol className="steps">
              <li className="done">
                <span className="n">✓</span>
                <div className="stxt">Photos checked</div>
              </li>
              <li className="now">
                <span className="n">2</span>
                <div className="stxt">
                  In line
                  <small>Now</small>
                </div>
              </li>
              <li>
                <span className="n">3</span>
                <div className="stxt">Making your issue</div>
              </li>
              <li>
                <span className="n">4</span>
                <div className="stxt">Ready</div>
              </li>
            </ol>
          </>
        ) : (
          <>
            <h1>
              We’re making <em>your</em> issue.
            </h1>
            <p className="lede">
              Your photos, story and pages are coming together. This page updates by itself.
            </p>
            {stage === "repeat" && (
              <div className="note">
                <b>This is the issue you already started.</b> Opening your link again,
                refreshing, or sending twice doesn’t start a second issue or use anything extra.
              </div>
            )}
            <ol className="steps">
              <li className="done">
                <span className="n">✓</span>
                <div className="stxt">Photos checked</div>
              </li>
              <li className="done">
                <span className="n">✓</span>
                <div className="stxt">In line</div>
              </li>
              <li className="now">
                <span className="n">3</span>
                <div className="stxt">
                  Making your issue
                  <small>Now</small>
                </div>
              </li>
              <li>
                <span className="n">4</span>
                <div className="stxt">Ready</div>
              </li>
            </ol>
          </>
        )}
        <p className="fine">{fine}</p>
      </div>
    </div>
  );
}
