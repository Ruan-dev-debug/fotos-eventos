import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, type PhotoSummary, type SearchResult } from "../api/client";
import { CameraCapture } from "../components/CameraCapture";
import { Lightbox } from "../components/Lightbox";
import { ResultsGrid } from "../components/ResultsGrid";
import { SelectionBar } from "../components/SelectionBar";
import { EmptyState, ErrorState, Loading } from "../components/StateViews";
import { useResource } from "../hooks/useResource";
import { useSelection } from "../hooks/useSelection";
import { prepareSelfie } from "../lib/image";

type Phase =
  | { name: "pick" }
  | { name: "camera" }
  | { name: "searching" }
  | { name: "results"; result: SearchResult }
  | { name: "error"; error: ApiError };

/** Códigos que a API devolve quando o problema é a selfie (e não o servidor). */
const SELFIE_CODES = new Set(["no_face", "multiple_faces", "face_too_small", "invalid_image", "unsupported_format"]);

const canUseCamera = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext !== false;

export function SearchPage() {
  const { slug = "" } = useParams();
  const event = useResource((signal) => api.getEvent(slug, signal), [slug]);
  const selection = useSelection(slug);

  const [phase, setPhase] = useState<Phase>({ name: "pick" });
  const [selfie, setSelfie] = useState<Blob | null>(null);
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // A selfie vive só na memória desta tela: some ao sair.
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (!selfie) return setSelfieUrl(null);
    const url = URL.createObjectURL(selfie);
    setSelfieUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selfie]);

  const photos: PhotoSummary[] = useMemo(
    () =>
      phase.name === "results"
        ? phase.result.matches.map((m) => ({ id: m.photoId, previewUrl: m.previewUrl, createdAt: "" }))
        : [],
    [phase],
  );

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
  const ev = event.data;

  async function search(blob: Blob) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase({ name: "searching" });
    try {
      const prepared = await prepareSelfie(blob);
      const result = await api.searchBySelfie(slug, prepared, ctrl.signal);
      setPhase({ name: "results", result });
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setPhase({ name: "error", error: err instanceof ApiError ? err : new ApiError("Algo deu errado. Tente novamente.", 0) });
    }
  }

  function restart() {
    setSelfie(null);
    setPhase({ name: "pick" });
  }

  const back = (
    <nav className="crumbs" aria-label="Navegação">
      <Link to={`/eventos/${ev.slug}`}>← {ev.name}</Link>
    </nav>
  );

  // ---------- Resultados ----------
  if (phase.name === "results") {
    const { matches, } = phase.result;
    const incomplete = !phase.result.indexing.complete;
    return (
      <>
        {back}
        <section className="event-head">
          <h1>Suas fotos</h1>
          <p className="muted">{ev.name}</p>
        </section>

        {incomplete && (
          <div className="notice" role="status">
            <p>
              <strong>Ainda estamos processando algumas fotos deste evento.</strong> Podem aparecer mais fotos suas daqui a pouco.
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => selfie && search(selfie)}>
              Buscar de novo
            </button>
          </div>
        )}

        {matches.length === 0 ? (
          <EmptyState title="Não encontramos fotos suas por enquanto">
            {incomplete
              ? "Pode ser que elas ainda estejam sendo processadas. Tente de novo em alguns minutos."
              : "Tente outra selfie, de frente e com boa luz. Você também pode ver todas as fotos do evento."}
          </EmptyState>
        ) : (
          <>
            <div className="results-head">
              <h2 className="section-title">
                {matches.length === 1 ? "Encontramos 1 foto" : `Encontramos ${matches.length} fotos`}
              </h2>
              <div className="row">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => selection.select(photos.map((p) => p.id))}>
                  Selecionar todas
                </button>
                {selection.count > 0 && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={selection.clear}>
                    Limpar
                  </button>
                )}
              </div>
            </div>
            <ResultsGrid photos={photos} isSelected={selection.has} onToggle={selection.toggle} onZoom={setZoomIndex} />
          </>
        )}

        <div className="row actions-row">
          <button type="button" className="btn btn-secondary" onClick={restart}>
            Usar outra selfie
          </button>
          <Link to={`/eventos/${ev.slug}`} className="btn btn-secondary">
            Ver todas as fotos do evento
          </Link>
        </div>

        {matches.length > 0 && <SelectionBar count={selection.count} pricePerPhoto={ev.pricePerPhoto} />}

        {zoomIndex !== null && (
          <Lightbox
            photos={photos}
            index={zoomIndex}
            onClose={() => setZoomIndex(null)}
            onChange={setZoomIndex}
            renderActions={(photo) => (
              <button
                type="button"
                className={selection.has(photo.id) ? "btn btn-secondary" : "btn btn-primary"}
                onClick={() => selection.toggle(photo.id)}
              >
                {selection.has(photo.id) ? "Remover da seleção" : "Selecionar esta foto"}
              </button>
            )}
          />
        )}
      </>
    );
  }

  // ---------- Buscando ----------
  if (phase.name === "searching") {
    return (
      <>
        {back}
        <Loading label="Procurando suas fotos… isso leva alguns segundos." />
      </>
    );
  }

  // ---------- Erro ----------
  if (phase.name === "error") {
    const selfieProblem = !!phase.error.code && SELFIE_CODES.has(phase.error.code);
    return (
      <>
        {back}
        <ErrorState message={phase.error.message} onRetry={selfieProblem || !selfie ? undefined : () => search(selfie)} />
        <div className="row center">
          <button type="button" className="btn btn-primary" onClick={restart}>
            Usar outra selfie
          </button>
        </div>
      </>
    );
  }

  // ---------- Escolher a selfie ----------
  return (
    <>
      {back}
      <section className="event-head">
        <h1>Encontre suas fotos</h1>
        <p className="muted">{ev.name}</p>
      </section>

      <section className="panel" aria-labelledby="selfie-title">
        {phase.name === "camera" ? (
          <CameraCapture
            onCapture={(blob) => {
              setSelfie(blob);
              setPhase({ name: "pick" });
            }}
            onCancel={() => setPhase({ name: "pick" })}
          />
        ) : (
          <>
            <h2 id="selfie-title">Envie uma selfie</h2>
            <p className="muted">Com ela, mostramos só as fotos do evento em que você aparece.</p>

            {selfieUrl && selfie ? (
              <div className="selfie-preview">
                <img src={selfieUrl} alt="Sua selfie escolhida" />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelfie(null)}>
                  Trocar foto
                </button>
              </div>
            ) : (
              <div className="row">
                {canUseCamera() && (
                  <button type="button" className="btn btn-secondary" onClick={() => setPhase({ name: "camera" })}>
                    Usar a câmera
                  </button>
                )}
                <label className="btn btn-secondary file-btn">
                  Tirar ou escolher uma foto
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="user"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setSelfie(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}

            <ul className="tips">
              <li>Rosto de frente, com boa luz</li>
              <li>Só você na foto</li>
              <li>Sem óculos escuros, boné ou máscara</li>
            </ul>

            <label className="consent">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                Concordo em usar o reconhecimento facial da minha selfie para encontrar minhas fotos neste evento. A selfie é usada
                só nesta busca: <strong>não é guardada</strong> e não é compartilhada.
              </span>
            </label>

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!selfie || !consent}
              onClick={() => selfie && search(selfie)}
            >
              Buscar minhas fotos
            </button>
            {selfie && !consent && <p className="hint">Marque a concordância acima para continuar.</p>}
          </>
        )}
      </section>
    </>
  );
}
