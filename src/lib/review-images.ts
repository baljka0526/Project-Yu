export const MAX_REVIEW_IMAGES = 5;

export function validateReviewImages(files: readonly Pick<File, "type" | "size">[]): string {
  if (files.length > MAX_REVIEW_IMAGES) return "Нэг шүүмжид дээд тал нь 5 зураг хавсаргана.";
  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "JPG, PNG эсвэл WebP зураг сонгоно уу.";
    if (file.size > 5 * 1024 * 1024) return "Зураг бүр 5 MB-аас ихгүй хэмжээтэй байх ёстой.";
  }
  return "";
}

export function uniqueImages(urls: (string | null | undefined)[]): string[] {
  return [...new Set(urls.map(url => url?.trim()).filter((url): url is string => Boolean(url)))];
}
