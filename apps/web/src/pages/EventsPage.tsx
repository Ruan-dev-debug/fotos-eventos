import { api } from "../api/client";
import { EventCard } from "../components/EventCard";
import { EmptyState, ErrorState, Loading } from "../components/StateViews";
import { useResource } from "../hooks/useResource";

export function EventsPage() {
  const { data, error, loading, reload } = useResource((signal) => api.listEvents(signal), []);

  return (
    <>
      <section className="hero">
        <h1>Encontre suas fotos do evento</h1>
        <p>Escolha o evento, envie uma selfie e a gente mostra só as fotos em que você aparece.</p>
      </section>

      {loading && <Loading label="Carregando eventos…" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState title="Nenhum evento disponível por enquanto">Volte em breve: novos eventos aparecem aqui.</EmptyState>
      )}
      {data && data.length > 0 && (
        <ul className="event-grid">
          {data.map((event) => (
            <li key={event.id}>
              <EventCard event={event} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
