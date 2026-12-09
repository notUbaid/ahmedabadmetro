import { Suspense, lazy, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RouteSeoLanding } from '@/components/RouteSeoLanding';
import { AppSplash } from '@/components/AppSplash';
import { resolveSeoPathname } from '@/lib/seoRoutes';

const loadMetroMap = () => import('@/components/MetroMap');
const MetroMap = lazy(loadMetroMap);

// Start fetching the interactive map chunk immediately on entry unless serving a pure SEO route landing page.
if (typeof window !== 'undefined') {
  const initialSeo = resolveSeoPathname(window.location.pathname);
  const initialParams = new URLSearchParams(window.location.search);
  const forceMap =
    initialParams.get('view') === 'map' ||
    initialParams.has('joinTrain') ||
    initialParams.has('depMins');
  if (!initialSeo.routePair || forceMap) {
    void loadMetroMap();
  }
}

const Index = () => {
  const location = useLocation();
  const seoResolved = resolveSeoPathname(location.pathname);
  const [forceInteractiveMap, setForceInteractiveMap] = useState(false);

  // Reset interactive map override when navigating to a different /route/:slug page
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
      <RouteSeoLanding
        fromId={seoResolved.routePair.fromId}
        toId={seoResolved.routePair.toId}
        onOpenLiveMap={() => {
          void loadMetroMap();
          setForceInteractiveMap(true);
        }}
      />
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
