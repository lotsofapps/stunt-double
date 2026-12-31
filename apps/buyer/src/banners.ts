import type { BannerCopy } from "./types";

// Copy from docs/design/buyer-experience.md §4.1. The server returns the same
// strings; these are used for checks that run as soon as a file is picked.
export function tooLargeBanner(photo: number): BannerCopy {
  return {
    title: `Photo ${photo} is too large.`,
    body: `Each photo can be up to 10 MB. Choose a smaller file for photo ${photo}.`,
  };
}

export function notImageBanner(photo: number): BannerCopy {
  return {
    title: `Photo ${photo} isn't an image.`,
    body: `Use a JPEG, PNG or WebP selfie for photo ${photo}.`,
  };
}

export function cannotOpenBanner(photo: number): BannerCopy {
  return {
    title: `Photo ${photo} can't be opened.`,
    body: `The file looks damaged. Choose another photo for photo ${photo}.`,
  };
}

export function zeroPhotoBanner(): BannerCopy {
  return {
    title: "Add your cover photo first.",
    body: "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.",
  };
}
