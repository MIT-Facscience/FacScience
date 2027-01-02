import type { ImageCompressionRequest, ImageCompressionResponse } from "./imageCompression";
import { decodeImage, IMAGE_MEMORY_ERROR, IMAGE_TOO_LARGE_ERROR, isImageMemoryError } from "./imageDecode";

self.onmessage = async ({ data }: MessageEvent<ImageCompressionRequest>) => {
  let image: Awaited<ReturnType<typeof decodeImage>> = null;
  let canvas: OffscreenCanvas | undefined;
  try {
    image = await decodeImage(data.file, data.options.maxDimension);
    if (!image) {
      self.postMessage({ id: data.id, unsupported: true } satisfies ImageCompressionResponse);
      return;
    }
    const scale = Math.min(1, data.options.maxDimension / Math.max(image.width, image.height));
    const originalSize = image.originalSize;
    canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    );
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l’image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    image.close();
    image = null;
    const compressed = await canvas.convertToBlob({ type: "image/jpeg", quality: data.options.quality });
    const blob = Math.max(originalSize.width, originalSize.height) <= data.options.maxDimension &&
      data.file.type === "image/jpeg" && data.file.size <= compressed.size
      ? data.file : compressed;
    self.postMessage({ id: data.id, blob } satisfies ImageCompressionResponse);
  } catch (error) {
    self.postMessage({ id: data.id, error: isImageMemoryError(error) ? IMAGE_MEMORY_ERROR
      : error instanceof Error && error.message === IMAGE_TOO_LARGE_ERROR ? IMAGE_TOO_LARGE_ERROR
      : "Image illisible. Choisissez une autre image JPEG, PNG ou WebP." } satisfies ImageCompressionResponse);
  } finally {
    image?.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
};
