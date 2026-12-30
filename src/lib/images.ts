const MAX_DIMENSION = 1200;
const QUALITY = 0.82;

export async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error("Не удалось прочитать байты изображения."));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("Ошибка чтения файла."));
    reader.readAsArrayBuffer(blob);
  });
}

export async function compressImageFile(
  file: File,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Выберите файл изображения (JPEG, PNG или WebP).");
  }

  if (typeof document === "undefined") {
    return {
      bytes: await blobToBytes(file),
      mimeType: file.type || "image/jpeg",
    };
  }

  const image = await loadImageFromBlob(file);
  const { width, height } = fitDimensions(
    image.naturalWidth,
    image.naturalHeight,
    MAX_DIMENSION,
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      bytes: await blobToBytes(file),
      mimeType: file.type || "image/jpeg",
    };
  }

  ctx.drawImage(image, 0, 0, width, height);

  const webpBlob = await canvasToBlob(canvas, "image/webp", QUALITY);
  if (webpBlob && webpBlob.type === "image/webp") {
    return { bytes: await blobToBytes(webpBlob), mimeType: "image/webp" };
  }

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", QUALITY);
  if (jpegBlob) {
    return { bytes: await blobToBytes(jpegBlob), mimeType: "image/jpeg" };
  }

  return {
    bytes: await blobToBytes(file),
    mimeType: file.type || "image/jpeg",
  };
}

function fitDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim: number,
): { width: number; height: number } {
  if (naturalWidth <= maxDim && naturalHeight <= maxDim) {
    return {
      width: Math.max(1, naturalWidth),
      height: Math.max(1, naturalHeight),
    };
  }
  const ratio = Math.min(maxDim / naturalWidth, maxDim / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * ratio)),
    height: Math.max(1, Math.round(naturalHeight * ratio)),
  };
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error("Не удалось прочитать изображение. Попробуйте другой файл."),
      );
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToObjectUrl(bytes: Uint8Array, mimeType: string): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType || "image/webp" });
  return URL.createObjectURL(blob);
}
