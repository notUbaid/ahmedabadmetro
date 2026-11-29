import { describe, it, expect, vi } from 'vitest';

// Leaflet touches window/document at import time; the fallback logic under test doesn't need it.
vi.mock('leaflet', () => ({ default: {} }));

import { getFallbackTileUrl } from '../mapTiles';

describe('getFallbackTileUrl', () => {
  it('falls back from OSM to the keyless HOT style', () => {
    expect(getFallbackTileUrl('https://tile.openstreetmap.org/12/2945/1755.png'))
      .toBe('https://a.tile.openstreetmap.fr/hot/12/2945/1755.png');
  });

  it('never falls back to CARTO (it serves an API-key watermark without a key)', () => {
    expect(getFallbackTileUrl('https://tile.openstreetmap.org/1/2/3.png')).not.toContain('cartocdn');
  });

  it('stops after the fallback so a failing provider can never loop', () => {
    expect(getFallbackTileUrl('https://a.tile.openstreetmap.fr/hot/12/2945/1755.png')).toBeNull();
    let url: string | null = 'https://tile.openstreetmap.org/1/2/3.png';
    const seen: string[] = [];
    while (url && seen.length < 10) {
      seen.push(url);
      url = getFallbackTileUrl(url);
    }
    expect(seen).toHaveLength(2);
  });
});
