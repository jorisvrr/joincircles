"use client";
import { useRef, useState } from "react";
import { useLive } from "./live";

export const photoTypes = "image/jpeg,image/png,image/webp,image/heic,image/heif";
export type Photo = { path: string; preview: string };

/** Re-encodes a photo as JPEG of at most 1,600 px. Drawing it to a canvas drops EXIF, location included. */
async function reencode(file: File, max = 1600) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && file.type !== "") throw new Error("Choose a photo.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too large.");
  const unread = new Error("That photo couldn't be read here. Try a JPEG or PNG.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw unread;
  });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(unread)), "image/jpeg", 0.86));
}

/** Uploads straight to private storage, in the member's own folder. */
export function useUpload(bucket: "avatars" | "media" | "chat" | "feedback") {
  const live = useLive();
  return async (file: File): Promise<Photo> => {
    if (!live) throw new Error("Not connected. Try again in a moment.");
    const blob = await reencode(file);
    const path = `${live.me}/${crypto.randomUUID()}.jpg`;
    const { error } = await live.client.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error("The photo couldn't be uploaded. Try again.");
    return { path, preview: URL.createObjectURL(blob) };
  };
}

/** Several photos being added to something that hasn't been sent yet. */
export function usePhotos(bucket: "media" | "chat" | "feedback", most: number) {
  const upload = useUpload(bucket);
  const live = useLive();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Photos chosen, dropped or pasted: each is prepared and uploaded in turn. */
  async function add(chosen: File[]) {
    chosen = chosen.filter((f) => f.type.startsWith("image/"));
    if (!chosen.length) return;
    setError(chosen.length > most - photos.length ? `Up to ${most} photos. The rest were left out.` : "");
    setBusy(true);
    for (const file of chosen.slice(0, most - photos.length)) {
      try {
        const photo = await upload(file);
        setPhotos((list) => [...list, photo]);
      } catch (problem) {
        setError((problem as Error).message);
        break;
      }
    }
    setBusy(false);
  }
  return {
    photos,
    busy,
    error,
    add,
    full: photos.length >= most,
    choose: () => input.current?.click(),
    /** After sending: the photos now belong to what was sent. */
    clear: () => setPhotos([]),
    /** Taken out before sending: nothing else refers to it, so it goes from storage too. */
    remove(photo: Photo) {
      setPhotos((list) => list.filter((p) => p !== photo));
      URL.revokeObjectURL(photo.preview);
      void live?.client.storage.from(bucket).remove([photo.path]);
    },
    /** Moves a photo one place earlier (-1) or later (+1). */
    move(photo: Photo, by: -1 | 1) {
      setPhotos((list) => {
        const at = list.indexOf(photo);
        const to = at + by;
        if (at < 0 || to < 0 || to >= list.length) return list;
        const next = [...list];
        [next[at], next[to]] = [next[to], next[at]];
        return next;
      });
    },
    field: {
      ref: input,
      type: "file",
      accept: photoTypes,
      multiple: most > 1,
      hidden: true,
      onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
        const chosen = [...(e.target.files ?? [])];
        e.target.value = "";
        await add(chosen);
      },
    } as const,
  };
}
