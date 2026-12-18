import { assetUrl, type PhotoSummary } from "../api/client";

export function PhotoGrid({ photos, onOpen }: { photos: PhotoSummary[]; onOpen: (index: number) => void }) {
  return (
    <ul className="photo-grid">
      {photos.map((photo, i) => (
        <li key={photo.id}>
          <button type="button" className="photo-tile" onClick={() => onOpen(i)} aria-label={`Ver foto ${i + 1} ampliada`}>
            <img src={assetUrl(photo.previewUrl)} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" />
          </button>
        </li>
      ))}
    </ul>
  );
}
