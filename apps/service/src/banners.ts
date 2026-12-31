// Banner copy from docs/design/buyer-experience.md §4.1, plus the picker and
// text-limit refusals for SD-IN-03 and SD-IN-04.

export interface Banner {
  readonly title: string;
  readonly body: string;
}

const PHOTO_ONE_FACE_BODY =
  "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.";

function otherPhotoFaceBody(photo: number): string {
  return `Each photo needs exactly one face: yours. Replace photo ${photo}, or remove it. Your use wasn't spent. Your other photos and choices are still here.`;
}

export function multiFaceBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} shows more than one face.`,
    body: photo === 1 ? PHOTO_ONE_FACE_BODY : otherPhotoFaceBody(photo),
  };
}

export function noFaceBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} shows no face.`,
    body: photo === 1 ? PHOTO_ONE_FACE_BODY : otherPhotoFaceBody(photo),
  };
}

export function tooLargeBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} is too large.`,
    body: `Each photo can be up to 10 MB. Choose a smaller file for photo ${photo}.`,
  };
}

export function notImageBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} isn't an image.`,
    body: `Use a JPEG, PNG or WebP selfie for photo ${photo}.`,
  };
}

export function cannotOpenBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} can't be opened.`,
    body: `The file looks damaged. Choose another photo for photo ${photo}.`,
  };
}

export function zeroPhotoBanner(): Banner {
  return {
    title: "Add your cover photo first.",
    body: "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.",
  };
}

export function tooManyPhotosBanner(photo: number): Banner {
  return {
    title: `Photo ${photo} is one photo too many.`,
    body: `An issue takes up to 3 selfies. Remove photo ${photo} to continue.`,
  };
}

export function chooseLookLayoutBanner(): Banner {
  return {
    title: "Pick a look and a layout.",
    body: "Choose one look and one layout to make your issue.",
  };
}

export function unknownLayoutBanner(): Banner {
  return {
    title: "That layout isn't available.",
    body: "Choose one of the layouts on the page.",
  };
}

export function unknownStyleBanner(): Banner {
  return {
    title: "That look isn't available.",
    body: "Choose one of the looks on the page.",
  };
}

export function nameTooLongBanner(): Banner {
  return {
    title: "Your name is too long.",
    body: "Keep the name to 40 characters or fewer.",
  };
}

export function storylineTooLongBanner(): Banner {
  return {
    title: "Your storyline is too long.",
    body: "Keep the storyline to 300 characters or fewer.",
  };
}
