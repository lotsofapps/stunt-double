export const LAYOUTS = ["High-Fashion Gloss", "Indie Film Zine"] as const;
export const STYLES = [
  "K-Pop Star for a Day",
  "90s Hong Kong Cinema",
  "Paris Fashion Week",
] as const;

export type Layout = (typeof LAYOUTS)[number];
export type Style = (typeof STYLES)[number];

export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 10_485_760;
export const MAX_NAME_LENGTH = 40;
export const MAX_STORYLINE_LENGTH = 300;
export const MAX_USE_CODE_LENGTH = 256;

export function isLayout(value: string): value is Layout {
  return (LAYOUTS as readonly string[]).includes(value);
}

export function isStyle(value: string): value is Style {
  return (STYLES as readonly string[]).includes(value);
}

export interface CatalogView {
  layouts: string[];
  styles: string[];
}

export function catalogView(): CatalogView {
  return { layouts: [...LAYOUTS], styles: [...STYLES] };
}
