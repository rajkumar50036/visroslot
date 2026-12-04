import { authFetch } from "@/lib/auth/clientAuthFetch";

export interface UploadOptions {
  file: File;
  type: "business_logo" | "owner_profile" | "customer_profile";
  businessId?: string;
  userId?: string;
  onProgress?: (progressPercent: number) => void;
}

export interface UploadResult {
  url: string;
  success: boolean;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB input cap
const MAX_DIMENSION_PX = 512;
const TARGET_BINARY_BYTES = 320 * 1024; // Keeps Firestore fallback payload compact (< 450KB base64)

function resolveMimeType(file: File): string {
  const raw = String(file.type || "").toLowerCase().trim();
  if (raw === "image/jpg") return "image/jpeg";
  if (raw === "image/jpeg" || raw === "image/png" || raw === "image/webp") {
    return raw;
  }
  const lowerName = String(file.name || "").toLowerCase();
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  return raw;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function optimizeImageForUpload(file: File, mimeType: string): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  let objectUrl = "";
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode selected image."));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    // If image is already compact and within dimensions, upload original bytes untouched
    if (scale === 1 && file.size <= TARGET_BINARY_BYTES) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for logos/avatars (supports transparency + small payload), then PNG/JPEG fallback
    const candidates: Array<{ mime: string; quality?: number; ext: string }> =
      mimeType === "image/jpeg"
        ? [
            { mime: "image/jpeg", quality: 0.85, ext: "jpg" },
            { mime: "image/jpeg", quality: 0.72, ext: "jpg" },
          ]
        : [
            { mime: "image/webp", quality: 0.88, ext: "webp" },
            { mime: "image/png", ext: "png" },
            { mime: "image/webp", quality: 0.74, ext: "webp" },
            { mime: "image/jpeg", quality: 0.82, ext: "jpg" },
          ];

    let bestBlob: { blob: Blob; mime: string; ext: string } | null = null;
    for (const c of candidates) {
      const blob = await canvasToBlob(canvas, c.mime, c.quality);
      if (!blob) continue;
      if (!bestBlob || blob.size < bestBlob.blob.size) {
        bestBlob = { blob, mime: c.mime, ext: c.ext };
      }
      if (blob.size <= TARGET_BINARY_BYTES) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
        return new File([blob], `${baseName}.${c.ext}`, { type: c.mime });
      }
    }

    if (bestBlob && bestBlob.blob.size < file.size) {
      const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
      return new File([bestBlob.blob], `${baseName}.${bestBlob.ext}`, { type: bestBlob.mime });
    }

    return file;
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
  }
}

export async function uploadImageWithProgress({
  file,
  type,
  businessId,
  onProgress,
}: UploadOptions): Promise<UploadResult> {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error("File exceeds maximum allowed size of 5MB.");
  }

  const mimeType = resolveMimeType(file);
  const validTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!validTypes.includes(mimeType)) {
    throw new Error("Invalid file format. Please upload JPEG, PNG, or WebP.");
  }

  onProgress?.(20);

  const normalizedInput =
    file.type === mimeType ? file : new File([file], file.name, { type: mimeType });
  const uploadFile = await optimizeImageForUpload(normalizedInput, mimeType);

  onProgress?.(50);

  const formData = new FormData();
  formData.append("file", uploadFile);
  formData.append("type", type);
  if (businessId) formData.append("businessId", businessId);

  const res = await authFetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  onProgress?.(85);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.message || data?.error || "Failed to upload image.");
  }

  onProgress?.(100);
  return { url: data.url, success: true };
}
