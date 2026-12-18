import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import { Lightbox } from "../components/Lightbox";
import { PhotoGrid } from "../components/PhotoGrid";
import { EmptyState, ErrorState, Loading } from "../components/StateViews";
import { useResource } from "../hooks/useResource";
import { usePhotos } from "../hooks/usePhotos";
import { formatDate, formatPrice } from "../lib/format";

export function EventPage() {
  const { slug = "" } = useParams();
  const event = useResource((signal) => api.getEvent(slug, signal), [slug]);
  const gallery = usePhotos(slug);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  if (event.loading) return <Loading label="Carregando evento…" />;
  if (event.error) {
    return event.error.status === 404 ? (
      <EmptyState title="Evento não encontrado">
        Esse evento não existe ou ainda não foi publicado. <Link to="/">Ver todos os eventos</Link>
      </EmptyState>
    ) : (
      <ErrorState message={event.error.message} onRetry={event.reload} />
    );
  }
  if (!event.data) return null;
  const e = event.data;

  return (
    <>
      <nav className="crumbs" aria-label="Navegação">
        <Link to="/">← Todos os eventos</Link>
      </nav>

      <section className="event-head">
        <h1>{e.name}</h1>
        <p className="muted">
          {formatDate(e.date)}
          {e.location ? ` · ${e.location}` : ""}
        </p>
        <p className="price">{formatPrice(e.pricePerPhoto)} por foto</p>
        <Link to={`/eventos/${e.slug}/buscar`} className="btn btn-primary cta">
          Encontrar minhas fotos
        </Link>
      </section>

      <section aria-labelledby="gallery-title">
        <h2 id="gallery-title" className="section-title">
          Fotos do evento{!gallery.loading && !gallery.error ? <span className="count"> · {gallery.total}</span> : null}
        </h2>

        {gallery.loading && <Loading label="Carregando fotos…" />}
        {gallery.error && gallery.photos.length === 0 && <ErrorState message={gallery.error.message} onRetry={gallery.retry} />}

        {!gallery.loading && !gallery.error && gallery.total === 0 && (
          <EmptyState title="Ainda não há fotos neste evento">As fotos aparecem aqui assim que o fotógrafo enviar.</EmptyState>
        )}

        {gallery.photos.length > 0 && (
          <>
            <PhotoGrid photos={gallery.photos} onOpen={setOpenIndex} />
            {gallery.error && <ErrorState message={gallery.error.message} onRetry={gallery.retry} />}
            {gallery.hasMore && !gallery.error && (
              <div className="more">
                <button type="button" className="btn btn-secondary" onClick={gallery.loadMore} disabled={gallery.loadingMore}>
                  {gallery.loadingMore ? "Carregando…" : `Carregar mais fotos (${gallery.photos.length} de ${gallery.total})`}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {openIndex !== null && (
        <Lightbox photos={gallery.photos} index={openIndex} onClose={() => setOpenIndex(null)} onChange={setOpenIndex} />
      )}
    </>
  );
}
