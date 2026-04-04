import { describe, expect, it, vi } from 'vitest';

import { geocodeWithinTroy } from '@/lib/redroute/geocoding';

describe('bounded Troy geocoding', () => {
  it('returns the first feature inside the Troy bounds', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        features: [
          {
            text: 'Far Away',
            place_name: 'Far Away, New York',
            center: [-74.1, 43.2],
          },
          {
            text: 'Starbuck Island',
            place_name: 'Starbuck Island, Troy, New York',
            center: [-73.6831, 42.7271],
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const previousToken = process.env.MAPBOX_ACCESS_TOKEN;
    process.env.MAPBOX_ACCESS_TOKEN = 'test-token';

    const result = await geocodeWithinTroy('Starbuck Island', {
      proximity: [-73.678, 42.7298],
      fetchImpl,
    });

    expect(result).toEqual({
      name: 'Starbuck Island',
      placeName: 'Starbuck Island, Troy, New York',
      coordinates: [-73.6831, 42.7271],
    });

    process.env.MAPBOX_ACCESS_TOKEN = previousToken;
  });

  it('returns null when no feature lands inside the bounded Troy area', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        features: [
          {
            text: 'Albany',
            place_name: 'Albany, New York',
            center: [-73.7562, 42.6526],
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const previousToken = process.env.MAPBOX_ACCESS_TOKEN;
    process.env.MAPBOX_ACCESS_TOKEN = 'test-token';

    const result = await geocodeWithinTroy('Albany', {
      fetchImpl,
    });

    expect(result).toBeNull();

    process.env.MAPBOX_ACCESS_TOKEN = previousToken;
  });
});
