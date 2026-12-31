import type { ImageCompressionRequest, ImageCompressionResponse } from "./imageCompression";

self.onmessage = async ({ data }: MessageEvent<ImageCompressionRequest>) => {
  let image: ImageBitmap | undefined;
  try {
    image = await createImageBitmap(data.file, { imageOrientation: "from-image" });
    const scale = Math.min(1, data.options.maxDimension / Math.max(image.width, image.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    );
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l’image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const compressed = await canvas.convertToBlob({ type: "image/jpeg", quality: data.options.quality });
    const blob = scale === 1 && data.file.type === "image/jpeg" && data.file.size <= compressed.size
      ? data.file : compressed;
    self.postMessage({ id: data.id, blob } satisfies ImageCompressionResponse);
  } catch {
    self.postMessage({ id: data.id, error: "Image illisible." } satisfies ImageCompressionResponse);
  } finally {
    image?.close();
  }
};
