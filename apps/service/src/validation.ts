import {
  cannotOpenBanner,
  chooseLookLayoutBanner,
  multiFaceBanner,
  noFaceBanner,
  notImageBanner,
  nameTooLongBanner,
  storylineTooLongBanner,
  tooLargeBanner,
  tooManyPhotosBanner,
  unknownLayoutBanner,
  unknownStyleBanner,
  zeroPhotoBanner,
  type Banner,
} from "./banners.js";
import {
  MAX_NAME_LENGTH,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  MAX_STORYLINE_LENGTH,
  isLayout,
  isStyle,
  type Layout,
  type Style,
} from "./catalog.js";
import {
  decodeForFaceDetection,
  ImageDecodeError,
  type FaceDetector,
} from "./face.js";

export interface UploadedPhoto {
  data: Uint8Array;
}

export interface SubmissionInput {
  photos: UploadedPhoto[];
  layout: string | undefined;
  style: string | undefined;
  name: string | undefined;
  storyline: string | undefined;
}

export interface AcceptedSubmission {
  layout: Layout;
  style: Style;
  name: string;
  storyline: string;
}

export type SubmissionCheck =
  | { ok: true; value: AcceptedSubmission }
  | { ok: false; banner: Banner };

export type ImageKind = "jpeg" | "png" | "webp";

export function sniffImageKind(bytes: Uint8Array): ImageKind | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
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
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return undefined;
}

export function characterCount(text: string): number {
  return Array.from(text).length;
}

function rejected(banner: Banner): SubmissionCheck {
  return { ok: false, banner };
}

export async function validateSubmission(
  input: SubmissionInput,
  deps: { detector: FaceDetector },
): Promise<SubmissionCheck> {
  if (input.photos.length === 0) {
    return rejected(zeroPhotoBanner());
  }
  if (input.photos.length > MAX_PHOTOS) {
    return rejected(tooManyPhotosBanner(MAX_PHOTOS + 1));
  }

  for (let index = 0; index < input.photos.length; index += 1) {
    const photo = input.photos[index];
    if (photo === undefined) continue;
    const number = index + 1;
    if (photo.data.length > MAX_PHOTO_BYTES) {
      return rejected(tooLargeBanner(number));
    }
    if (sniffImageKind(photo.data) === undefined) {
      return rejected(notImageBanner(number));
    }
    let rgb: Uint8Array;
    try {
      rgb = await decodeForFaceDetection(photo.data);
    } catch (error) {
      if (error instanceof ImageDecodeError) {
        return rejected(cannotOpenBanner(number));
      }
      throw error;
    }
    const faces = await deps.detector.detect(rgb);
    if (faces === 0) {
      return rejected(noFaceBanner(number));
    }
    if (faces > 1) {
      return rejected(multiFaceBanner(number));
    }
  }

  if (input.layout === undefined || input.style === undefined) {
    return rejected(chooseLookLayoutBanner());
  }
  if (!isLayout(input.layout)) {
    return rejected(unknownLayoutBanner());
  }
  if (!isStyle(input.style)) {
    return rejected(unknownStyleBanner());
  }

  const name = input.name ?? "";
  const storyline = input.storyline ?? "";
  if (characterCount(name) > MAX_NAME_LENGTH) {
    return rejected(nameTooLongBanner());
  }
  if (characterCount(storyline) > MAX_STORYLINE_LENGTH) {
    return rejected(storylineTooLongBanner());
  }

  return {
    ok: true,
    value: { layout: input.layout, style: input.style, name, storyline },
  };
}
