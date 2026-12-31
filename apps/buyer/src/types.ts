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
  | { screen: "upload"; catalog: Catalog; limits: Limits }
  | { screen: "checking"; pendingToken: string; preview: Preview; catalog: Catalog };

declare global {
  interface Window {
    __SD_STATE__?: Bootstrap;
  }
}
