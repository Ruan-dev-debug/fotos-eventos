import { useEffect, useRef, type ReactNode } from "react";
import { assetUrl, type PhotoSummary } from "../api/client";

interface Props {
  photos: PhotoSummary[];
  index: number;
  onClose: () => void;
  onChange: (index: number) => void;
  /** Botões extras sob a foto (ex.: selecionar para compra). */
  renderActions?: (photo: PhotoSummary) => ReactNode;
}

/** Foto ampliada. Esc fecha, setas navegam; o foco volta ao ponto de origem ao fechar. */
export function Lightbox({ photos, index, onClose, onChange, renderActions }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const photo = photos[index];
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onChange(index - 1);
      else if (e.key === "ArrowRight" && hasNext) onChange(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, hasPrev, hasNext, onClose, onChange]);

  if (!photo) return null;

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Foto ${index + 1} de ${photos.length}`} onClick={onClose}>
      <button ref={closeRef} type="button" className="lb-btn lb-close" onClick={onClose} aria-label="Fechar">
        ×
      </button>
      {hasPrev && (
        <button
          type="button"
          className="lb-btn lb-prev"
          onClick={(e) => {
            e.stopPropagation();
            onChange(index - 1);
          }}
          aria-label="Foto anterior"
        >
          ‹
        </button>
      )}
      <img src={assetUrl(photo.previewUrl)} alt={`Foto ${index + 1}`} onClick={(e) => e.stopPropagation()} />
      {hasNext && (
        <button
          type="button"
          className="lb-btn lb-next"
          onClick={(e) => {
            e.stopPropagation();
            onChange(index + 1);
          }}
          aria-label="Próxima foto"
        >
          ›
        </button>
      )}
      {renderActions && (
        <div className="lb-actions" onClick={(e) => e.stopPropagation()}>
          {renderActions(photo)}
        </div>
      )}
      <p className="lb-count">
        {index + 1} / {photos.length}
      </p>
    </div>
  );
}
