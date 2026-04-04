const DEFAULT_ROUTE_ALLOWLIST = ['87', '286', '289', '802'];

const DEFAULT_TRANSIT_BOUNDS = {
  minLng: -73.705,
  maxLng: -73.638,
  minLat: 42.721,
  maxLat: 42.7445,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeText(value = '') {
  return value
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeStopId(value = '') {
  const raw = String(value).trim();
  const normalized = raw.replace(/^0+/, '');
  return normalized || raw;
}

function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (character === ',' && !inQuotes) {
      values.push(current);
      current = '';
      continue;
    }

    current += character;
  }

  values.push(current);
  return values;
}

function parseCsvObjects(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);

  if (!lines.length) {
    return [];
  }

  const headers = parseCsvLine(lines[0]);

  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
  });
}

function parseTimeToMinutes(value = '') {
  const [hours, minutes, seconds] = value.split(':').map((part) => Number.parseInt(part ?? '0', 10) || 0);
  return hours * 60 + minutes + seconds / 60;
}

function averageDifference(values) {
  if (values.length < 2) {
    return null;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const deltas = [];
  for (let index = 1; index < sorted.length; index += 1) {
    deltas.push(sorted[index] - sorted[index - 1]);
  }

  if (!deltas.length) {
    return null;
  }

  return Math.round((deltas.reduce((sum, value) => sum + value, 0) / deltas.length) * 10) / 10;
}

function withinBounds(coordinates, bounds = DEFAULT_TRANSIT_BOUNDS) {
  const [lng, lat] = coordinates;
  return lng >= bounds.minLng && lng <= bounds.maxLng && lat >= bounds.minLat && lat <= bounds.maxLat;
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function haversineMeters(a, b) {
  const earthRadius = 6371000;
  const deltaLat = toRadians(b[1] - a[1]);
  const deltaLng = toRadians(b[0] - a[0]);
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const base = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * earthRadius * Math.atan2(Math.sqrt(base), Math.sqrt(1 - base));
}

function lineThroughCoordinates(coordinates) {
  return coordinates.length > 1 ? coordinates : [coordinates[0], coordinates[0]];
}

function findNearestIndex(shape, target) {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  shape.forEach((coordinate, index) => {
    const distance = haversineMeters(coordinate, target);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });

  return bestIndex;
}

function sliceShapeForStops(shape, firstStop, lastStop) {
  if (!Array.isArray(shape) || shape.length < 2) {
    return lineThroughCoordinates([firstStop, lastStop]);
  }

  const startIndex = findNearestIndex(shape, firstStop);
  const endIndex = findNearestIndex(shape, lastStop);

  if (startIndex === endIndex) {
    return lineThroughCoordinates([firstStop, lastStop]);
  }

  const sliced =
    startIndex < endIndex ? shape.slice(startIndex, endIndex + 1) : shape.slice(endIndex, startIndex + 1).reverse();

  return sliced.length > 1 ? sliced : lineThroughCoordinates([firstStop, lastStop]);
}

function boolFromYesNo(value = '') {
  return normalizeText(value) === 'yes';
}

function buildEnrichmentIndexes(rows) {
  const byStopId = new Map();
  const byName = new Map();

  rows.forEach((row) => {
    const stopId = normalizeStopId(row.stop_id ?? '');
    if (stopId) {
      byStopId.set(stopId, row);
    }

    const normalizedName = normalizeText(row.description ?? '');
    if (normalizedName) {
      const entries = byName.get(normalizedName) ?? [];
      entries.push(row);
      byName.set(normalizedName, entries);
    }
  });

  return { byStopId, byName };
}

function enrichStop(stop, indexes) {
  const normalizedStopId = normalizeStopId(stop.stop_code ?? stop.stop_id ?? '');
  const exactStopMatch = indexes.byStopId.get(normalizedStopId);

  if (exactStopMatch) {
    return {
      matchType: 'stop-id',
      row: exactStopMatch,
    };
  }

  const normalizedName = normalizeText(stop.stop_name ?? '');
  const nameMatches = indexes.byName.get(normalizedName) ?? [];

  if (nameMatches.length === 1) {
    return {
      matchType: 'name',
      row: nameMatches[0],
    };
  }

  return null;
}

function stopIsRelevant(stop, bounds = DEFAULT_TRANSIT_BOUNDS) {
  const coordinates = [Number.parseFloat(stop.stop_lon ?? '0'), Number.parseFloat(stop.stop_lat ?? '0')];
  return withinBounds(coordinates, bounds);
}

function preferredServiceRank(serviceId = '') {
  const normalized = normalizeText(serviceId);
  if (normalized.includes('weekday')) {
    return 3;
  }
  if (normalized.includes('saturday')) {
    return 2;
  }
  if (normalized.includes('sunday')) {
    return 1;
  }
  return 0;
}

function sortNumericStrings(values) {
  return [...values].sort((left, right) => Number(left) - Number(right));
}

function collectStopTimes(text, allowedTripIds) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);

  if (!lines.length) {
    return new Map();
  }

  const headers = parseCsvLine(lines[0]);
  const tripIndex = headers.indexOf('trip_id');
  const stopSequenceIndex = headers.indexOf('stop_sequence');
  const departureIndex = headers.indexOf('departure_time');
  const arrivalIndex = headers.indexOf('arrival_time');
  const stopIdIndex = headers.indexOf('stop_id');

  const byTrip = new Map();

  lines.slice(1).forEach((line) => {
    const values = parseCsvLine(line);
    const tripId = values[tripIndex] ?? '';

    if (!allowedTripIds.has(tripId)) {
      return;
    }

    const entry = {
      tripId,
      stopId: values[stopIdIndex] ?? '',
      stopSequence: Number.parseInt(values[stopSequenceIndex] ?? '0', 10) || 0,
      departureTime: values[departureIndex] ?? '',
      arrivalTime: values[arrivalIndex] ?? '',
    };

    const list = byTrip.get(tripId) ?? [];
    list.push(entry);
    byTrip.set(tripId, list);
  });

  byTrip.forEach((rows) => rows.sort((left, right) => left.stopSequence - right.stopSequence));
  return byTrip;
}

function collectShapes(text, allowedShapeIds) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);

  if (!lines.length) {
    return new Map();
  }

  const headers = parseCsvLine(lines[0]);
  const shapeIdIndex = headers.indexOf('shape_id');
  const latIndex = headers.indexOf('shape_pt_lat');
  const lngIndex = headers.indexOf('shape_pt_lon');
  const sequenceIndex = headers.indexOf('shape_pt_sequence');

  const byShapeId = new Map();

  lines.slice(1).forEach((line) => {
    const values = parseCsvLine(line);
    const shapeId = values[shapeIdIndex] ?? '';
    if (!allowedShapeIds.has(shapeId)) {
      return;
    }

    const list = byShapeId.get(shapeId) ?? [];
    list.push({
      coordinates: [Number.parseFloat(values[lngIndex] ?? '0'), Number.parseFloat(values[latIndex] ?? '0')],
      sequence: Number.parseInt(values[sequenceIndex] ?? '0', 10) || 0,
    });
    byShapeId.set(shapeId, list);
  });

  byShapeId.forEach((points, shapeId) => {
    byShapeId.set(
      shapeId,
      points
        .sort((left, right) => left.sequence - right.sequence)
        .map((point) => point.coordinates),
    );
  });

  return byShapeId;
}

export function buildCdtaRouteSnapshot({
  gtfsText,
  stopEnrichmentRows = [],
  generatedAt = new Date().toISOString(),
  source = 'CDTA official GTFS static feed',
  sourceUrl,
  routeAllowlist = DEFAULT_ROUTE_ALLOWLIST,
  bounds = DEFAULT_TRANSIT_BOUNDS,
}) {
  const allowedRoutes = new Set(routeAllowlist.map(String));
  const routes = parseCsvObjects(gtfsText.routes).filter((route) => allowedRoutes.has(String(route.route_short_name)));
  const routeById = new Map(routes.map((route) => [route.route_id, route]));

  const trips = parseCsvObjects(gtfsText.trips).filter((trip) => routeById.has(trip.route_id));
  const allowedTripIds = new Set(trips.map((trip) => trip.trip_id));
  const stops = parseCsvObjects(gtfsText.stops);
  const stopById = new Map(stops.map((stop) => [stop.stop_id, stop]));
  const stopTimesByTrip = collectStopTimes(gtfsText.stopTimes, allowedTripIds);

  const patternGroups = new Map();

  trips.forEach((trip) => {
    const stopTimes = stopTimesByTrip.get(trip.trip_id);
    if (!stopTimes?.length) {
      return;
    }

    const relevantStopCount = stopTimes.filter((stopTime) => {
      const stop = stopById.get(stopTime.stopId);
      return stop ? stopIsRelevant(stop, bounds) : false;
    }).length;

    if (relevantStopCount < 2) {
      return;
    }

    const stopSequenceKey = stopTimes.map((stopTime) => stopTime.stopId).join('>');
    const patternKey = [
      trip.route_id,
      trip.direction_id,
      trip.service_id,
      trip.shape_id,
      trip.trip_headsign,
      stopSequenceKey,
    ].join('|');

    const entry = patternGroups.get(patternKey) ?? {
      routeId: trip.route_id,
      directionId: Number.parseInt(trip.direction_id ?? '0', 10) || 0,
      serviceId: trip.service_id,
      shapeId: trip.shape_id,
      headsign: trip.trip_headsign,
      tripIds: [],
      startTimes: [],
      stopTimes,
      relevantStopCount,
    };

    entry.tripIds.push(trip.trip_id);
    entry.startTimes.push(parseTimeToMinutes(stopTimes[0].departureTime || stopTimes[0].arrivalTime));
    entry.relevantStopCount = Math.max(entry.relevantStopCount, relevantStopCount);
    patternGroups.set(patternKey, entry);
  });

  const representativePatterns = new Map();

  patternGroups.forEach((pattern) => {
    const route = routeById.get(pattern.routeId);
    if (!route) {
      return;
    }

    const directionKey = `${route.route_short_name}:${pattern.directionId}`;
    const existing = representativePatterns.get(directionKey);

    const rankTuple = [
      preferredServiceRank(pattern.serviceId),
      pattern.tripIds.length,
      pattern.relevantStopCount,
    ];
    const existingTuple = existing
      ? [preferredServiceRank(existing.serviceId), existing.tripIds.length, existing.relevantStopCount]
      : null;

    if (
      !existingTuple ||
      rankTuple[0] > existingTuple[0] ||
      (rankTuple[0] === existingTuple[0] && rankTuple[1] > existingTuple[1]) ||
      (rankTuple[0] === existingTuple[0] && rankTuple[1] === existingTuple[1] && rankTuple[2] > existingTuple[2])
    ) {
      representativePatterns.set(directionKey, pattern);
    }
  });

  const neededShapeIds = new Set(
    [...representativePatterns.values()].map((pattern) => pattern.shapeId).filter(Boolean),
  );
  const shapeById = collectShapes(gtfsText.shapes, neededShapeIds);
  const enrichmentIndexes = buildEnrichmentIndexes(stopEnrichmentRows);

  let matchedStops = 0;
  let matchedByStopId = 0;
  let matchedByName = 0;
  let totalStops = 0;

  const snapshotRoutes = {};

  sortNumericStrings(routeAllowlist).forEach((routeShortName) => {
    const route = routes.find((entry) => String(entry.route_short_name) === String(routeShortName));
    if (!route) {
      return;
    }

    const directions = {};

    [0, 1].forEach((directionId) => {
      const pattern = representativePatterns.get(`${routeShortName}:${directionId}`);
      if (!pattern) {
        return;
      }

      const filteredStopTimes = pattern.stopTimes.filter((stopTime) => {
        const stop = stopById.get(stopTime.stopId);
        return stop ? stopIsRelevant(stop, bounds) : false;
      });

      if (filteredStopTimes.length < 2) {
        return;
      }

      const firstStartMinutes = parseTimeToMinutes(filteredStopTimes[0].departureTime || filteredStopTimes[0].arrivalTime);
      const stopsForDirection = filteredStopTimes.map((stopTime, index) => {
        const stop = stopById.get(stopTime.stopId);
        const enrichment = stop ? enrichStop(stop, enrichmentIndexes) : null;

        totalStops += 1;
        if (enrichment) {
          matchedStops += 1;
          if (enrichment.matchType === 'stop-id') {
            matchedByStopId += 1;
          } else if (enrichment.matchType === 'name') {
            matchedByName += 1;
          }
        }

        const latitude = Number.parseFloat(stop?.stop_lat ?? enrichment?.row?.latitude ?? '0');
        const longitude = Number.parseFloat(stop?.stop_lon ?? enrichment?.row?.longitude ?? '0');

        return {
          stopId: normalizeStopId(stop?.stop_code ?? stop?.stop_id ?? stopTime.stopId),
          gtfsStopId: stop?.stop_id ?? stopTime.stopId,
          name: stop?.stop_name ?? enrichment?.row?.description ?? 'Unknown stop',
          lat: latitude,
          lng: longitude,
          sequence: index + 1,
          minutesFromStart: clamp(
            Math.round((parseTimeToMinutes(stopTime.arrivalTime || stopTime.departureTime) - firstStartMinutes) * 10) / 10,
            0,
            24 * 60,
          ),
          url: stop?.stop_url ?? '',
          municipality: enrichment?.row?.municipality ?? null,
          stopDescription: enrichment?.row?.description ?? null,
          amenities: {
            bikerack: boolFromYesNo(enrichment?.row?.bikerack),
            bench: boolFromYesNo(enrichment?.row?.bench),
            shelter: boolFromYesNo(enrichment?.row?.shelter) || String(stop?.stp_has_shelter ?? '') === '1',
            infoBooth: boolFromYesNo(enrichment?.row?.info_booth),
            signpost: boolFromYesNo(enrichment?.row?.signpost),
          },
          enrichmentMatch: enrichment?.matchType ?? 'none',
        };
      });

      const shape = shapeById.get(pattern.shapeId);
      const firstStopCoordinates = [stopsForDirection[0].lng, stopsForDirection[0].lat];
      const lastStopCoordinates = [
        stopsForDirection[stopsForDirection.length - 1].lng,
        stopsForDirection[stopsForDirection.length - 1].lat,
      ];

      directions[String(directionId)] = {
        directionId,
        headsign: pattern.headsign,
        serviceId: pattern.serviceId,
        shapeId: pattern.shapeId,
        averageHeadwayMinutes: averageDifference(pattern.startTimes),
        stops: stopsForDirection,
        shape: shape ? sliceShapeForStops(shape, firstStopCoordinates, lastStopCoordinates) : lineThroughCoordinates(stopsForDirection.map((stop) => [stop.lng, stop.lat])),
      };
    });

    if (Object.keys(directions).length) {
      snapshotRoutes[String(routeShortName)] = {
        routeId: route.route_id,
        shortName: route.route_short_name,
        longName: route.route_long_name,
        description: route.route_desc,
        color: `#${route.route_color}`,
        textColor: `#${route.route_text_color}`,
        directions,
      };
    }
  });

  const activeRouteIds = Object.keys(snapshotRoutes);

  return {
    generatedAt,
    source,
    sourceUrl: sourceUrl ?? null,
    routeIds: activeRouteIds,
    enrichmentCoverage: {
      totalStops,
      matchedStops,
      matchedByStopId,
      matchedByName,
      percentMatched: totalStops ? Math.round((matchedStops / totalStops) * 1000) / 10 : 0,
    },
    routes: snapshotRoutes,
  };
}
