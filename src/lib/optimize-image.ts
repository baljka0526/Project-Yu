const MAX_IMAGE_EDGE = 1600;
const IMAGE_QUALITY = 0.8;
const optimizedImages = new WeakMap<File, Promise<File>>();

/** Prepare once per selected file so publication retries use the same bytes/name. */
export function optimizeUploadImage(file: File): Promise<File> {
  const cached = optimizedImages.get(file);
  if (cached) return cached;
  const pending = encodeImage(file).catch(error => {
    optimizedImages.delete(file);
    throw error;
  });
  optimizedImages.set(file, pending);
  return pending;
}

async function encodeImage(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  try {
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Invalid image dimensions");
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, IMAGE_QUALITY));
    let blob = await encode("image/webp");
    if (!blob || blob.type !== "image/webp") {
      // Older browsers may return PNG when WebP encoding is unavailable.
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await encode("image/jpeg");
    }
    if (!blob || !["image/webp", "image/jpeg"].includes(blob.type)) throw new Error("Image encoding unavailable");
    // Keep an already small original when re-encoding would increase its size.
    if (scale === 1 && blob.size >= file.size) return file;
    const extension = blob.type === "image/webp" ? "webp" : "jpg";
    const name = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${name}.${extension}`, { type: blob.type, lastModified: file.lastModified });
  } catch {
    throw new Error("Зургийг боловсруулж чадсангүй. Өөр JPG, PNG эсвэл WebP зураг сонгоод дахин оролдоно уу.");
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
    image.src = "";
  }
}
