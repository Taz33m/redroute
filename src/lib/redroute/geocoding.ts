type Coordinate = [number, number];

export interface BoundedGeocodeResult {
  name: string;
  coordinates: Coordinate;
  placeName?: string;
}

interface RawMapboxFeature {
  text?: string;
  place_name?: string;
  center?: [number, number];
}

interface RawMapboxGeocodeResponse {
  features?: RawMapboxFeature[];
}

const DEFAULT_PROXIMITY: Coordinate = [-73.678, 42.7298];
const TROY_GEOCODE_BBOX = {
  minLng: -73.71,
  maxLng: -73.63,
  minLat: 42.716,
  maxLat: 42.748,
};

function withinBounds(coordinates: Coordinate) {
  const [lng, lat] = coordinates;
  return (
    lng >= TROY_GEOCODE_BBOX.minLng &&
    lng <= TROY_GEOCODE_BBOX.maxLng &&
    lat >= TROY_GEOCODE_BBOX.minLat &&
    lat <= TROY_GEOCODE_BBOX.maxLat
  );
}

function buildMapboxGeocodeUrl(query: string, proximity?: Coordinate | null) {
  const accessToken = process.env.MAPBOX_ACCESS_TOKEN ?? process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!accessToken) {
    return null;
  }

  const url = new URL(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`);
  url.searchParams.set('access_token', accessToken);
  url.searchParams.set(
    'bbox',
    [
      TROY_GEOCODE_BBOX.minLng,
      TROY_GEOCODE_BBOX.minLat,
      TROY_GEOCODE_BBOX.maxLng,
      TROY_GEOCODE_BBOX.maxLat,
    ].join(','),
  );
  url.searchParams.set('country', 'US');
  url.searchParams.set('limit', '5');
  url.searchParams.set('types', 'poi,address,place,neighborhood,locality');

  const [proxLng, proxLat] = proximity ?? DEFAULT_PROXIMITY;
  url.searchParams.set('proximity', `${proxLng},${proxLat}`);

  return url;
}

export async function geocodeWithinTroy(
  query: string,
  options?: {
    proximity?: Coordinate | null;
    fetchImpl?: typeof fetch;
  },
): Promise<BoundedGeocodeResult | null> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return null;
  }

  const url = buildMapboxGeocodeUrl(trimmedQuery, options?.proximity);
  if (!url) {
    return null;
  }

  const response = await (options?.fetchImpl ?? fetch)(url);
  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as RawMapboxGeocodeResponse;
  const feature = (data.features ?? []).find((candidate) => {
    const center = candidate.center;
    return Array.isArray(center) && center.length === 2 && withinBounds(center as Coordinate);
  });

  if (!feature?.center) {
    return null;
  }

  return {
    name: feature.text ?? feature.place_name ?? trimmedQuery,
    placeName: feature.place_name,
    coordinates: feature.center,
  };
}
