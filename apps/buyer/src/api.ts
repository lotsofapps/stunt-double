import type { BannerCopy, Preview } from "./types";

export type SubmitOutcome =
  | { kind: "checking"; pendingToken: string; preview: Preview }
  | { kind: "repeat"; jobToken: string; preview: Preview }
  | { kind: "use_unavailable"; offerUrl: string }
  | { kind: "rejected"; banner: BannerCopy }
  | { kind: "error"; banner: BannerCopy };

function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x4000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, offset + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function fileToBase64(file: File): Promise<string> {
  return bytesToBase64(new Uint8Array(await file.arrayBuffer()));
}

export async function submitIssue(input: {
  layout: string;
  style: string;
  name: string;
  storyline: string;
  photos: File[];
}): Promise<SubmitOutcome> {
  let response: Response;
  try {
    const photos = await Promise.all(
      input.photos.map(async (file) => ({
        name: file.name,
        type: file.type,
        data_base64: await fileToBase64(file),
      })),
    );
    response = await fetch("/v1/submissions", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        layout: input.layout,
        style: input.style,
        name: input.name,
        storyline: input.storyline,
        photos,
      }),
    });
  } catch {
    return {
      kind: "error",
      banner: {
        title: "Something went wrong.",
        body: "Check your connection and try Make my issue again.",
      },
    };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  if (typeof body === "object" && body !== null) {
    const record = body as Record<string, unknown>;
    if (
      (response.status === 200 || response.status === 201) &&
      record["status"] === "checking" &&
      typeof record["pending_token"] === "string" &&
      typeof record["preview"] === "object" &&
      record["preview"] !== null
    ) {
      return {
        kind: "checking",
        pendingToken: record["pending_token"],
        preview: record["preview"] as Preview,
      };
    }
    if (
      response.status === 200 &&
      record["status"] === "repeat" &&
      typeof record["job_token"] === "string" &&
      typeof record["preview"] === "object" &&
      record["preview"] !== null
    ) {
      return {
        kind: "repeat",
        jobToken: record["job_token"],
        preview: record["preview"] as Preview,
      };
    }
    if (
      response.status === 200 &&
      record["status"] === "use_unavailable" &&
      typeof record["offer_url"] === "string"
    ) {
      return { kind: "use_unavailable", offerUrl: record["offer_url"] };
    }
    if (response.status === 400 && record["status"] === "rejected") {
      const banner = record["banner"];
      if (
        typeof banner === "object" &&
        banner !== null &&
        typeof (banner as Record<string, unknown>)["title"] === "string" &&
        typeof (banner as Record<string, unknown>)["body"] === "string"
      ) {
        return {
          kind: "rejected",
          banner: {
            title: (banner as Record<string, unknown>)["title"] as string,
            body: (banner as Record<string, unknown>)["body"] as string,
          },
        };
      }
    }
    if (response.status === 401) {
      return {
        kind: "error",
        banner: {
          title: "Your use link has expired.",
          body: "Open the use link from your purchase again.",
        },
      };
    }
  }
  return {
    kind: "error",
    banner: {
      title: "Something went wrong.",
      body: "Check your connection and try Make my issue again.",
    },
  };
}
