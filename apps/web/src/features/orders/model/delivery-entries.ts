import type { PreviewMode } from "@group4/shared";

export interface DeliveryEntry {
  // stable key for the list
  key: string;
  file: File;
  mode: PreviewMode;
  // the seller's own example image, for CUSTOM
  example: File | null;
}

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
const VIDEO_EXTENSIONS = [".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi"];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

// a guess for the UI; the server decides from the file's content
export function previewableKind(file: File): "image" | "video" | null {
  const extension = extensionOf(file.name);
  if (IMAGE_EXTENSIONS.includes(extension)) return "image";
  if (VIDEO_EXTENSIONS.includes(extension)) return "video";
  return null;
}

let counter = 0;

// images and videos default to an automatic preview; anything else to none
export function newEntry(file: File): DeliveryEntry {
  counter += 1;
  return {
    key: `${Date.now()}-${counter}`,
    file,
    mode: previewableKind(file) === null ? "NONE" : "AUTO",
    example: null,
  };
}

export function entryProblem(entry: DeliveryEntry, maxFinal: number, maxExample: number): string {
  if (entry.file.size === 0) return "This file is empty";
  if (entry.file.size > maxFinal) return "This file is over the size limit";
  if (entry.mode === "AUTO" && previewableKind(entry.file) === null)
    return "Automatic previews work only for images and videos";
  if (entry.mode === "CUSTOM" && entry.example === null) return "Choose the example image";
  if (entry.mode === "CUSTOM" && entry.example !== null && entry.example.size > maxExample)
    return "The example image is over its size limit";
  return "";
}
