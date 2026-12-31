// Local single-face detector. The model is Ultra-Light-Fast-Generic-Face-
// Detector-1MB (UltraFace) RFB-320, MIT licensed, committed at
// apps/service/models/version-RFB-320.onnx. Photos never leave the service.
import { fileURLToPath } from "node:url";
import * as ort from "onnxruntime-node";
import sharp from "sharp";

export const FACE_INPUT_WIDTH = 320;
export const FACE_INPUT_HEIGHT = 240;
export const FACE_INPUT_BYTES = FACE_INPUT_WIDTH * FACE_INPUT_HEIGHT * 3;
export const FACE_SCORE_THRESHOLD = 0.6;
export const FACE_NMS_IOU = 0.3;
const ULTRAFACE_ANCHORS = 4420;

export interface FaceDetector {
  detect(rgb: Uint8Array): Promise<number>;
}

export class ImageDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageDecodeError";
  }
}

export function defaultModelPath(): string {
  return fileURLToPath(new URL("../models/version-RFB-320.onnx", import.meta.url));
}

// Decode any JPEG/PNG/WebP to 320x240 RGB for the detector. A decode failure
// is reported as ImageDecodeError so callers can tell a bad photo from a
// detector failure.
export async function decodeForFaceDetection(input: Uint8Array): Promise<Uint8Array> {
  try {
    const { data } = await sharp(Buffer.from(input), { failOn: "error" })
      .rotate()
      .resize(FACE_INPUT_WIDTH, FACE_INPUT_HEIGHT, { fit: "fill" })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (data.length !== FACE_INPUT_BYTES) {
      throw new Error(`unexpected decoded byte count ${data.length}`);
    }
    return Uint8Array.from(data);
  } catch (error) {
    throw new ImageDecodeError(error instanceof Error ? error.message : "image could not be decoded");
  }
}

function iou(a: readonly number[], b: readonly number[]): number {
  const ax1 = a[0] ?? 0;
  const ay1 = a[1] ?? 0;
  const ax2 = a[2] ?? 0;
  const ay2 = a[3] ?? 0;
  const bx1 = b[0] ?? 0;
  const by1 = b[1] ?? 0;
  const bx2 = b[2] ?? 0;
  const by2 = b[3] ?? 0;
  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const inter = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
  const areaA = Math.max(0, ax2 - ax1) * Math.max(0, ay2 - ay1);
  const areaB = Math.max(0, bx2 - bx1) * Math.max(0, by2 - by1);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

export function countFaces(
  scores: ArrayLike<number>,
  boxes: ArrayLike<number>,
  threshold = FACE_SCORE_THRESHOLD,
): number {
  const candidates: { score: number; box: number[] }[] = [];
  for (let i = 0; i < ULTRAFACE_ANCHORS; i += 1) {
    const score = scores[i * 2 + 1] ?? 0;
    if (score > threshold) {
      candidates.push({
        score,
        box: [
          boxes[i * 4] ?? 0,
          boxes[i * 4 + 1] ?? 0,
          boxes[i * 4 + 2] ?? 0,
          boxes[i * 4 + 3] ?? 0,
        ],
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const kept: { score: number; box: number[] }[] = [];
  for (const candidate of candidates) {
    if (kept.every((other) => iou(other.box, candidate.box) < FACE_NMS_IOU)) {
      kept.push(candidate);
    }
  }
  return kept.length;
}

export class UltraFaceDetector implements FaceDetector {
  private sessionPromise: Promise<ort.InferenceSession> | undefined;

  constructor(private readonly modelPath: string = defaultModelPath()) {}

  private session(): Promise<ort.InferenceSession> {
    if (this.sessionPromise === undefined) {
      this.sessionPromise = ort.InferenceSession.create(this.modelPath, {
        logSeverityLevel: 3,
      }).catch((error: unknown) => {
        this.sessionPromise = undefined;
        throw error;
      });
    }
    return this.sessionPromise;
  }

  async detect(rgb: Uint8Array): Promise<number> {
    if (rgb.length !== FACE_INPUT_BYTES) {
      throw new Error(`face detector expects ${FACE_INPUT_BYTES} RGB bytes, got ${rgb.length}`);
    }
    const session = await this.session();
    const pixels = FACE_INPUT_WIDTH * FACE_INPUT_HEIGHT;
    const input = new Float32Array(FACE_INPUT_BYTES);
    for (let i = 0; i < pixels; i += 1) {
      input[i] = ((rgb[i * 3] ?? 0) - 127) / 128;
      input[pixels + i] = ((rgb[i * 3 + 1] ?? 0) - 127) / 128;
      input[pixels * 2 + i] = ((rgb[i * 3 + 2] ?? 0) - 127) / 128;
    }
    const outputs = await session.run({
      input: new ort.Tensor("float32", input, [1, 3, FACE_INPUT_HEIGHT, FACE_INPUT_WIDTH]),
    });
    const scores = outputs["scores"]?.data;
    const boxes = outputs["boxes"]?.data;
    if (
      !(scores instanceof Float32Array) ||
      !(boxes instanceof Float32Array)
    ) {
      throw new Error("face detector returned an unexpected output shape");
    }
    return countFaces(scores, boxes);
  }
}
