import { assetUrl, type PhotoSummary } from "../api/client";

interface Props {
  photos: PhotoSummary[];
  isSelected: (id: string) => boolean;
  onToggle: (id: string) => void;
  onZoom: (index: number) => void;
}

/** Fotos encontradas: tocar marca/desmarca para comprar; a lupa amplia. */
export function ResultsGrid({ photos, isSelected, onToggle, onZoom }: Props) {
  return (
    <ul className="photo-grid results-grid">
      {photos.map((photo, i) => {
        const selected = isSelected(photo.id);
        return (
          <li key={photo.id} className={selected ? "is-selected" : undefined}>
            <button
              type="button"
              className="photo-tile"
              aria-pressed={selected}
              aria-label={`Selecionar foto ${i + 1}`}
              onClick={() => onToggle(photo.id)}
            >
              <img src={assetUrl(photo.previewUrl)} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" />
              <span className="tick" aria-hidden="true">
                {selected ? "✓" : ""}
              </span>
            </button>
            <button type="button" className="zoom-btn" onClick={() => onZoom(i)} aria-label={`Ampliar foto ${i + 1}`}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Zm5.5-2 5 5M10.5 7.5v6M7.5 10.5h6" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
