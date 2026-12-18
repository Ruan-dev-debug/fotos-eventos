import { Link } from "react-router-dom";
import { EmptyState } from "../components/StateViews";

export function NotFoundPage() {
  return (
    <EmptyState title="Página não encontrada">
      Confira o endereço ou <Link to="/">volte para o início</Link>.
    </EmptyState>
  );
}
