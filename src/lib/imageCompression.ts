import ImageCompressionWorker from "./imageCompression.worker?worker&inline";
import { decodeImage, IMAGE_MEMORY_ERROR, isImageMemoryError } from "./imageDecode";

export interface ImageCompressionOptions {
  maxDimension: number;
  quality: number;
}

export const DOCUMENT_IMAGE_OPTIONS: ImageCompressionOptions = { maxDimension: 2400, quality: 0.86 };
export const PHOTO_IMAGE_OPTIONS: ImageCompressionOptions = { maxDimension: 1440, quality: 0.95 };
export const PHOTO_SOURCE_OPTIONS: ImageCompressionOptions = { maxDimension: 2048, quality: 0.98 };

export interface ImageCompressionRequest {
  id: number;
  file: Blob;
  options: ImageCompressionOptions;
}

export interface ImageCompressionResponse {
  id: number;
  blob?: Blob;
  error?: string;
  unsupported?: boolean;
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      image.removeAttribute("src");
      reject(new Error("Image illisible. Choisissez une autre image JPEG, PNG ou WebP."));
    };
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
  const canvas = document.createElement("canvas");
  let decoded: Awaited<ReturnType<typeof decodeImage>> = null;
  let image: HTMLImageElement | undefined;
  let url: string | undefined;
  try {
    decoded = await decodeImage(file, options.maxDimension);
    if (!decoded) {
      // Older browsers and additional image formats supported by the browser.
      url = URL.createObjectURL(file);
      image = await loadImage(url);
    }
    const width = decoded?.width ?? image!.naturalWidth;
    const height = decoded?.height ?? image!.naturalHeight;
    const scale = Math.min(1, options.maxDimension / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l’image sur cet appareil.");
    // Preserve transparent document scans on white paper when saving as JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded?.source ?? image!, 0, 0, canvas.width, canvas.height);
    const originalSize = decoded?.originalSize ?? { width, height };
    // The decoder's pixels are no longer needed while the JPEG encoder runs.
    decoded?.close();
    decoded = null;
    image?.removeAttribute("src");
    const compressed = await canvasToJpeg(canvas, options.quality);
    return Math.max(originalSize.width, originalSize.height) <= options.maxDimension &&
      file.type === "image/jpeg" && file.size <= compressed.size ? file : compressed;
  } finally {
    decoded?.close();
    image?.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

let workerUnavailable = false;

function compressInWorker(file: Blob, options: ImageCompressionOptions): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    let worker: Worker | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timeout);
      worker?.terminate();
    };
    try {
      // Inline code also works after a phone loses connectivity. Terminating each
      // finished worker releases the decoder heap before cropping starts.
      worker = new ImageCompressionWorker();
      const activeWorker = worker;
      activeWorker.onmessage = ({ data }: MessageEvent<ImageCompressionResponse>) => {
        stop();
        if (data.blob) resolve(data.blob);
        else if (data.unsupported) resolve(null);
        else reject(new Error(data.error || "Image illisible. Choisissez une autre image JPEG, PNG ou WebP."));
      };
      activeWorker.onerror = event => {
        event.preventDefault();
        stop();
        workerUnavailable = true;
        if (isImageMemoryError(new Error(event.message))) { reject(new Error(IMAGE_MEMORY_ERROR)); return; }
        // A crashed worker may have exhausted its heap without reporting a
        // specific message. Do not immediately decode the same source again.
        reject(new Error("La préparation de la photo a été interrompue. Reprenez une photo en résolution standard ou choisissez-en une dans la galerie."));
      };
      timeout = setTimeout(() => {
        stop();
        reject(new Error("La préparation de la photo a été interrompue. Reprenez une photo ou choisissez-en une dans la galerie."));
      }, 45_000);
      activeWorker.postMessage({ id: 1, file, options } satisfies ImageCompressionRequest);
    } catch (error) {
      stop();
      workerUnavailable = true;
      if (isImageMemoryError(error)) { reject(new Error(IMAGE_MEMORY_ERROR)); return; }
      resolve(null);
    }
  });
}

export async function compressImageBlob(file: Blob, options = DOCUMENT_IMAGE_OPTIONS): Promise<Blob> {
  try {
    if (!workerUnavailable && typeof Worker !== "undefined" &&
        typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap === "function") {
      const compressed = await compressInWorker(file, options);
      if (compressed) return compressed;
    }
    return await compressOnMainThread(file, options);
  } catch (error) {
    if (isImageMemoryError(error)) throw new Error(IMAGE_MEMORY_ERROR);
    if (error instanceof Error && ["EncodingError", "InvalidStateError"].includes(error.name)) {
      throw new Error("Image illisible. Choisissez une autre image JPEG, PNG ou WebP.");
    }
    throw error;
  }
}

export async function compressImage(file: Blob, options = DOCUMENT_IMAGE_OPTIONS): Promise<string> {
  return imageBlobToDataUrl(await compressImageBlob(file, options));
}
