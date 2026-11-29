import { describe, it, expect, vi } from 'vitest';

// Leaflet touches window/document at import time; the fallback logic under test doesn't need it.
vi.mock('leaflet', () => ({ default: {} }));

import { getFallbackTileUrl } from '../mapTiles';

describe('getFallbackTileUrl', () => {
  it('falls back from OSM to CARTO Voyager', () => {
    expect(getFallbackTileUrl('https://tile.openstreetmap.org/12/2945/1755.png'))
      .toBe('https://a.basemaps.cartocdn.com/rastertiles/voyager/12/2945/1755.png');
  });

  it('falls back from CARTO dark to OSM', () => {
    expect(getFallbackTileUrl('https://c.basemaps.cartocdn.com/dark_all/12/2945/1755.png'))
      .toBe('https://tile.openstreetmap.org/12/2945/1755.png');
  });

  it('stops at Voyager so a failing provider can never loop', () => {
    expect(getFallbackTileUrl('https://a.basemaps.cartocdn.com/rastertiles/voyager/12/2945/1755.png')).toBeNull();
  });

  it('dark → OSM → Voyager → stop terminates within three steps', () => {
    let url: string | null = 'https://b.basemaps.cartocdn.com/dark_all/1/2/3.png';
    const seen: string[] = [];
    while (url && seen.length < 10) {
      seen.push(url);
      url = getFallbackTileUrl(url);
    }
    expect(seen).toHaveLength(3);
  });
});
