import { Link } from "react-router-dom";
import type { EventSummary } from "../api/client";
import { formatDate, formatPrice, initials } from "../lib/format";

export function EventCard({ event }: { event: EventSummary }) {
  return (
    <Link to={`/eventos/${event.slug}`} className="event-card">
      <div className="event-cover">
        {event.coverUrl ? (
          <img src={event.coverUrl} alt="" loading="lazy" />
        ) : (
          <span className="event-cover-fallback" aria-hidden="true">
            {initials(event.name)}
          </span>
        )}
      </div>
      <div className="event-info">
        <h2>{event.name}</h2>
        <p className="muted">
          {formatDate(event.date)}
          {event.location ? ` · ${event.location}` : ""}
        </p>
        <p className="price">{formatPrice(event.pricePerPhoto)} por foto</p>
      </div>
    </Link>
  );
}
