import { describe, expect, it } from 'vitest';

import corridorProfiles from '@/data/redroute_corridors.json';
import { buildNormalizedAccessibilitySnapshot } from '@/lib/redroute/accessibility-normalization.js';

describe('NY accessibility normalization', () => {
  it('maps NYSDOT sidewalks and curb ramps to RedRoute corridors', () => {
    const snapshot = buildNormalizedAccessibilitySnapshot({
      corridorProfiles: corridorProfiles as any,
      sidewalkRows: [
        {
          county: 'REN',
          road: 'Hoosick St',
          route: 'NY7',
          from_desc: '15th St',
          to_desc: 'Burdett Ave',
        },
      ],
      curbRampRows: [
        {
          county: 'RENSSELAER',
          road: 'Congress St',
          route: 'NY2',
          lat: '42.729',
          lon: '-73.6908',
        },
      ],
      generatedAt: '2026-04-04T00:00:00.000Z',
    });

    const hoosick = snapshot.corridors.find((corridor) => corridor.id === 'hoosick');
    const congress = snapshot.corridors.find((corridor) => corridor.id === 'congress');
    const federal = snapshot.corridors.find((corridor) => corridor.id === 'federal');

    expect(hoosick?.sidewalkPresent).toBe(true);
    expect(hoosick?.curbRampPresent).toBe(false);
    expect(congress?.curbRampPresent).toBe(true);
    expect((federal?.featureCount ?? 0) > 0).toBe(false);
  });
});
