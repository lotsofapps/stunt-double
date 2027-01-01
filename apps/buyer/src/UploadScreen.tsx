import {
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { submitIssue } from "./api";
import {
  cannotOpenBanner,
  notImageBanner,
  tooLargeBanner,
  zeroPhotoBanner,
} from "./banners";
import { Cover } from "./Cover";
import type { BannerCopy, Catalog, Limits, Preview } from "./types";

interface SlotPhoto {
  file: File;
  url: string;
}

function looksLikeImage(bytes: Uint8Array): boolean {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

async function precheckFile(
  file: File,
  photoNumber: number,
  maxBytes: number,
): Promise<BannerCopy | null> {
  if (file.size > maxBytes) return tooLargeBanner(photoNumber);
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!looksLikeImage(head)) return notImageBanner(photoNumber);
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
  } catch {
    return cannotOpenBanner(photoNumber);
  }
  return null;
}

function layoutSubtitle(name: string): string | undefined {
  if (name === "High-Fashion Gloss") return "Full-bleed cover";
  if (name === "Indie Film Zine") return "Wide stills and captions";
  return undefined;
}

function RadioCards(props: {
  id: string;
  options: { value: string; subtitle?: string }[];
  value: string;
  onChange: (value: string) => void;
  visual: (value: string) => ReactNode;
  className: string;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  function selectAt(index: number): void {
    const option = props.options[index];
    if (option === undefined) return;
    props.onChange(option.value);
    buttons.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (index + 1) % props.options.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index - 1 + props.options.length) % props.options.length;
    }
    if (next === null) return;
    event.preventDefault();
    selectAt(next);
  }

  const selectedIndex = props.options.findIndex((option) => option.value === props.value);
  return (
    <div id={props.id} className={props.className} role="radiogroup" aria-labelledby={`${props.id}-label`}>
      {props.options.map((option, index) => {
        const selected = option.value === props.value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : selectedIndex === -1 && index === 0 ? 0 : -1}
            className={`${props.className}-card${selected ? " sel" : ""}`}
            onClick={() => props.onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="mini" aria-hidden="true">
              {props.visual(option.value)}
              {selected && <span className="check">✓</span>}
            </span>
            <span className="card-name">{option.value}</span>
            {option.subtitle !== undefined && <span className="card-sub">{option.subtitle}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface UploadScreenProps {
  catalog: Catalog;
  limits: Limits;
  onChecking: (preview: Preview, pendingToken: string) => void;
  onRepeat: (preview: Preview, jobToken: string) => void;
  onUnavailable: (offerUrl: string) => void;
}

export function UploadScreen({
  catalog,
  limits,
  onChecking,
  onRepeat,
  onUnavailable,
}: UploadScreenProps) {
  const [cover, setCover] = useState<SlotPhoto | null>(null);
  const [extras, setExtras] = useState<SlotPhoto[]>([]);
  const [styleName, setStyleName] = useState(catalog.styles[0] ?? "K-Pop Star for a Day");
  const [layoutName, setLayoutName] = useState(catalog.layouts[0] ?? "High-Fashion Gloss");
  const [name, setName] = useState("");
  const [storyline, setStoryline] = useState("");
  const [banner, setBanner] = useState<BannerCopy | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);

  const coverInput = useRef<HTMLInputElement | null>(null);
  const extraInputs = useRef<Array<HTMLInputElement | null>>([]);

  function openCoverPicker(): void {
    coverInput.current?.click();
  }

  function openExtraPicker(index: number): void {
    extraInputs.current[index]?.click();
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>, kind: "cover" | number): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (file === undefined) return;
    const destination = kind === "cover" ? 0 : Math.min(kind, extras.length);
    const photoNumber = kind === "cover" ? 1 : destination + 2;
    const problem = await precheckFile(file, photoNumber, limits.photos.maxBytes);
    if (problem !== null) {
      setBanner(problem);
      return;
    }
    const photo: SlotPhoto = { file, url: URL.createObjectURL(file) };
    if (kind === "cover") {
      if (cover !== null) URL.revokeObjectURL(cover.url);
      setCover(photo);
    } else {
      setExtras((previous) => {
        const next = [...previous];
        if (destination < next.length) {
          const old = next[destination];
          if (old !== undefined) URL.revokeObjectURL(old.url);
          next[destination] = photo;
        } else {
          next.push(photo);
        }
        return next;
      });
    }
    setBanner(null);
  }

  function removeExtra(index: number): void {
    setExtras((previous) => {
      const removed = previous[index];
      if (removed !== undefined) URL.revokeObjectURL(removed.url);
      return previous.filter((_, position) => position !== index);
    });
    setBanner(null);
  }

  async function makeIssue(): Promise<void> {
    if (cover === null) {
      setBanner(zeroPhotoBanner());
      return;
    }
    setBusy(true);
    const result = await submitIssue({
      layout: layoutName,
      style: styleName,
      name,
      storyline,
      photos: [cover.file, ...extras.map((photo) => photo.file)],
    });
    setBusy(false);
    if (result.kind === "checking") {
      onChecking(result.preview, result.pendingToken);
      return;
    }
    if (result.kind === "repeat") {
      onRepeat(result.preview, result.jobToken);
      return;
    }
    if (result.kind === "use_unavailable") {
      onUnavailable(result.offerUrl);
      return;
    }
    if (result.kind === "rejected") {
      setAttempted(true);
    }
    setBanner(result.banner);
  }

  const photoCountText = `${Array.from(name).length} of ${limits.name}`;
  const storyCountText = `${Array.from(storyline).length} of ${limits.storyline}`;

  return (
    <div className="upload-screen">
      <h1>
        Put yourself <em>on the cover.</em>
      </h1>
      <p className="lede">Add 1–3 selfies. The look and layout you pick show up on this cover.</p>

      <div className="upload-grid">
        <section className="upload-stage-col" aria-label="Your cover">
          {banner !== null && (
            <div className="banner" role="alert">
              <div className="t">{banner.title}</div>
              <div className="b">{banner.body}</div>
            </div>
          )}

          <div className="stage">
            {cover === null ? (
              <button type="button" className="cover-hit" onClick={openCoverPicker}>
                <Cover
                  styleName={styleName}
                  layoutName={layoutName}
                  name={name}
                  placeholder="empty"
                />
              </button>
            ) : (
              <div className="cover-wrap">
                <Cover
                  styleName={styleName}
                  layoutName={layoutName}
                  name={name}
                  photoUrl={cover.url}
                  placeholder="art"
                />
                <button type="button" className="replacepill pill" onClick={openCoverPicker}>
                  Replace cover photo
                </button>
              </div>
            )}
          </div>
          <p className="photocap">
            {cover === null ? "Photo 1 · goes on the cover" : "Photo 1 · on the cover"}
            <span>
              {cover === null
                ? "Tap the cover to add your first selfie."
                : "This is the selfie in your cover."}
            </span>
          </p>

          <div className="extras dock">
            <h2>
              Extra photos <span>· optional</span>
            </h2>
            <div className="tucks">
              {[0, 1].map((index) => {
                const photo = extras[index];
                if (photo === undefined) {
                  return (
                    <div className="tuck" key={`add-${index}`}>
                      <button
                        type="button"
                        className="tuck-add"
                        onClick={() => openExtraPicker(index)}
                      >
                        <span className="pic add" aria-hidden="true">
                          +
                        </span>
                        <small>Add photo {index + 2}</small>
                      </button>
                    </div>
                  );
                }
                return (
                  <div className="tuck" key={`photo-${index}`}>
                    <div className="pic">
                      <img src={photo.url} alt="" />
                    </div>
                    <small>Photo {index + 2}</small>
                    <div className="slotacts">
                      <button
                        type="button"
                        className="pill small"
                        aria-label={`Replace photo ${index + 2}`}
                        onClick={() => openExtraPicker(index)}
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        className="pill small"
                        aria-label={`Remove photo ${index + 2}`}
                        onClick={() => removeExtra(index)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="hint">One face per photo, just you. JPEG, PNG or WebP, up to 10 MB each.</p>

          <input
            ref={coverInput}
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Choose cover photo"
            data-slot="1"
            onChange={(event) => void onPick(event, "cover")}
          />
          {[0, 1].map((index) => (
            <input
              key={`input-${index}`}
              ref={(element) => {
                extraInputs.current[index] = element;
              }}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={`Choose photo ${index + 2}`}
              data-slot={index + 2}
              onChange={(event) => void onPick(event, index)}
            />
          ))}
        </section>

        <section className="upload-choices-col">
          <div className="block">
            <h2 id="look-picker-label">Pick a look</h2>
            <p className="sub">The big cover is your preview.</p>
            <RadioCards
              id="look-picker"
              className="looks"
              value={styleName}
              onChange={setStyleName}
              options={catalog.styles.map((value) => ({ value }))}
              visual={(value) => (
                <Cover styleName={value} layoutName={layoutName} name="" placeholder="art" />
              )}
            />
          </div>

          <div className="block">
            <h2 id="layout-picker-label">Pick a layout</h2>
            <p className="sub">Your cover shows the one you picked.</p>
            <RadioCards
              id="layout-picker"
              className="layouts"
              value={layoutName}
              onChange={setLayoutName}
              options={catalog.layouts.map((value) => {
                const subtitle = layoutSubtitle(value);
                return subtitle === undefined ? { value } : { value, subtitle };
              })}
              visual={(value) => (
                <Cover styleName={styleName} layoutName={value} name="" placeholder="art" />
              )}
            />
          </div>

          <div className="storybox sheet">
            <h2>
              Your story <span className="optional">Optional</span>
            </h2>
            <p className="story-lede">
              A name or a line of your own, if you want one. Leave both blank and the issue still
              works.
            </p>
            <div className="field">
              <label htmlFor="name-on-cover">
                <span>Name on the cover</span>
                <span className="counter">{photoCountText}</span>
              </label>
              <input
                id="name-on-cover"
                type="text"
                autoComplete="off"
                value={name}
                placeholder="Add a name"
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="storyline">
                <span>Storyline or occasion</span>
                <span className="counter">{storyCountText}</span>
              </label>
              <textarea
                id="storyline"
                rows={3}
                value={storyline}
                placeholder="An occasion or a short story, if you like"
                onChange={(event) => setStoryline(event.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="go"
            aria-busy={busy}
            disabled={busy}
            onClick={() => void makeIssue()}
          >
            {attempted ? "Check again" : "Make my issue"}
          </button>
          <p className="fine">We check your photos first. Your use is only held once they pass.</p>
        </section>
      </div>
    </div>
  );
}
