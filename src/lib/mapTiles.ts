import L from 'leaflet';

// Single OSM host (no a/b/c subdomains): OSM now recommends it, it reuses one HTTP/2 connection,
// and it matches the <link rel="preconnect"> in index.html.
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const CARTO_DARK_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
const CARTO_ATTRIBUTION = '© OpenStreetMap contributors © CARTO';

const isDarkTheme = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

/**
 * Fallback chain when a tile fails: OSM → CARTO Voyager (light); CARTO dark → OSM.
 * Each step maps to a URL the next rule doesn't match, so it can never loop.
 */
export const getFallbackTileUrl = (src: string): string | null => {
  if (src.includes('://tile.openstreetmap.org/')) {
    return src.replace('://tile.openstreetmap.org/', '://a.basemaps.cartocdn.com/rastertiles/voyager/');
  }
  if (src.includes('.basemaps.cartocdn.com/dark_all/')) {
    return src.replace(/:\/\/[a-d]\.basemaps\.cartocdn\.com\/dark_all\//, '://tile.openstreetmap.org/');
  }
  return null;
};

/**
 * Adds the base map tiles. Dark mode uses CARTO's dark tiles instead of a CSS invert filter on
 * the tile pane (which the GPU re-applies on every pan/zoom frame). Follows theme changes live.
 * Returns a cleanup function.
 */
export const addThemedTileLayer = (map: L.Map, options: L.TileLayerOptions = {}): (() => void) => {
  let dark = isDarkTheme();

  const layer = L.tileLayer(dark ? CARTO_DARK_URL : OSM_URL, {
    attribution: dark ? CARTO_ATTRIBUTION : OSM_ATTRIBUTION,
    subdomains: 'abcd',
    maxNativeZoom: 19,
    maxZoom: 22,
    ...options,
  }).addTo(map);

  layer.on('tileerror', (e: { tile: HTMLImageElement }) => {
    const fallback = getFallbackTileUrl(e.tile.src);
    if (fallback && fallback !== e.tile.src) {
      e.tile.src = fallback;
    }
  });

  const observer = new MutationObserver(() => {
    const nowDark = isDarkTheme();
    if (nowDark === dark) return;
    dark = nowDark;
    map.attributionControl?.removeAttribution(nowDark ? OSM_ATTRIBUTION : CARTO_ATTRIBUTION);
    map.attributionControl?.addAttribution(nowDark ? CARTO_ATTRIBUTION : OSM_ATTRIBUTION);
    layer.setUrl(nowDark ? CARTO_DARK_URL : OSM_URL);
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  return () => observer.disconnect();
};
