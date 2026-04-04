import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RedRouteResults from '@/components/RedRouteResults';

const ECAV: [number, number] = [-73.66654393799506, 42.73131441959902];
const STUDENT_UNION: [number, number] = [-73.676737, 42.730711];
const WALKOVER: [number, number] = [-73.67764, 42.72947];
const RIVERFRONT: [number, number] = [-73.69, 42.732888];
const FAR_WALKOVER: [number, number] = [-73.6832, 42.7368];

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    json: async () => payload,
  } as Response;
}

function approxEqual(a: [number, number], b: [number, number], tolerance = 0.0007) {
  return Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance;
}

function pairMatches(
  start: [number, number],
  end: [number, number],
  first: [number, number],
  second: [number, number],
) {
  return (approxEqual(start, first) && approxEqual(end, second)) || (approxEqual(start, second) && approxEqual(end, first));
}

function createWalkingRoute(
  start: [number, number],
  end: [number, number],
  streetName: string,
  distance: number,
  durationSeconds: number,
) {
  return {
    distance,
    duration: durationSeconds,
    geometry: {
      type: 'LineString' as const,
      coordinates: [start, end],
    },
    legs: [
      {
        steps: [
          {
            name: streetName,
            distance,
            duration: durationSeconds,
            maneuver: {
              location: start,
            },
          },
        ],
      },
    ],
  };
}

function buildWalkingPayload(start: [number, number], end: [number, number], directStreet = 'Hoosick Street') {
  if (pairMatches(start, end, ECAV, RIVERFRONT)) {
    return createWalkingRoute(start, end, directStreet, 3400, 2940);
  }

  if (pairMatches(start, end, ECAV, STUDENT_UNION)) {
    return createWalkingRoute(start, end, 'Peoples Avenue', 900, 720);
  }

  if (pairMatches(start, end, STUDENT_UNION, WALKOVER)) {
    return createWalkingRoute(start, end, '15th Street', 210, 180);
  }

  if (pairMatches(start, end, WALKOVER, RIVERFRONT)) {
    return createWalkingRoute(start, end, 'Federal Street', 850, 720);
  }

  if (pairMatches(start, end, ECAV, WALKOVER)) {
    return createWalkingRoute(start, end, 'Peoples Avenue', 1050, 840);
  }

  if (pairMatches(start, end, STUDENT_UNION, RIVERFRONT)) {
    return createWalkingRoute(start, end, 'Federal Street', 1100, 900);
  }

  return createWalkingRoute(start, end, 'Sage Avenue', 650, 540);
}

function buildShuttleRoutes(includePseudo = true) {
  const routes: Record<string, unknown> = {
    NORTH: {
      COLOR: '#991b1b',
      STOPS: ['STUDENT_UNION', 'ECAV', 'STUDENT_UNION_RETURN'],
      ROUTES: [
        [
          [STUDENT_UNION[1], STUDENT_UNION[0]],
          [ECAV[1], ECAV[0]],
          [STUDENT_UNION[1], STUDENT_UNION[0]],
        ],
      ],
      STUDENT_UNION: {
        NAME: 'Student Union',
        COORDINATES: [STUDENT_UNION[1], STUDENT_UNION[0]],
        OFFSET: 0,
      },
      ECAV: {
        NAME: 'ECAV',
        COORDINATES: [ECAV[1], ECAV[0]],
        OFFSET: 10,
      },
      STUDENT_UNION_RETURN: {
        NAME: 'Student Union (Return)',
        COORDINATES: [STUDENT_UNION[1], STUDENT_UNION[0]],
        OFFSET: 20,
      },
    },
    WEST: {
      COLOR: '#7f1d1d',
      STOPS: ['STUDENT_UNION', 'FEDERAL_6TH', 'STUDENT_UNION_RETURN'],
      ROUTES: [
        [
          [STUDENT_UNION[1], STUDENT_UNION[0]],
          [42.73358721710756, -73.68574634740555],
          [STUDENT_UNION[1], STUDENT_UNION[0]],
        ],
      ],
      STUDENT_UNION: {
        NAME: 'Student Union',
        COORDINATES: [STUDENT_UNION[1], STUDENT_UNION[0]],
        OFFSET: 0,
      },
      FEDERAL_6TH: {
        NAME: 'Federal & 6th',
        COORDINATES: [42.73358721710756, -73.68574634740555],
        OFFSET: 9,
      },
      STUDENT_UNION_RETURN: {
        NAME: 'Student Union (Return)',
        COORDINATES: [STUDENT_UNION[1], STUDENT_UNION[0]],
        OFFSET: 18,
      },
    },
  };

  if (includePseudo) {
    routes.ENTRY1 = {
      COLOR: '#444444',
      STOPS: ['POLK_ST_AND_4TH', 'STUDENT_UNION'],
      ROUTES: [
        [
          [42.709820173964914, -73.69627870761929],
          [STUDENT_UNION[1], STUDENT_UNION[0]],
        ],
      ],
      POLK_ST_AND_4TH: {
        NAME: 'Polk St & 4th Ave',
        COORDINATES: [42.709820173964914, -73.69627870761929],
        OFFSET: 0,
      },
      STUDENT_UNION: {
        NAME: 'Student Union',
        COORDINATES: [STUDENT_UNION[1], STUDENT_UNION[0]],
        OFFSET: 12,
      },
    };
  }

  return routes;
}

function buildNorthOnlyShuttleRoutes() {
  const { NORTH } = buildShuttleRoutes(false);
  return { NORTH };
}

function buildCdtaSnapshot(walkoverCoordinates: [number, number] = WALKOVER) {
  return {
    routes: {
      route87: {
        routeId: '87',
        shortName: '87',
        longName: 'RPI Connector',
        description: 'Mock route 87',
        color: '#2563eb',
        textColor: '#ffffff',
        directions: {
          outbound: {
            directionId: 0,
            headsign: 'Riverfront',
            serviceId: 'weekday',
            shapeId: '87-out',
            averageHeadwayMinutes: 10,
            stops: [
              {
                stopId: 'walkover-out',
                gtfsStopId: 'walkover-out',
                name: '15th St & RPI Walk Over Bridge',
                lat: walkoverCoordinates[1],
                lng: walkoverCoordinates[0],
                sequence: 1,
                minutesFromStart: 0,
                url: '',
              },
              {
                stopId: 'riverfront-out',
                gtfsStopId: 'riverfront-out',
                name: 'Riverfront Station',
                lat: RIVERFRONT[1],
                lng: RIVERFRONT[0],
                sequence: 2,
                minutesFromStart: 11,
                url: '',
              },
            ],
            shape: [walkoverCoordinates, RIVERFRONT],
          },
          inbound: {
            directionId: 1,
            headsign: 'RPI',
            serviceId: 'weekday',
            shapeId: '87-in',
            averageHeadwayMinutes: 10,
            stops: [
              {
                stopId: 'riverfront-in',
                gtfsStopId: 'riverfront-in',
                name: 'Riverfront Station',
                lat: RIVERFRONT[1],
                lng: RIVERFRONT[0],
                sequence: 1,
                minutesFromStart: 0,
                url: '',
              },
              {
                stopId: 'walkover-in',
                gtfsStopId: 'walkover-in',
                name: '15th St & RPI Walk Over Bridge',
                lat: walkoverCoordinates[1],
                lng: walkoverCoordinates[0],
                sequence: 2,
                minutesFromStart: 11,
                url: '',
              },
            ],
            shape: [RIVERFRONT, walkoverCoordinates],
          },
        },
      },
    },
  };
}

function buildFetchMock(options: {
  shuttleRoutes?: Record<string, unknown>;
  live?: boolean;
  directStreet?: string;
} = {}) {
  const shuttleRoutes = options.shuttleRoutes ?? buildShuttleRoutes();
  const live = options.live ?? true;
  const directStreet = options.directStreet ?? 'Hoosick Street';

  return vi.fn(async (input: string | URL | Request) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (rawUrl === 'https://api-shuttles.rpi.edu/api/routes') {
      return jsonResponse(shuttleRoutes);
    }

    if (rawUrl === 'https://api-shuttles.rpi.edu/api/locations') {
      return jsonResponse(live ? { north_1: { lat: 42.73, lng: -73.67 } } : {});
    }

    if (rawUrl === 'https://api-shuttles.rpi.edu/api/etas') {
      return jsonResponse(live ? { north_1: { eta: 5 } } : {});
    }

    if (rawUrl.includes('api.mapbox.com/directions/v5/mapbox/walking/')) {
      const url = new URL(rawUrl);
      const [, coordsPart] = url.pathname.split('/walking/');
      const [start, end] = coordsPart.split(';');
      const [startLng, startLat] = start.split(',').map(Number);
      const [endLng, endLat] = end.split(',').map(Number);

      return jsonResponse({
        routes: [buildWalkingPayload([startLng, startLat], [endLng, endLat], directStreet)],
      });
    }

    throw new Error(`Unexpected fetch URL: ${rawUrl}`);
  });
}

async function loadPlanner(options?: {
  cdtaSnapshot?: ReturnType<typeof buildCdtaSnapshot>;
  shuttleRoutes?: Record<string, unknown>;
  live?: boolean;
  directStreet?: string;
}) {
  vi.resetModules();
  vi.doMock('server-only', () => ({}));
  vi.doMock('@/data/cdta_troy_routes.json', () => ({
    default: options?.cdtaSnapshot ?? buildCdtaSnapshot(),
  }));
  vi.stubGlobal('fetch', buildFetchMock(options));
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token';
  return import('@/lib/redroute/planner');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('mixed RedRoute planning', () => {
  it('returns a shuttle-first mixed route through the Walkover hub', async () => {
    const { planRedRoute } = await loadPlanner({
      shuttleRoutes: buildNorthOnlyShuttleRoutes(),
    });

    const result = await planRedRoute({
      origin: ECAV,
      currentLocation: ECAV,
      destination: RIVERFRONT,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    const mixed = result.routes.find((route) => route.modePlan === 'mixed' && route.title.includes('Shuttle + CDTA'));

    expect(mixed).toBeTruthy();
    expect(mixed?.segments.filter((segment) => segment.type === 'transit').map((segment) => segment.provider)).toEqual([
      'rpi-shuttle',
      'cdta',
    ]);
    expect(mixed?.segments.some((segment) => segment.name.includes('Transfer via Walkover'))).toBe(true);
    expect(mixed?.segments.some((segment) => segment.startLabel.includes('Student Union'))).toBe(true);
    expect(mixed?.segments.some((segment) => segment.endLabel.includes('Walk Over Bridge'))).toBe(true);
  });

  it('returns a CDTA-first mixed route through the same hub on inbound trips', async () => {
    const { planRedRoute } = await loadPlanner({
      shuttleRoutes: buildNorthOnlyShuttleRoutes(),
    });

    const result = await planRedRoute({
      origin: RIVERFRONT,
      currentLocation: RIVERFRONT,
      destination: ECAV,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    const mixed = result.routes.find((route) => route.modePlan === 'mixed' && route.title.includes('CDTA + shuttle'));

    expect(mixed).toBeTruthy();
    expect(mixed?.segments.filter((segment) => segment.type === 'transit').map((segment) => segment.provider)).toEqual([
      'cdta',
      'rpi-shuttle',
    ]);
    expect(mixed?.segments.some((segment) => segment.name.includes('Transfer via Walkover'))).toBe(true);
  });

  it('does not use shuttle ENTRY/EXIT pseudo-routes for mixed planning', async () => {
    const { planRedRoute } = await loadPlanner({
      shuttleRoutes: {
        ENTRY1: buildShuttleRoutes(true).ENTRY1,
      },
    });

    const result = await planRedRoute({
      origin: ECAV,
      currentLocation: ECAV,
      destination: RIVERFRONT,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    expect(result.routes.every((route) => route.modePlan !== 'mixed')).toBe(true);
  });

  it('rejects mixed routes when the transfer hub walk is too long', async () => {
    const { planRedRoute } = await loadPlanner({
      cdtaSnapshot: buildCdtaSnapshot(FAR_WALKOVER),
    });

    const result = await planRedRoute({
      origin: ECAV,
      currentLocation: ECAV,
      destination: RIVERFRONT,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    expect(result.routes.every((route) => route.modePlan !== 'mixed')).toBe(true);
  });

  it('downgrades mixed confidence when both transit legs are schedule/static based', async () => {
    const { planRedRoute } = await loadPlanner({
      live: false,
      shuttleRoutes: buildNorthOnlyShuttleRoutes(),
    });

    const result = await planRedRoute({
      origin: ECAV,
      currentLocation: ECAV,
      destination: RIVERFRONT,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    const mixed = result.routes.find((route) => route.modePlan === 'mixed');

    expect(mixed?.confidence).toBe('low');
  });

  it('prunes mixed routes that are much slower without a safety gain', async () => {
    const { planRedRoute } = await loadPlanner({
      directStreet: 'Sage Avenue',
    });

    const result = await planRedRoute({
      origin: ECAV,
      currentLocation: ECAV,
      destination: RIVERFRONT,
      allowedModes: ['walk', 'shuttle', 'cdta'],
      timeContext: '2026-04-06T14:00:00.000Z',
    });

    expect(result.routes.every((route) => route.modePlan !== 'mixed')).toBe(true);
  });
});

describe('mixed route UI labeling', () => {
  it('renders mixed routes as Walk + shuttle + CDTA in the details view', () => {
    const markup = renderToStaticMarkup(
      React.createElement(RedRouteResults, {
        open: true,
        selectedRouteId: 'mixed-1',
        onSelectRoute: () => {},
        onOpenMap: () => {},
        result: {
          generatedAt: '2026-04-04T03:00:00.000Z',
          origin: ECAV,
          destination: RIVERFRONT,
          summary: 'A mixed route is safest here.',
          recommendedRouteId: 'mixed-1',
          confidence: 'medium',
          fallbackMode: [],
          transitContext: {
            shuttleStatus: 'live',
            cdtaStatus: 'static',
            relevantStops: [],
          },
          safetyContext: {
            coverageTier: 'tier1',
            notes: [],
            sources: ['NY crash history', 'NY traffic volume'],
            snapshotGeneratedAt: '2026-04-04T02:00:00.000Z',
          },
          escalation: {
            level: 'none',
            title: 'Normal safety guidance',
            description: 'Use the recommended route and stay aware of your surroundings.',
          },
          routes: [
            {
              id: 'mixed-1',
              modePlan: 'mixed',
              title: 'Shuttle + CDTA via Walkover',
              segments: [],
              durationMinutes: 28,
              walkingMinutes: 9,
              waitMinutes: 8,
              distanceMeters: 1800,
              safetyScore: 81,
              riskScore: 19,
              riskLevel: 'low',
              confidence: 'medium',
              coverageTier: 'tier1',
              reasons: ['Uses shuttle and CDTA to reduce exposed walking.'],
              hotspots: [],
              safetyFactors: [],
              liveTransit: true,
              fallbackMode: [],
            },
          ],
        },
      }),
    );

    expect(markup).toContain('Walk + shuttle + CDTA');
  });
});
