import { validateReviewImages } from "./review-images";

export type PublicationInput = { foodName: string; restaurant: string; restaurantId?: string; foodId?: string; address: string; latitude?: number; longitude?: number; price: number; body: string };
type Upload = { path: string; url: string };
type Pending = { requestId: string; uploads: Upload[]; cleanupNeeded?: boolean };
export type PublicationDependencies = {
  upload: (file: File, path: string) => Promise<Upload>;
  publish: (input: PublicationInput, requestId: string, urls: string[]) => Promise<string>;
  cleanup: (paths: string[]) => Promise<void>;
  createId: () => string;
  read: (key: string) => Pending | undefined;
  write: (key: string, value?: Pending) => void;
};

// A server SQL error means the transaction rolled back. A lost HTTP response does
// not: keep its receipt and URLs so the same idempotent request can be retried.
function knownFailure(error: unknown): boolean {
  const code = String((error as { code?: string })?.code ?? "");
  const status = Number((error as { statusCode?: number | string })?.statusCode);
  return /^[0-9A-Z]{5}$/.test(code) || /^PGRST[12]\d\d$/.test(code) || (status >= 400 && status < 500 && ![408,409,429].includes(status));
}

export async function publishWithImages(input: PublicationInput, files: File[], userId: string, deps: PublicationDependencies, onProgress?: (text: string) => void): Promise<string> {
  const invalid = validateReviewImages(files);
  if (invalid) throw new Error(invalid);
  const key = JSON.stringify([userId,input,files.map(file => [file.name,file.size,file.type,file.lastModified])]);
  let attempt = deps.read(key) ?? { requestId: deps.createId(), uploads: [] };
  if (attempt.cleanupNeeded) {
    await deps.cleanup(attempt.uploads.map(upload => upload.path));
    deps.write(key);
    attempt = { requestId: deps.createId(), uploads: [] };
  }
  deps.write(key, attempt);
  let currentPath: string | undefined;
  try {
    for (let index = attempt.uploads.length; index < files.length; index++) {
      onProgress?.(`Зураг оруулж байна… ${index + 1}/${files.length}`);
      currentPath = `${userId}/${attempt.requestId}/${index}-${files[index].name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const uploaded = await deps.upload(files[index], currentPath);
      attempt = { ...attempt, uploads: [...attempt.uploads, uploaded] };
      deps.write(key, attempt);
      currentPath = undefined;
    }
    onProgress?.("Шүүмж хадгалж байна…");
    const foodId = await deps.publish(input, attempt.requestId, attempt.uploads.map(upload => upload.url));
    deps.write(key);
    return foodId;
  } catch (error) {
    if (knownFailure(error)) {
      const paths = [...attempt.uploads.map(upload => upload.path), ...(currentPath ? [currentPath] : [])];
      try { if (paths.length) await deps.cleanup(paths); deps.write(key); }
      catch {
        deps.write(key, { ...attempt, cleanupNeeded: true, uploads: [...attempt.uploads, ...(currentPath ? [{path:currentPath,url:""}] : [])] });
        throw new Error("Хадгалсангүй. Түр зургуудыг цэвэрлэж чадсангүй; дахин оролдоно уу.");
      }
      throw new Error((error as {message?: string})?.message || "Шүүмж хадгалсангүй. Дахин оролдоно уу.");
    }
    throw new Error("Холболт тасарлаа. Ижил талбар, зургуудтай дахин нийтлэхэд давхардахгүйгээр үргэлжлүүлнэ.");
  }
}
