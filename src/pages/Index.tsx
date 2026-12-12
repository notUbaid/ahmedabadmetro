import { Suspense, lazy, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppSplash } from '@/components/AppSplash';
import { resolveSeoPathname } from '@/lib/seoRoutes';
import { trackAction } from '@/lib/analytics';

const loadRouteSeoLanding = () =>
  import('@/components/RouteSeoLanding').then((m) => ({ default: m.RouteSeoLanding }));
const RouteSeoLanding = lazy(loadRouteSeoLanding);

const loadPlaceSeoLanding = () =>
  import('@/components/PlaceSeoLanding').then((m) => ({ default: m.PlaceSeoLanding }));
const PlaceSeoLanding = lazy(loadPlaceSeoLanding);

const loadMetroMap = () => import('@/components/MetroMap');
const MetroMap = lazy(loadMetroMap);

// Start fetching the interactive map chunk immediately on entry unless serving a pure SEO route/landmark landing page.
if (typeof window !== 'undefined') {
  const initialSeo = resolveSeoPathname(window.location.pathname);
  const initialParams = new URLSearchParams(window.location.search);
  const forceMap =
    initialParams.get('view') === 'map' ||
    initialParams.has('joinTrain') ||
    initialParams.has('depMins');
  const isLightweightSeo = Boolean(
    initialSeo.routePair || initialSeo.isPlacesDirectory || initialSeo.placeSlug
  );
  if (!isLightweightSeo || forceMap) {
    void loadMetroMap();
  } else if (initialSeo.routePair) {
    void loadRouteSeoLanding();
  } else {
    void loadPlaceSeoLanding();
  }
}

const Index = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const seoResolved = resolveSeoPathname(location.pathname);
  const [forceInteractiveMap, setForceInteractiveMap] = useState(false);

  // Reset interactive map override when navigating to a different SEO page
  useEffect(() => {
    setForceInteractiveMap(false);
  }, [location.pathname]);

  const params = new URLSearchParams(location.search);
  const hasMapAction =
    params.get('view') === 'map' ||
    params.has('joinTrain') ||
    params.has('depMins');

  if (seoResolved.routePair && !forceInteractiveMap && !hasMapAction) {
    return (
      <Suspense fallback={null}>
        <RouteSeoLanding
          fromId={seoResolved.routePair.fromId}
          toId={seoResolved.routePair.toId}
          onOpenLiveMap={() => {
            trackAction('map_open_from_seo');
            void loadMetroMap();
            setForceInteractiveMap(true);
          }}
        />
      </Suspense>
    );
  }

  if ((seoResolved.isPlacesDirectory || seoResolved.placeSlug) && !forceInteractiveMap && !hasMapAction) {
    return (
      <Suspense fallback={null}>
        <PlaceSeoLanding
          placeSlug={seoResolved.placeSlug}
          onOpenStationMap={(stationId) => {
            trackAction('map_open_from_seo');
            void loadMetroMap();
            if (stationId) {
              navigate(`/?station=${encodeURIComponent(stationId)}&view=map`);
            } else {
              setForceInteractiveMap(true);
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="fixed inset-0 w-full h-full bg-background">
      <Suspense fallback={<AppSplash isSuspenseFallback />}>
        <MetroMap />
      </Suspense>
    </div>
  );
};

export default Index;
