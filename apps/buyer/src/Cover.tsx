export function styleClass(styleName: string): string {
  if (styleName === "90s Hong Kong Cinema") return "style-hk";
  if (styleName === "Paris Fashion Week") return "style-paris";
  return "style-kpop";
}

export function layoutClass(layoutName: string): string {
  return layoutName === "Indie Film Zine" ? "zine" : "gloss";
}

function MiniPortrait() {
  return (
    <svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <circle cx="100" cy="108" r="68" fill="var(--cov-glow)" opacity=".45" />
      <rect x="90" y="118" width="20" height="28" rx="6" fill="#e6b89a" />
      <path d="M34 250c6-52 28-80 66-80s60 28 66 80z" fill="var(--cov-shirt)" />
      <ellipse cx="100" cy="90" rx="32" ry="38" fill="#e6b89a" />
      <path
        d="M64 94c-2-42 18-60 38-60s40 18 36 60c-4-18-10-28-20-32-14 10-32 12-46 6-4 8-6 16-8 26z"
        fill="var(--cov-hair)"
      />
    </svg>
  );
}

export interface CoverProps {
  styleName: string;
  layoutName: string;
  name: string;
  photoUrl?: string | undefined;
  placeholder: "empty" | "art";
}

export function Cover({ styleName, layoutName, name, photoUrl, placeholder }: CoverProps) {
  const zine = layoutClass(layoutName) === "zine";
  const starline = `Starring ${name === "" ? "you" : name}`;
  return (
    <div className={`cover ${layoutClass(layoutName)} ${styleClass(styleName)}`}>
      <div className="mast">{zine ? "Stunt Double" : <>Stunt <i>Double</i></>}</div>
      {photoUrl !== undefined && photoUrl !== "" ? (
        <div className="arch">
          <img src={photoUrl} alt="" />
        </div>
      ) : placeholder === "empty" ? (
        <div className="arch empty">
          <div className="plus" aria-hidden="true">+</div>
          <b>Add your photo</b>
          <span>Your selfie goes here</span>
        </div>
      ) : (
        <div className="arch">
          <MiniPortrait />
        </div>
      )}
      {zine && (
        <div className="ztitle">
          star
          <br />
          for a day
        </div>
      )}
      <div className="starline">{starline}</div>
      {zine && <div className="zcap">She steps into the light.</div>}
    </div>
  );
}
