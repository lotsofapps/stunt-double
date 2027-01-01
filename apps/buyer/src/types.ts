export interface Catalog {
  layouts: string[];
  styles: string[];
}

export interface Limits {
  name: number;
  storyline: number;
  photos: { min: number; max: number; maxBytes: number };
}

export interface Preview {
  name: string;
  storyline?: string;
  style: string;
  layout: string;
}

export interface BannerCopy {
  title: string;
  body: string;
}

export type Bootstrap =
  | { screen: "upload"; catalog: Catalog; limits: Limits; offerUrl: string }
  | {
      screen: "checking";
      pendingToken: string;
      preview: Preview;
      catalog: Catalog;
      offerUrl: string;
    }
  | { screen: "queued" | "generating" | "repeat"; jobToken: string; preview: Preview; catalog: Catalog }
  | { screen: "use_unavailable"; offerUrl: string };

declare global {
  interface Window {
    __SD_STATE__?: Bootstrap;
  }
}
