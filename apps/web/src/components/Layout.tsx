import { Link, Outlet } from "react-router-dom";

export const APP_NAME = import.meta.env.VITE_APP_NAME ?? "Fotos de Eventos";

export function Layout() {
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand" aria-label={`${APP_NAME} — página inicial`}>
            <svg viewBox="0 0 64 64" width="28" height="28" aria-hidden="true">
              <rect width="64" height="64" rx="14" fill="currentColor" />
              <rect x="12" y="20" width="40" height="28" rx="6" fill="none" stroke="#111827" strokeWidth="4" />
              <circle cx="32" cy="34" r="7" fill="#f59e0b" />
            </svg>
            <span>{APP_NAME}</span>
          </Link>
        </div>
      </header>
      <main className="container main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container">
          <p>As fotos exibidas têm marca d’água. Você recebe a versão original após a compra.</p>
        </div>
      </footer>
    </>
  );
}
