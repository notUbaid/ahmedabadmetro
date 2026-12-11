import { describe, it, expect, vi } from 'vitest';

// Leaflet touches window/document at import time; provide a lightweight tileLayer emitter for runtime tests.
const { mockTileLayerAddTo, tileErrorHandlers } = vi.hoisted(() => ({
  mockTileLayerAddTo: vi.fn(),
  tileErrorHandlers: [] as Array<(e: { tile: { src: string } }) => void>,
}));

vi.mock('leaflet', () => ({
  default: {
    tileLayer: vi.fn((url: string, opts: Record<string, unknown>) => {
      const layer = {
        url,
        opts,
        addTo: vi.fn(() => {
          mockTileLayerAddTo(url, opts);
          return layer;
        }),
        on: vi.fn((event: string, cb: (e: { tile: { src: string } }) => void) => {
          if (event === 'tileerror') tileErrorHandlers.push(cb);
          return layer;
        }),
      };
      return layer;
    }),
  },
}));

import L from 'leaflet';
import { getFallbackTileUrl, addBaseTileLayer } from '../mapTiles';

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

describe('addBaseTileLayer', () => {
  it('attaches OSM tiles, forwards Leaflet options, swaps failed tiles once, and deduplicates fallback attribution', () => {
    tileErrorHandlers.length = 0;
    const addAttribution = vi.fn();
    const mockMap = { attributionControl: { addAttribution } } as unknown as L.Map;

    addBaseTileLayer(mockMap, { updateWhenIdle: true, keepBuffer: 3 });

    expect(mockTileLayerAddTo).toHaveBeenCalledWith(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      expect.objectContaining({
        maxNativeZoom: 19,
        maxZoom: 22,
        updateWhenIdle: true,
        keepBuffer: 3,
      })
    );
    expect(tileErrorHandlers).toHaveLength(1);

    const tile1 = { src: 'https://tile.openstreetmap.org/11/1436/888.png' };
    const tile2 = { src: 'https://tile.openstreetmap.org/11/1437/888.png' };
    tileErrorHandlers[0]({ tile: tile1 });
    tileErrorHandlers[0]({ tile: tile2 });

    expect(tile1.src).toBe('https://a.tile.openstreetmap.fr/hot/11/1436/888.png');
    expect(tile2.src).toBe('https://a.tile.openstreetmap.fr/hot/11/1437/888.png');
    expect(addAttribution).toHaveBeenCalledTimes(1);

    // Repeating error on already fallen-back tile must NOT mutate src or loop
    tileErrorHandlers[0]({ tile: tile1 });
    expect(tile1.src).toBe('https://a.tile.openstreetmap.fr/hot/11/1436/888.png');
  });
});
