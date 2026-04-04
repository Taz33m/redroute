import { describe, expect, it } from 'vitest';

import corridorProfiles from '@/data/redroute_corridors.json';
import { analyzeWalkingRoute, getSafetySnapshotMeta, matchCorridor } from '@/lib/redroute/safety';
import { buildNormalizedSafetySnapshot } from '@/lib/redroute/safety-normalization';

describe('NY safety normalization', () => {
  it('builds a snapshot with corridor-level crash and traffic scores', () => {
    const snapshot = buildNormalizedSafetySnapshot({
      corridorProfiles: corridorProfiles as any,
      crashCases: [
        { dot_reference_marker_location: '7 14091008' },
        { dot_reference_marker_location: '7 14091009' },
        { dot_reference_marker_location: '4 14012003' },
      ],
      severityRows: [
        { injury_severity: 'Minor', total: '10' },
        { injury_severity: 'Severe', total: '2' },
      ],
      aadtRows: [
        { aadt_year: '2019', road_name: 'HOOSICK ST', state_route: '7', count: '30000', length: '20' },
        { aadt_year: '2019', road_name: 'SAGE AVE', state_route: '', count: '7000', length: '20' },
      ],
      disruptionRows: [
        {
          facility_name: 'NY 7',
          event_type: 'crash',
          event_description: 'Crash on NY 7 near Troy',
          latitude: '42.7403',
          longitude: '-73.6885',
        },
        {
          facility_name: 'NY 7',
          event_type: 'roadwork',
          event_description: 'Roadwork on NY 7',
          latitude: '42.7392',
          longitude: '-73.6767',
        },
      ],
      crashStartDate: '2022-01-01T00:00:00.000Z',
      crashEndDate: '2025-01-01T00:00:00.000Z',
      disruptionStartDate: '2024-01-01T00:00:00.000Z',
      disruptionEndDate: '2025-01-01T00:00:00.000Z',
      generatedAt: '2025-01-01T00:00:00.000Z',
    });

    const hoosick = snapshot.corridors.find((corridor) => corridor.id === 'hoosick');
    const sage = snapshot.corridors.find((corridor) => corridor.id === 'sage');

    expect(hoosick?.trafficSource).toBe('aadt');
    expect(hoosick?.crashSource).toBe('marker');
    expect(hoosick?.disruptionSource).toBe('511-history');
    expect((hoosick?.disruptionScore ?? 0) > (sage?.disruptionScore ?? 0)).toBe(true);
    expect((hoosick?.combinedScore ?? 0) > (sage?.combinedScore ?? 0)).toBe(true);
  });
});

describe('corridor matching and walking analysis', () => {
  it('matches named streets to RedRoute corridors', () => {
    expect(matchCorridor('Turn left on Sage Ave')?.id).toBe('sage');
    expect(matchCorridor('Continue along Hoosick Street')?.id).toBe('hoosick');
  });

  it('scores a Hoosick-heavy route worse than a Sage-heavy route', () => {
    const hoosickAnalysis = analyzeWalkingRoute({
      distance: 900,
      duration: 720,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-73.6738, 42.7347],
          [-73.671, 42.735],
        ],
      },
      legs: [
        {
          steps: [
            {
              name: 'Hoosick Street',
              distance: 900,
              duration: 720,
              maneuver: {
                location: [-73.6738, 42.7347],
              },
            },
          ],
        },
      ],
    });

    const sageAnalysis = analyzeWalkingRoute({
      distance: 900,
      duration: 720,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-73.6784, 42.7306],
          [-73.6773, 42.731],
        ],
      },
      legs: [
        {
          steps: [
            {
              name: 'Sage Avenue',
              distance: 900,
              duration: 720,
              maneuver: {
                location: [-73.6784, 42.7306],
              },
            },
          ],
        },
      ],
    });

    expect(hoosickAnalysis.risk).toBeGreaterThan(sageAnalysis.risk);
    expect(hoosickAnalysis.topTrafficCorridor).toBe('Hoosick Street corridor');
    expect(hoosickAnalysis.topDisruptionCorridor).toBe('Hoosick Street corridor');
    expect(hoosickAnalysis.safetyFactors.some((factor) => factor.kind === 'pedestrian-infrastructure')).toBe(true);
  });
});

describe('snapshot metadata', () => {
  it('exposes NY safety source metadata for the API layer', () => {
    const meta = getSafetySnapshotMeta();

    expect(meta.generatedAt).toBeTruthy();
    expect(meta.sources).toContain('NY Open Data crash history (DMV corridor priors)');
    expect(meta.sources).toContain('NY Open Data traffic volume (NYSDOT AADT)');
    expect(meta.sources).toContain('NY Open Data sidewalks and curb ramps on state-owned corridors');
    expect(meta.sources).toContain('511 NY historical disruptions (not live incident alerts)');
  });
});
