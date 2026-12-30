import { useEffect, useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import type { Recipe, StoredPhoto } from "../types";
import { bytesToObjectUrl } from "../lib/images";

interface DishPhotoProps {
  recipe: Pick<Recipe, "id" | "title" | "photoKind" | "bundledPhoto">;
  customPhoto?: StoredPhoto;
  loading?: "eager" | "lazy";
}

function toneIndexFromId(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i += 1) {
    sum = (sum + id.charCodeAt(i)) % 4;
  }
  return sum;
}

export function DishPhoto({
  recipe,
  customPhoto,
  loading = "lazy",
}: DishPhotoProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    if (recipe.photoKind === "custom" && customPhoto?.bytes) {
      const url = bytesToObjectUrl(customPhoto.bytes, customPhoto.mimeType);
      setBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setBlobUrl(null);
    return undefined;
  }, [recipe.photoKind, recipe.bundledPhoto, customPhoto]);

  const src =
    recipe.photoKind === "custom"
      ? blobUrl
      : recipe.photoKind === "bundled"
        ? recipe.bundledPhoto
        : null;

  if (!src || imgError) {
    const tone = toneIndexFromId(recipe.id);
    return (
      <div
        className={`dish-photo-placeholder tone-${tone}`}
        aria-hidden="true"
      >
        <UtensilsCrossed size={26} strokeWidth={2} />
        <span>Без фото</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={recipe.title}
      className="dish-photo-img"
      loading={loading}
      decoding="async"
      onError={() => setImgError(true)}
    />
  );
}
