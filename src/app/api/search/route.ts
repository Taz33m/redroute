import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';
// Import our data
import diningHalls from '@/data/dining_halls.geojson';
import studyHalls from '@/data/study_halls.geojson';
import parkingLots from '@/data/parking.geojson';
import lectureHalls from '@/data/lecture_halls.geojson';
import cdtaSnapshotData from '@/data/cdta_troy_routes.json';
import { geocodeWithinTroy } from '@/lib/redroute/geocoding';

const ai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_AI_API_KEY ?? '',
});

interface SearchRequest {
  query: string;
  userLocation?: [number, number] | null;
}

interface LocationFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: {
    name: string;
    [key: string]: unknown;
  };
}

interface AiSearchResponse {
  buildingName: string;
  description: string | Record<string, unknown>;
}

interface GeocodedLocation {
  name: string;
  coordinates: [number, number];
  placeName?: string;
}

interface SearchCatalogEntry {
  name: string;
  coordinates: [number, number];
  kind: 'campus' | 'known' | 'troy' | 'transit';
  aliases?: string[];
  description?: string;
}

// Combine all location data
const allLocations: LocationFeature[] = [
  ...diningHalls.features,
  ...studyHalls.features,
  ...parkingLots.features,
  ...lectureHalls.features
];

const knownLocationEntries: SearchCatalogEntry[] = [
  {
    name: 'Mueller Center',
    coordinates: [-73.6766, 42.7298],
    kind: 'known',
  },
  {
    name: '87 Gymnasium',
    coordinates: [-73.6784, 42.7307],
    aliases: ['87 Gym'],
    kind: 'known',
  },
  {
    name: 'East Campus Athletic Village',
    coordinates: [-73.6674, 42.7314],
    aliases: ['ECAV'],
    kind: 'known',
  },
  {
    name: 'Student Union',
    coordinates: [-73.676737, 42.730711],
    kind: 'known',
  },
  {
    name: 'Houston Field House',
    coordinates: [-73.669684, 42.731718],
    kind: 'known',
  },
  {
    name: 'RPI Walk Over Bridge',
    coordinates: [-73.6776, 42.7295],
    aliases: ['Walkover Bridge', 'RPI Walkover'],
    kind: 'known',
  },
  {
    name: 'Riverfront Station',
    coordinates: [-73.69, 42.732888],
    aliases: ['Riverfront'],
    kind: 'troy',
    description: 'Riverfront Station is a downtown Troy transit hub and a useful CDTA connection point for trips between RPI and the city.',
  },
  {
    name: 'Federal Street and 5th Avenue',
    coordinates: [-73.687488, 42.734327],
    aliases: ['Federal St & 5th Ave', 'Federal and 5th'],
    kind: 'troy',
    description: 'Federal Street and 5th Avenue is a key downtown Troy connection point used by RedRoute for off-campus routing.',
  },
  {
    name: 'Public Safety',
    coordinates: [-73.6782, 42.7291],
    aliases: ['RPI Public Safety', 'PubSafe'],
    kind: 'known',
    description: 'Public Safety is the RPI campus safety office and escort fallback location.',
  },
  {
    name: 'Samaritan Hospital',
    coordinates: [-73.67146, 42.73352],
    aliases: ['Burdett Ave & Samaritan Hospital', 'Samaritan'],
    kind: 'troy',
    description: 'Samaritan Hospital is a Troy destination on the Burdett Avenue corridor. RedRoute can route you there with walking, shuttle, and CDTA options.',
  },
  {
    name: "St. Mary's Hospital-Troy",
    coordinates: [-73.675461, 42.742981],
    aliases: ["St Mary's Hospital", 'St Marys Hospital', "St. Mary's Hospital"],
    kind: 'troy',
    description: "St. Mary's Hospital-Troy is an off-campus Troy destination supported by RedRoute routing.",
  },
];

function normalizeSearchTerm(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCdtaStopEntries() {
  const snapshot = cdtaSnapshotData as {
    enrichmentCoverage?: {
      matchedStops?: number;
      totalStops?: number;
    };
    routes?: Record<
      string,
      {
        directions?: Record<
          string,
          {
            stops?: Array<{
              stopId?: string;
              name?: string;
              lat?: number;
              lng?: number;
              stopDescription?: string | null;
              municipality?: string | null;
              amenities?: {
                shelter?: boolean;
                bench?: boolean;
                signpost?: boolean;
              };
            }>;
          }
        >;
      }
    >;
  };

  const deduped = new Map<string, SearchCatalogEntry>();

  for (const route of Object.values(snapshot.routes ?? {})) {
    for (const direction of Object.values(route.directions ?? {})) {
      for (const stop of direction.stops ?? []) {
        if (!stop.name || typeof stop.lng !== 'number' || typeof stop.lat !== 'number') {
          continue;
        }

        const key = stop.stopId ?? normalizeSearchTerm(stop.name);
        const stopContext = [
          stop.stopDescription,
          stop.municipality ? `${stop.municipality} transit stop` : null,
          stop.amenities?.shelter ? 'shelter' : null,
          stop.amenities?.bench ? 'bench' : null,
        ]
          .filter(Boolean)
          .join(' · ');
        if (!deduped.has(key)) {
          deduped.set(key, {
            name: stop.name,
            coordinates: [stop.lng, stop.lat],
            kind: 'transit',
            description: stopContext
              ? `${stop.name} is a Troy-area transit stop in RedRoute's generated CDTA snapshot. ${stopContext}.`
              : `${stop.name} is a Troy-area transit stop that RedRoute can use for campus shuttle and CDTA-connected routing.`,
          });
        }
      }
    }
  }

  return [...deduped.values()];
}

const campusLocationEntries: SearchCatalogEntry[] = allLocations.map((location) => ({
  name: location.properties.name,
  coordinates: location.geometry.coordinates as [number, number],
  kind: 'campus',
}));

const cdtaStopEntries = buildCdtaStopEntries();
const searchCatalog: SearchCatalogEntry[] = [
  ...campusLocationEntries,
  ...knownLocationEntries,
  ...cdtaStopEntries,
];

function findSearchCatalogMatch(query: string): SearchCatalogEntry | null {
  const normalizedQuery = normalizeSearchTerm(query);
  if (!normalizedQuery) {
    return null;
  }

  const exactMatch = searchCatalog.find((entry) => {
    const fields = [entry.name, ...(entry.aliases ?? [])];
    return fields.some((field) => normalizeSearchTerm(field) === normalizedQuery);
  });
  if (exactMatch) {
    return exactMatch;
  }

  let bestMatch: SearchCatalogEntry | null = null;
  let bestScore = 0;

  for (const entry of searchCatalog) {
    const fields = [entry.name, ...(entry.aliases ?? [])];

    for (const field of fields) {
      const normalizedField = normalizeSearchTerm(field);
      let score = 0;

      if (normalizedField.includes(normalizedQuery)) {
        score = 90 - Math.max(0, normalizedField.length - normalizedQuery.length);
      } else if (normalizedQuery.includes(normalizedField)) {
        score = 80 - Math.max(0, normalizedQuery.length - normalizedField.length);
      } else {
        const queryTokens = normalizedQuery.split(' ');
        const fieldTokens = normalizedField.split(' ');
        const sharedTokens = queryTokens.filter((token) => fieldTokens.includes(token));
        if (sharedTokens.length > 0) {
          score = sharedTokens.length * 18;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMatch = entry;
      }
    }
  }

  return bestScore >= 36 ? bestMatch : null;
}

function fallbackDescriptionForMatch(match: SearchCatalogEntry | null, query: string) {
  if (match?.description) {
    return match.description;
  }

  if (match?.kind === 'transit') {
    return `${match.name} is a Troy-area transit stop in RedRoute's search index for walking, shuttle, and CDTA-connected trips.`;
  }

  if (match?.kind === 'troy') {
    return `${match.name} is a Troy destination supported by RedRoute routing beyond the RPI campus core.`;
  }

  if (match?.kind === 'campus' || match?.kind === 'known') {
    return `${match.name} is an RPI location available in the RedRoute campus search index.`;
  }

  return `${query} is available in RedRoute's RPI and Troy routing search.`;
}

function fallbackDescriptionForGeocode(geocode: GeocodedLocation) {
  return `${geocode.name} is a Troy-area destination resolved through RedRoute's bounded local geocoder for off-campus routing.`;
}

function isScopeRefusal(description: string) {
  return /limited to rpi|not an rpi campus location|do not have specific information|outside (my|the) knowledge base|knowledge base is limited/i.test(
    description,
  );
}

// Add this helper function at the top of the file
function calculateDistance(
  point1: [number, number],
  point2: [number, number]
): number {
  // Haversine formula for calculating distance between coordinates
  const R = 6371e3; // Earth's radius in meters
  const φ1 = (point1[1] * Math.PI) / 180;
  const φ2 = (point2[1] * Math.PI) / 180;
  const Δφ = ((point2[1] - point1[1]) * Math.PI) / 180;
  const Δλ = ((point2[0] - point1[0]) * Math.PI) / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
}

// Add this helper function at the top of the file
function findBestLocationMatch(buildingName: string): [number, number] | null {
  const searchMatch = findSearchCatalogMatch(buildingName);
  if (searchMatch) {
    return searchMatch.coordinates;
  }

  // Fallback to approximate campus areas
  const approximateLocations: Record<string, [number, number]> = {
    "freshman hill": [-73.6766, 42.7298],
    "academic": [-73.6784, 42.7307],
    "north": [-73.6777, 42.7321],
    "east": [-73.6674, 42.7314],
    "west": [-73.6820, 42.7318],
    "south": [-73.6792, 42.7273],
    "commons": [-73.6740, 42.7273],
    "union": [-73.676737, 42.730711],
    "sage": [-73.6808, 42.7307],
    "library": [-73.6825, 42.7294],
    "houston": [-73.669684, 42.731718],
    "ecav": [-73.6674, 42.7314],
    "riverfront": [-73.69, 42.732888],
    "walkover": [-73.6776, 42.7295],
    "public safety": [-73.6782, 42.7291],
  };

  // Check if query contains any of our approximate areas
  for (const [area, coords] of Object.entries(approximateLocations)) {
    if (buildingName.toLowerCase().includes(area)) {
      return coords;
    }
  }

  return null;
}

function extractJsonObject(text: string) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');

  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Gemini response did not contain JSON.');
  }

  return text.slice(start, end + 1);
}

export async function POST(request: Request) {
  try {
    if (!process.env.GOOGLE_AI_API_KEY) {
      throw new Error('Missing GOOGLE_AI_API_KEY');
    }

    const { query: originalQuery, userLocation } = await request.json() as SearchRequest;
    const directMatch = findSearchCatalogMatch(originalQuery);
    
    // Create a mutable copy of the query
    let processedQuery = originalQuery;

    // If query contains "nearest" or "closest" and we have user location, pre-process the data
    if (
      userLocation &&
      (processedQuery.toLowerCase().includes('nearest') || 
       processedQuery.toLowerCase().includes('closest'))
    ) {
      // Combine all locations with their distances from user
      const locationsWithDistances = searchCatalog.map((entry) => ({
        ...entry,
        distance: calculateDistance(
          userLocation as [number, number],
          entry.coordinates,
        )
      }));

      // Sort by distance
      locationsWithDistances.sort((a, b) => a.distance - b.distance);

      // Ensure we're only using string values for the nearest locations
      const nearestLocations = locationsWithDistances
        .slice(0, 3)
        .map(loc => ({
          name: loc.name,
          distance: Math.round(loc.distance)
        }))
        .map(loc => `${loc.name} (${loc.distance} meters away)`);
      
      processedQuery += ` - Nearest locations are: ${nearestLocations.join(', ')}`;
    }

    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
      config: {
        temperature: 0.2,
        systemInstruction: `You are the RedRoute destination resolver for RPI campus and nearby Troy destinations. You can help with:
- RPI campus buildings and facilities
- RPI shuttle stops and campus mobility landmarks
- nearby Troy transit hubs and CDTA stops
- common student destinations in Troy such as hospitals, downtown hubs, and major corridors

Primary Data Source:
${JSON.stringify(allLocations, null, 2)}

Response Priority:
1. First, try to find an exact or close match from the provided JSON data.
2. If the user asks about a Troy destination, shuttle stop, hospital, or downtown hub, do not say it is out of scope just because it is not a campus building.
3. If a local match candidate is provided in the user message, treat it as the canonical destination unless the query clearly conflicts with it.
4. Be specific about what the destination is and why it is useful for navigation.
5. Include hours and facilities only when they are clearly known from the provided context.
6. For "nearest" or "closest" queries, prioritize locations near the user's coordinates.
7. If details are limited, provide a short navigation-focused description rather than refusing the request.

Always respond with a single valid JSON object only. The JSON must contain exactly:
- "buildingName": string
- "description": string

Do not include markdown, code fences, arrays, or nested objects in the description.`,
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                processedQuery + (userLocation ? ' (Using my current location)' : ''),
                directMatch
                  ? `Local RedRoute match candidate: ${directMatch.name} (${directMatch.kind}) at coordinates ${directMatch.coordinates[0]}, ${directMatch.coordinates[1]}. ${
                      directMatch.description ?? ''
                    }`
                  : '',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
        },
      ],
    });

    const text = response.text ?? '';

    if (!text) {
      return NextResponse.json({ 
        error: 'Invalid API response',
        details: 'The API response was empty or malformed'
      }, { status: 500 });
    }

    let aiResponse: AiSearchResponse;
    try {
      aiResponse = JSON.parse(extractJsonObject(text)) as AiSearchResponse;

      if (!aiResponse.buildingName || !aiResponse.description) {
        throw new Error('Missing required fields in AI response');
      }
    } catch (parseError) {
      console.error('Failed to parse Gemini response:', parseError);
      console.error('Raw content:', text);
      return NextResponse.json({ 
        error: 'Invalid response format',
        details: 'Failed to parse AI response or missing required fields'
      }, { status: 500 });
    }

    const matchedLocation = findSearchCatalogMatch(aiResponse.buildingName) ?? directMatch;
    let geocodedLocation: GeocodedLocation | null = null;
    let coordinates = matchedLocation?.coordinates ?? findBestLocationMatch(aiResponse.buildingName);

    if (!coordinates) {
      geocodedLocation =
        (await geocodeWithinTroy(aiResponse.buildingName, { proximity: userLocation ?? null })) ??
        (aiResponse.buildingName !== originalQuery
          ? await geocodeWithinTroy(originalQuery, { proximity: userLocation ?? null })
          : null);
      coordinates = geocodedLocation?.coordinates ?? null;
    }
    const description =
      typeof aiResponse.description === 'object'
        ? JSON.stringify(aiResponse.description)
        : aiResponse.description;
    const safeDescription = !description || isScopeRefusal(description)
      ? matchedLocation
        ? fallbackDescriptionForMatch(matchedLocation, originalQuery)
        : geocodedLocation
          ? fallbackDescriptionForGeocode(geocodedLocation)
          : fallbackDescriptionForMatch(matchedLocation, originalQuery)
      : description;
    const resolvedBuildingName = matchedLocation?.name ?? geocodedLocation?.name ?? aiResponse.buildingName;
    const normalizedQuery = normalizeSearchTerm(originalQuery);
    const isExactLocalMatch = matchedLocation
      ? [matchedLocation.name, ...(matchedLocation.aliases ?? [])].some(
          (value) => normalizeSearchTerm(value) === normalizedQuery,
        )
      : false;

    return NextResponse.json({
      content: safeDescription,
      buildingName: resolvedBuildingName,
      coordinates: coordinates,
      confidence: coordinates ? (
        isExactLocalMatch ? 'exact' :
        matchedLocation || geocodedLocation ? 'approximate' :
        'approximate'
      ) : null,
      geocoder: geocodedLocation ? 'mapbox-bounded-troy' : null,
    });

  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ 
      error: 'Error processing request',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
