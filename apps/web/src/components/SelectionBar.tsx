import { formatPrice } from "../lib/format";

interface Props {
  count: number;
  pricePerPhoto: number;
}

/** Resumo fixo no rodapé da tela: quantas fotos e quanto custam. */
export function SelectionBar({ count, pricePerPhoto }: Props) {
  return (
    <div className="selection-bar" role="region" aria-label="Resumo da seleção">
      <div className="container selection-inner">
        <p className="selection-summary" aria-live="polite">
          {count === 0 ? (
            <span className="muted">Toque nas fotos que você quer comprar</span>
          ) : (
            <>
              <strong>
                {count} {count === 1 ? "foto selecionada" : "fotos selecionadas"}
              </strong>
              <span className="selection-total">{formatPrice(count * pricePerPhoto)}</span>
            </>
          )}
        </p>
        {/* O pagamento chega na Etapa 07; até lá o botão fica desativado e avisa. */}
        <button type="button" className="btn btn-primary" disabled aria-describedby="soon-note">
          Ir para o pagamento
        </button>
        <span id="soon-note" className="sr-only">
          O pagamento ainda não está disponível.
        </span>
      </div>
    </div>
  );
}
