/** Validate and escape an image URL/data-URI for safe insertion into HTML `src` attributes. */
export function safeImageSrc(raw?: string | null): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (/^(data:image\/[a-zA-Z0-9.+-]+;base64,|https?:\/\/|\/)/i.test(val)) {
    return val.replace(/"/g, "&quot;");
  }
  return "";
}

/**
 * Resize and compress an uploaded passport/accused photo to <= 400x500px JPEG
 * so it prints crisply on A4 without bloating form JSON/DB payloads.
 */
export function compressPassportImage(file: File, maxW = 400, maxH = 500, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          const scale = Math.min(1, maxW / width, maxH / height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
