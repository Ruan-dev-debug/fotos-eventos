import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { EventPage } from "./pages/EventPage";
import { EventsPage } from "./pages/EventsPage";
import { SearchPage } from "./pages/SearchPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<EventsPage />} />
        <Route path="eventos/:slug" element={<EventPage />} />
        <Route path="eventos/:slug/buscar" element={<SearchPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
