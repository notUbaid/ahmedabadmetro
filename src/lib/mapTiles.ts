import L from 'leaflet';

// Single OSM host (no a/b/c subdomains): OSM now recommends it, it reuses one HTTP/2 connection,
// and it matches the <link rel="preconnect"> in index.html.
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
const FALLBACK_ATTRIBUTION = 'Fallback tiles: HOT / OSM France';

/**
 * Tile to try when an OSM tile fails: the keyless OSM-France "HOT" style. (CARTO, the previous
 * fallback, now serves an "API KEY REQUIRED" watermark tile to keyless requests.)
 * Returns null for anything else, so a failing fallback can never loop.
 */
export const getFallbackTileUrl = (src: string): string | null => {
  if (src.includes('://tile.openstreetmap.org/')) {
    return src.replace('://tile.openstreetmap.org/', '://a.tile.openstreetmap.fr/hot/');
  }
  return null;
};

/** Adds the base map tiles with a provider fallback for failed tiles. */
export const addBaseTileLayer = (map: L.Map, options: L.TileLayerOptions = {}): L.TileLayer => {
  const layer = L.tileLayer(OSM_URL, {
    attribution: OSM_ATTRIBUTION,
    maxNativeZoom: 19,
    maxZoom: 22,
    ...options,
  }).addTo(map);

  let fallbackAttributed = false;
  layer.on('tileerror', (e: { tile: HTMLImageElement }) => {
    const fallback = getFallbackTileUrl(e.tile.src);
    if (!fallback || fallback === e.tile.src) return;
    if (!fallbackAttributed) {
      fallbackAttributed = true;
      map.attributionControl?.addAttribution(FALLBACK_ATTRIBUTION);
    }
    e.tile.src = fallback;
  });

  return layer;
};
