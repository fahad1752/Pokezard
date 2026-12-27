import { supabase } from "./supabase";

export const PRODUCT_IMAGES_BUCKET = "product-images";

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function extensionForMime(mime: string): string {
  if (mime.includes("webp")) return "webp";
  if (mime.includes("png")) return "png";
  if (mime.includes("gif")) return "gif";
  return "jpg";
}

/**
 * Attempts to upload a base64 data URL image to Supabase Storage and return its
 * public URL. If the bucket does not exist or upload is denied, returns null so
 * callers can gracefully fall back to the compressed data URL.
 */
export async function uploadImageDataUrl(
  dataUrl: string,
  pathPrefix: string
): Promise<string | null> {
  if (!dataUrl.startsWith("data:")) return dataUrl;
  try {
    const blob = dataUrlToBlob(dataUrl);
    const ext = extensionForMime(blob.type);
    const filePath = `${pathPrefix}-${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(filePath, blob, {
        contentType: blob.type,
        cacheControl: "31536000",
        upsert: true,
      });

    if (error) {
      console.warn("[Storage upload skipped]:", error.message);
      return null;
    }

    const { data } = supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .getPublicUrl(filePath);

    return data?.publicUrl || null;
  } catch (err) {
    console.warn("[Storage upload error]:", err);
    return null;
  }
}
