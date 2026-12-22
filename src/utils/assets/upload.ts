import type { BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";
import { base64ToBytes } from "#/lib/base64";
import { convertImageToWebp } from "#/lib/image";
import { compressDataUrl } from "./compression";

function dataUrlToFile(dataURL: string, fileId: string, fallbackMimeType: string): File | null {
  const match = /^data:([^,]*),(.*)$/s.exec(dataURL);
  if (!match) return null;

  const metadata = match[1];
  const payload = match[2];
  const isBase64 = /;base64$/i.test(metadata);
  const mimeType = (metadata.split(";")[0] || fallbackMimeType || "application/octet-stream")
    .trim()
    .toLowerCase();
  const extension = mimeType.split("/")[1]?.replace(/\+xml$/, "") || "bin";
  const name = `${fileId}.${extension}`;

  try {
    if (isBase64) {
      return new File([base64ToBytes(payload)], name, { type: mimeType });
    }
    return new File([decodeURIComponent(payload)], name, { type: mimeType });
  } catch {
    return null;
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read converted image."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read converted image."));
    reader.readAsDataURL(file);
  });
}

async function convertDataUrlToWebp(
  dataURL: string,
  mimeType: string,
  fileId: string,
): Promise<{ dataURL: string; mimeType: string }> {
  const file = dataUrlToFile(dataURL, fileId, mimeType);
  if (!file) return { dataURL, mimeType };

  const converted = await convertImageToWebp(file);
  if (converted === file || converted.type !== "image/webp") {
    return { dataURL, mimeType };
  }

  try {
    return { dataURL: await fileToDataUrl(converted), mimeType: "image/webp" };
  } catch {
    return { dataURL, mimeType };
  }
}

export async function uploadPendingAssets(
  canvasId: string,
  files: BinaryFiles,
  uploadFn: (
    canvasId: string,
    fileId: string,
    mimeType: string,
    base64Data: string,
  ) => Promise<{ fileId: string; url: string; mimeType: string }>,
): Promise<{ updatedFiles: BinaryFiles; hasNewUploads: boolean }> {
  if (!files || Object.keys(files).length === 0) {
    return { updatedFiles: files || {}, hasNewUploads: false };
  }

  const updated: BinaryFiles = { ...files };
  let hasNewUploads = false;

  const entries = Object.entries(files).filter(([, file]) => file?.dataURL?.startsWith("data:"));

  const results = await Promise.all(
    entries.map(async ([id, file]) => {
      try {
        const originalDataUrl = file.dataURL;
        if (!originalDataUrl) return null;
        const converted = await convertDataUrlToWebp(originalDataUrl, file.mimeType, id);
        const { dataURL, mimeType } = await compressDataUrl(converted.dataURL, converted.mimeType);
        const res = await uploadFn(canvasId, id, mimeType, dataURL);
        return { id, file, res };
      } catch {
        return null;
      }
    }),
  );

  for (const result of results) {
    if (!result?.res?.url) continue;
    const { id, file, res } = result;
    updated[id] = {
      ...file,
      dataURL: res.url as BinaryFileData["dataURL"],
      mimeType: res.mimeType as BinaryFileData["mimeType"],
    };
    hasNewUploads = true;
  }

  return { updatedFiles: updated, hasNewUploads };
}
