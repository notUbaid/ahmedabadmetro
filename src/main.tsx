import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initPwaUpdate } from "./lib/pwaUpdate";
import { resolveSeoPathname } from "./lib/seoRoutes";

// Initialize PWA auto-updater and background lifecycle listeners
initPwaUpdate();

const rootEl = document.getElementById('root')!;
const params = new URLSearchParams(window.location.search);
const forceMap =
  params.get('view') === 'map' || params.has('joinTrain') || params.has('depMins');
const initialSeo = resolveSeoPathname(window.location.pathname);

// Keep pre-rendered /route/*, /places, and /near/* HTML painted until its chunk resolves (zero Suspense CLS).
if (initialSeo.routePair && !forceMap) {
  void import('./components/RouteSeoLanding').then(() => {
    createRoot(rootEl).render(<App />);
  });
} else if ((initialSeo.isPlacesDirectory || initialSeo.placeSlug) && !forceMap) {
  void import('./components/PlaceSeoLanding').then(() => {
    createRoot(rootEl).render(<App />);
  });
} else {
  createRoot(rootEl).render(<App />);
}
