import { canvasToJpeg, imageBlobToDataUrl, loadImage, PHOTO_IMAGE_OPTIONS } from "./imageCompression";

export default async function getCroppedImg(
  imageSrc: string,
  pixelCrop: { x: number; y: number; width: number; height: number },
  preview?: HTMLImageElement | null,
): Promise<string> {
  // Reuse the already decoded crop preview instead of decoding a second copy.
  const image = preview?.complete && preview.naturalWidth ? preview : await loadImage(imageSrc);
  const scale = Math.min(1, PHOTO_IMAGE_OPTIONS.maxDimension / Math.max(pixelCrop.width, pixelCrop.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(pixelCrop.width * scale));
  canvas.height = Math.max(1, Math.round(pixelCrop.height * scale));
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer la photo sur cet appareil.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    // Draw only the selected region; never allocate a full-resolution canvas or pixel buffer.
    context.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height,
      0, 0, canvas.width, canvas.height);
    return await imageBlobToDataUrl(await canvasToJpeg(canvas, PHOTO_IMAGE_OPTIONS.quality));
  } finally {
    if (image !== preview) image.removeAttribute("src");
    canvas.width = canvas.height = 0;
  }
}
