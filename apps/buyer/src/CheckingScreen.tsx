import { Cover } from "./Cover";
import type { Catalog, Preview } from "./types";

export function CheckingScreen({ preview, catalog }: { preview: Preview; catalog: Catalog }) {
  const styleName = catalog.styles.includes(preview.style)
    ? preview.style
    : (catalog.styles[0] ?? preview.style);
  const layoutName = catalog.layouts.includes(preview.layout)
    ? preview.layout
    : (catalog.layouts[0] ?? preview.layout);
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
        <h1>
          Checking <em>your</em> photos.
        </h1>
        <p className="lede">
          We’re looking at each photo before your use is held. This only takes a moment.
        </p>
        <ol className="steps">
          <li className="now">
            <span className="n">1</span>
            <div className="stxt">
              Checking your photos
              <small>Now</small>
            </div>
          </li>
          <li>
            <span className="n">2</span>
            <div className="stxt">In line</div>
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
        <p className="fine">
          If a photo can’t be used, you’ll come back to the cover to replace it. Your use is held
          only after every photo passes.
        </p>
      </div>
    </div>
  );
}
