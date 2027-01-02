// Inspect compressed headers before decoding a camera image. A 48 MP JPEG must
// not first become a 192 MB pixel buffer just to produce a student-card photo.
interface ImageSize { width: number; height: number; rotated: boolean; type: string }
interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  originalSize: ImageSize;
  close: () => void;
}

// ImageDecoder is not yet included in every TypeScript DOM library.
interface ScaledImageDecoder {
  decode: () => Promise<{ image: VideoFrame }>;
  close: () => void;
}
type DecoderConstructor = new (options: {
  data: ReadableStream<Uint8Array>; type: string; desiredWidth: number; desiredHeight: number;
}) => ScaledImageDecoder;

function exifRotated(view: DataView, start: number, end: number): boolean {
  if (start + 14 > end || view.getUint32(start) !== 0x45786966 || view.getUint16(start + 4) !== 0) return false;
  const tiff = start + 6;
  const order = view.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return false;
  const little = order === 0x4949;
  if (view.getUint16(tiff + 2, little) !== 42) return false;
  const directory = tiff + view.getUint32(tiff + 4, little);
  if (directory < tiff || directory + 2 > end) return false;
  const count = view.getUint16(directory, little);
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > end) break;
    if (view.getUint16(entry, little) === 0x0112 &&
        view.getUint16(entry + 2, little) === 3 && view.getUint32(entry + 4, little) === 1) {
      const orientation = view.getUint16(entry + 8, little);
      return orientation >= 5 && orientation <= 8;
    }
  }
  return false;
}

async function imageSize(file: Blob): Promise<ImageSize | null> {
  // No base64 conversion or full-file read, including for large phone pictures.
  const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  if (view.byteLength < 12) return null;
  if (view.getUint16(0) === 0xffd8) {
    let offset = 2;
    let rotated = false;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) return null;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xff) { offset++; continue; }
      if (marker === 0xda || marker === 0xd9) break;
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > view.byteLength) break;
      if (marker === 0xe1) rotated ||= exifRotated(view, offset + 4, offset + 2 + length);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8) return null;
        return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5), rotated, type: "image/jpeg" };
      }
      offset += 2 + length;
    }
  }
  if (view.byteLength >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return { width: view.getUint32(16), height: view.getUint32(20), rotated: false, type: "image/png" };
  }
  if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250 && view.byteLength >= 30) {
    const chunk = view.getUint32(12);
    const uint24 = (offset: number) => view.getUint8(offset) | (view.getUint8(offset + 1) << 8) | (view.getUint8(offset + 2) << 16);
    if (chunk === 0x56503858) {
      return { width: uint24(24) + 1, height: uint24(27) + 1, rotated: false, type: "image/webp" };
    }
    if (chunk === 0x56503820 && uint24(23) === 0x2a019d) {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, rotated: false, type: "image/webp" };
    }
    if (chunk === 0x5650384c && view.getUint8(20) === 0x2f) {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, rotated: false, type: "image/webp" };
    }
  }
  return null;
}

export function isImageMemoryError(error: unknown): boolean {
  return error instanceof Error && (error.message === IMAGE_MEMORY_ERROR ||
    error.name === "QuotaExceededError" || error instanceof RangeError ||
    /out of memory|low memory|insufficient memory|allocation failed/i.test(error.message));
}

export const IMAGE_MEMORY_ERROR = "Mémoire insuffisante pour cette photo. Fermez les autres onglets ou choisissez une photo moins volumineuse.";

export async function decodeImage(file: Blob, maxDimension: number): Promise<DecodedImage | null> {
  const size = await imageSize(file);
  if (!size?.width || !size.height) return null;
  const scale = Math.min(1, maxDimension / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const Decoder = (globalThis as typeof globalThis & { ImageDecoder?: DecoderConstructor }).ImageDecoder;
  if (Decoder) {
    let decoder: ScaledImageDecoder | undefined;
    try {
      decoder = new Decoder({ data: file.stream(), type: size.type, desiredWidth: width, desiredHeight: height });
      const { image } = await decoder.decode();
      const activeDecoder = decoder;
      return { source: image, width: image.displayWidth, height: image.displayHeight, originalSize: size,
        close: () => { image.close(); activeDecoder.close(); } };
    } catch (error) {
      decoder?.close();
      // Do not immediately allocate another full image after an allocation failure.
      if (isImageMemoryError(error)) throw new Error(IMAGE_MEMORY_ERROR);
      if (!(error instanceof Error && ["NotSupportedError", "TypeError"].includes(error.name))) throw error;
    }
  }
  if (typeof createImageBitmap !== "function") return null;
  try {
    const image = await createImageBitmap(file, {
      imageOrientation: "from-image", resizeQuality: "high",
      resizeWidth: size.rotated ? height : width, resizeHeight: size.rotated ? width : height,
    });
    return { source: image, width: image.width, height: image.height, originalSize: size, close: () => image.close() };
  } catch (error) {
    // Some older browsers expose createImageBitmap without resize support.
    if (error instanceof Error && (error.name === "NotSupportedError" || error.name === "TypeError")) return null;
    throw error;
  }
}
