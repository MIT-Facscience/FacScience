import ImageCompressionWorker from "./imageCompression.worker?worker&inline";

export interface ImageCompressionOptions {
  maxDimension: number;
  quality: number;
}

export const DOCUMENT_IMAGE_OPTIONS: ImageCompressionOptions = { maxDimension: 2400, quality: 0.86 };
export const PHOTO_IMAGE_OPTIONS: ImageCompressionOptions = { maxDimension: 1440, quality: 0.95 };
export const PHOTO_SOURCE_OPTIONS: ImageCompressionOptions = { maxDimension: 2560, quality: 0.98 };

export interface ImageCompressionRequest {
  id: number;
  file: Blob;
  options: ImageCompressionOptions;
}

export interface ImageCompressionResponse {
  id: number;
  blob?: Blob;
  error?: string;
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image illisible. Choisissez une autre image JPEG, PNG ou WebP."));
    image.src = source;
  });
}

export function imageBlobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Impossible de lire l’image. Réessayez."));
    reader.readAsDataURL(blob);
  });
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Impossible de préparer l’image. Réessayez."));
    }, "image/jpeg", quality);
  });
}

async function compressOnMainThread(file: Blob, options: ImageCompressionOptions): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, options.maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l’image sur cet appareil.");
    // Preserve transparent document scans on white paper when saving as JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const compressed = await canvasToJpeg(canvas, options.quality);
    return scale === 1 && file.type === "image/jpeg" && file.size <= compressed.size ? file : compressed;
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

let worker: Worker | null = null;
let workerUnavailable = false;
let nextId = 0;
const pending = new Map<number, { resolve: (blob: Blob) => void; reject: (error: Error) => void }>();

function compressInWorker(file: Blob, options: ImageCompressionOptions): Promise<Blob> {
  if (!worker) {
    // Keep processing available when a phone loses connectivity after opening the form.
    worker = new ImageCompressionWorker();
    worker.onmessage = ({ data }: MessageEvent<ImageCompressionResponse>) => {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.blob) request?.resolve(data.blob);
      else request?.reject(new Error(data.error || "Image illisible."));
    };
    worker.onerror = () => {
      workerUnavailable = true;
      worker?.terminate();
      worker = null;
      for (const request of pending.values()) request.reject(new Error("Traitement indisponible."));
      pending.clear();
    };
  }
  const currentWorker = worker;
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    try {
      currentWorker.postMessage({ id, file, options } satisfies ImageCompressionRequest);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}

export async function compressImage(file: Blob, options = DOCUMENT_IMAGE_OPTIONS): Promise<string> {
  let compressed: Blob;
  if (!workerUnavailable && typeof Worker !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap === "function") {
    try {
      compressed = await compressInWorker(file, options);
    } catch {
      // Keep a canvas fallback for browsers or formats unsupported by createImageBitmap.
      compressed = await compressOnMainThread(file, options);
    }
  } else {
    compressed = await compressOnMainThread(file, options);
  }
  return imageBlobToDataUrl(compressed);
}
