import React, { ChangeEvent, FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { Clock3, Loader2, LocateFixed, Search } from 'lucide-react';

import RedRouteResults from '@/components/RedRouteResults';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { RedRouteResponse } from '@/lib/redroute/types';

interface SearchBarProps {
  map: mapboxgl.Map | null;
}

interface AIResponse {
  content: string;
  buildingName: string;
  coordinates: [number, number] | null;
  confidence?: 'exact' | 'approximate' | null;
}

const ROUTE_SOURCE_ID = 'redroute-route-source';
const POINT_SOURCE_ID = 'redroute-point-source';
const ROUTE_LAYER_IDS = [
  'redroute-alt-lines',
  'redroute-alt-transit',
  'redroute-selected-walk',
  'redroute-selected-transit',
  'redroute-hotspots',
  'redroute-stops',
  'redroute-stop-labels',
];

function formatLeaveLabel(value: string) {
  if (!value) {
    return 'Leave custom';
  }

  const [hoursString, minutesString] = value.split(':');
  const hours = Number.parseInt(hoursString ?? '', 10);
  const minutes = Number.parseInt(minutesString ?? '', 10);

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 'Leave custom';
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return `Leave ${date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function toLeaveTimeContext(value: string) {
  const [hoursString, minutesString] = value.split(':');
  const hours = Number.parseInt(hoursString ?? '', 10);
  const minutes = Number.parseInt(minutesString ?? '', 10);

  const now = new Date();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return now.toISOString();
  }

  const selected = new Date(now);
  selected.setHours(hours, minutes, 0, 0);

  // If the selected time already passed today, use the next occurrence.
  if (selected.getTime() <= now.getTime()) {
    selected.setDate(selected.getDate() + 1);
  }

  return selected.toISOString();
}

function rankLabel(index: number) {
  if (index === 0) {
    return '1st';
  }
  if (index === 1) {
    return '2nd';
  }
  if (index === 2) {
    return '3rd';
  }
  return `${index + 1}th`;
}

function rankColor(index: number) {
  if (index === 0) {
    return '#991b1b';
  }
  if (index === 1) {
    return '#dc2626';
  }
  if (index === 2) {
    return '#f87171';
  }
  return '#fca5a5';
}

const SearchBar: React.FC<SearchBarProps> = ({ map }) => {
  const [query, setQuery] = useState('');
  const [originQuery, setOriginQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [originLoading, setOriginLoading] = useState(false);
  const [geolocationSupported, setGeolocationSupported] = useState(false);
  const [leaveTimeMode, setLeaveTimeMode] = useState<'now' | 'custom'>('now');
  const [customLeaveAt, setCustomLeaveAt] = useState('');
  const [isLeaveTimeOpen, setIsLeaveTimeOpen] = useState(false);
  const [aiResponse, setAiResponse] = useState<AIResponse | null>(null);
  const [manualOriginResponse, setManualOriginResponse] = useState<AIResponse | null>(null);
  const [redRoute, setRedRoute] = useState<RedRouteResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const markerRef = useRef<mapboxgl.Marker | null>(null);
  const lastRouteRequestKeyRef = useRef('');

  const handleDestinationInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
  };

  const handleOriginInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setOriginQuery(event.target.value);
    setManualOriginResponse(null);
    resetPlannerState();
  };

  const clearMarker = useCallback(() => {
    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, []);

  const clearRouteVisualization = useCallback(() => {
    if (!map) {
      return;
    }

    try {
      ROUTE_LAYER_IDS.forEach((layerId) => {
        if (map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      });

      if (map.getSource(POINT_SOURCE_ID)) {
        map.removeSource(POINT_SOURCE_ID);
      }
      if (map.getSource(ROUTE_SOURCE_ID)) {
        map.removeSource(ROUTE_SOURCE_ID);
      }
    } catch (error) {
      console.error('Route visualization cleanup skipped:', error);
    }
  }, [map]);

  const resetPlannerState = useCallback(() => {
    setRedRoute(null);
    setSelectedRouteId('');
    setIsDetailsOpen(false);
    lastRouteRequestKeyRef.current = '';
  }, []);

  const buildRouteRequestKey = useCallback((
    originCoordinates: [number, number],
    destinationCoordinates: [number, number],
  ) =>
    `${originCoordinates.join(',')}|${destinationCoordinates.join(',')}|${leaveTimeMode}|${customLeaveAt || 'now'}`,
  [leaveTimeMode, customLeaveAt]);

  const resolveLocation = useCallback(
    async (locationQuery: string, locationHint?: [number, number] | null) => {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: locationQuery,
          userLocation: locationHint ?? undefined,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return (await response.json()) as AIResponse;
    },
    [],
  );

  const fetchRedRoute = useCallback(async (options?: {
    destinationCoordinates?: [number, number] | null;
    originCoordinates?: [number, number] | null;
  }) => {
    const destinationCoordinates = options?.destinationCoordinates ?? aiResponse?.coordinates ?? null;
    if (!destinationCoordinates) {
      return;
    }

    setRouteLoading(true);

    try {
      let originCoordinates =
        options?.originCoordinates ?? userLocation ?? manualOriginResponse?.coordinates ?? null;

      if (!originCoordinates && originQuery.trim()) {
        setOriginLoading(true);
        const originData = await resolveLocation(originQuery, null);
        setManualOriginResponse(originData);
        originCoordinates = originData.coordinates;
      }

      if (!originCoordinates) {
        throw new Error('Origin is required to build a route.');
      }

      lastRouteRequestKeyRef.current = buildRouteRequestKey(originCoordinates, destinationCoordinates);

      const response = await fetch('/api/redroute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          origin: originCoordinates,
          destination: destinationCoordinates,
          currentLocation: userLocation ?? originCoordinates,
          allowedModes: ['walk', 'shuttle', 'cdta'],
          timeContext:
            leaveTimeMode === 'custom' && customLeaveAt
              ? toLeaveTimeContext(customLeaveAt)
              : new Date().toISOString(),
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = (await response.json()) as RedRouteResponse;
      setRedRoute(data);
      setSelectedRouteId(data.recommendedRouteId);
      setIsDetailsOpen(false);
    } catch (error) {
      console.error('RedRoute fetch error:', error);
    } finally {
      setOriginLoading(false);
      setRouteLoading(false);
    }
  }, [
    aiResponse?.coordinates,
    userLocation,
    manualOriginResponse?.coordinates,
    originQuery,
    resolveLocation,
    buildRouteRequestKey,
    leaveTimeMode,
    customLeaveAt,
  ]);

  const searchWithAI = useCallback(async () => {
    if (!query.trim()) {
      return;
    }

    setSearchLoading(true);
    resetPlannerState();
    clearRouteVisualization();

    try {
      let originCoordinates = userLocation ?? manualOriginResponse?.coordinates ?? null;

      if (!originCoordinates && originQuery.trim()) {
        setOriginLoading(true);
        const originData = await resolveLocation(originQuery, null);
        setManualOriginResponse(originData);
        originCoordinates = originData.coordinates;
      }

      const data = await resolveLocation(query, originCoordinates);
      setAiResponse(data);

      if (data.coordinates && map) {
        const [lng, lat] = data.coordinates;
        clearMarker();
        markerRef.current = new mapboxgl.Marker({
          color: data.confidence === 'exact' ? '#991b1b' : '#f97316',
          scale: data.confidence === 'exact' ? 1.15 : 0.95,
        })
          .setLngLat([lng, lat])
          .addTo(map);

        map.flyTo({
          center: [lng, lat],
          zoom: data.confidence === 'exact' ? 16.8 : 15.8,
          essential: true,
        });
      }

      if (data.coordinates && originCoordinates) {
        await fetchRedRoute({
          destinationCoordinates: data.coordinates,
          originCoordinates,
        });
      }
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setOriginLoading(false);
      setSearchLoading(false);
    }
  }, [
    query,
    resetPlannerState,
    clearRouteVisualization,
    userLocation,
    manualOriginResponse?.coordinates,
    originQuery,
    resolveLocation,
    map,
    clearMarker,
    fetchRedRoute,
  ]);

  const handleSearchSubmit = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    void searchWithAI();
  };

  const handleDestinationKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void searchWithAI();
    }
  };

  const requestBrowserLocation = useCallback(() => {
    if (!geolocationSupported) {
      return;
    }

    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLocation: [number, number] = [
          position.coords.longitude,
          position.coords.latitude,
        ];
        setUserLocation(nextLocation);
        setManualOriginResponse(null);
        setIsLocating(false);

        if (map) {
          map.flyTo({
            center: nextLocation,
            zoom: Math.max(map.getZoom(), 15.5),
            essential: true,
          });
        }
      },
      (error) => {
        console.error('Browser geolocation error:', error);
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  }, [geolocationSupported, map]);

  const requestUserLocation = useCallback(() => {
    if (!map) {
      requestBrowserLocation();
      return;
    }

    const geolocateControl = map._controls.find(
      (control) => control instanceof mapboxgl.GeolocateControl,
    ) as mapboxgl.GeolocateControl | undefined;

    if (!geolocateControl) {
      requestBrowserLocation();
      return;
    }

    try {
      setIsLocating(true);
      geolocateControl.trigger();
    } catch (error) {
      console.error('Map geolocate trigger failed:', error);
      void requestBrowserLocation();
    }
  }, [map, requestBrowserLocation]);

  useEffect(() => {
    setGeolocationSupported(typeof navigator !== 'undefined' && 'geolocation' in navigator);
  }, []);

  useEffect(() => {
    if (!map) {
      return;
    }

    const geolocateControl = map._controls.find(
      (control) => control instanceof mapboxgl.GeolocateControl,
    ) as mapboxgl.GeolocateControl | undefined;

    if (!geolocateControl) {
      return;
    }

    const handleGeolocate = (event: GeolocationPosition) => {
      setUserLocation([event.coords.longitude, event.coords.latitude]);
      setIsLocating(false);
    };

    const handleGeolocateError = () => {
      setIsLocating(false);
      requestBrowserLocation();
    };

    geolocateControl.on('geolocate', handleGeolocate);
    geolocateControl.on('error', handleGeolocateError);

    return () => {
      geolocateControl.off('geolocate', handleGeolocate);
      geolocateControl.off('error', handleGeolocateError);
    };
  }, [map, requestBrowserLocation]);

  useEffect(() => {
    return () => {
      clearMarker();
      clearRouteVisualization();
    };
  }, [map, clearMarker, clearRouteVisualization]);

  useEffect(() => {
    if (!aiResponse?.coordinates || userLocation || !originQuery.trim() || manualOriginResponse || originLoading) {
      return;
    }

    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      setOriginLoading(true);

      try {
        const originData = await resolveLocation(originQuery, null);
        if (!cancelled) {
          setManualOriginResponse(originData);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Origin search error:', error);
        }
      } finally {
        if (!cancelled) {
          setOriginLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [aiResponse, userLocation, originQuery, manualOriginResponse, originLoading, resolveLocation]);

  useEffect(() => {
    const destinationCoordinates = aiResponse?.coordinates ?? null;
    const originCoordinates = userLocation ?? manualOriginResponse?.coordinates ?? null;

    if (!destinationCoordinates || !originCoordinates || searchLoading || routeLoading || originLoading) {
      return;
    }

    const requestKey = buildRouteRequestKey(originCoordinates, destinationCoordinates);
    if (lastRouteRequestKeyRef.current === requestKey) {
      return;
    }

    lastRouteRequestKeyRef.current = requestKey;

    void fetchRedRoute({
      destinationCoordinates,
      originCoordinates,
    });
  }, [
    aiResponse,
    userLocation,
    manualOriginResponse,
    searchLoading,
    routeLoading,
    originLoading,
    leaveTimeMode,
    customLeaveAt,
    buildRouteRequestKey,
    fetchRedRoute,
  ]);

  useEffect(() => {
    if (!map || !redRoute || !selectedRouteId) {
      return;
    }

    const selectedRoute = redRoute.routes.find((route) => route.id === selectedRouteId);
    if (!selectedRoute) {
      return;
    }

    clearRouteVisualization();

    const lineFeatures = redRoute.routes.flatMap((route, routeRank) =>
      route.segments.map((segment) => ({
        type: 'Feature' as const,
        properties: {
          routeId: route.id,
          mode: route.modePlan,
          segmentType: segment.type,
          routeRank,
        },
        geometry: segment.geometry,
      })),
    );

    const pointFeatures = [
      ...selectedRoute.hotspots.map((hotspot) => ({
        type: 'Feature' as const,
        properties: {
          kind: 'hotspot',
          label: hotspot.label,
          severity: hotspot.severity,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: hotspot.coordinates,
        },
      })),
      ...selectedRoute.segments
        .filter((segment) => segment.type === 'transit')
        .flatMap((segment) => [
          {
            type: 'Feature' as const,
            properties: {
              kind: 'stop',
              label: segment.startLabel,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: segment.geometry.coordinates[0],
            },
          },
          {
            type: 'Feature' as const,
            properties: {
              kind: 'stop',
              label: segment.endLabel,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: segment.geometry.coordinates[segment.geometry.coordinates.length - 1],
            },
          },
        ]),
    ];

    map.addSource(ROUTE_SOURCE_ID, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: lineFeatures,
      },
    });

    map.addSource(POINT_SOURCE_ID, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: pointFeatures,
      },
    });

    map.addLayer({
      id: 'redroute-alt-lines',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      filter: ['all', ['!=', ['get', 'routeId'], selectedRouteId], ['==', ['get', 'segmentType'], 'walk']],
      layout: {
        'line-join': 'round',
        'line-cap': 'round',
      },
      paint: {
        'line-color': ['match', ['get', 'routeRank'], 0, '#991b1b', 1, '#dc2626', 2, '#f87171', '#fca5a5'],
        'line-width': 4,
        'line-opacity': 0.72,
      },
    });

    map.addLayer({
      id: 'redroute-alt-transit',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      filter: ['all', ['!=', ['get', 'routeId'], selectedRouteId], ['==', ['get', 'segmentType'], 'transit']],
      layout: {
        'line-join': 'round',
        'line-cap': 'round',
      },
      paint: {
        'line-color': ['match', ['get', 'routeRank'], 0, '#991b1b', 1, '#dc2626', 2, '#f87171', '#fca5a5'],
        'line-width': 4,
        'line-opacity': 0.82,
        'line-dasharray': [2, 1],
      },
    });

    map.addLayer({
      id: 'redroute-selected-walk',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      filter: ['all', ['==', ['get', 'routeId'], selectedRouteId], ['==', ['get', 'segmentType'], 'walk']],
      layout: {
        'line-join': 'round',
        'line-cap': 'round',
      },
      paint: {
        'line-color': ['match', ['get', 'routeRank'], 0, '#991b1b', 1, '#dc2626', 2, '#f87171', '#fca5a5'],
        'line-width': 7,
        'line-opacity': 0.98,
      },
    });

    map.addLayer({
      id: 'redroute-selected-transit',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      filter: ['all', ['==', ['get', 'routeId'], selectedRouteId], ['==', ['get', 'segmentType'], 'transit']],
      layout: {
        'line-join': 'round',
        'line-cap': 'round',
      },
      paint: {
        'line-color': ['match', ['get', 'routeRank'], 0, '#991b1b', 1, '#dc2626', 2, '#f87171', '#fca5a5'],
        'line-width': 7,
        'line-opacity': 0.98,
        'line-dasharray': [2, 1],
      },
    });

    map.addLayer({
      id: 'redroute-hotspots',
      type: 'circle',
      source: POINT_SOURCE_ID,
      filter: ['==', ['get', 'kind'], 'hotspot'],
      paint: {
        'circle-color': '#dc2626',
        'circle-radius': 6,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });

    map.addLayer({
      id: 'redroute-stops',
      type: 'circle',
      source: POINT_SOURCE_ID,
      filter: ['==', ['get', 'kind'], 'stop'],
      paint: {
        'circle-color': '#ffffff',
        'circle-radius': 5,
        'circle-stroke-color': '#7f1d1d',
        'circle-stroke-width': 2,
      },
    });

    map.addLayer({
      id: 'redroute-stop-labels',
      type: 'symbol',
      source: POINT_SOURCE_ID,
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 11,
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
      },
      paint: {
        'text-color': '#4b5563',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1,
      },
    });

    const selectedCoordinates = selectedRoute.segments.flatMap((segment) => segment.geometry.coordinates);
    const padding =
      typeof window !== 'undefined' && window.innerWidth < 640
        ? { top: 48, right: 24, bottom: 280, left: 24 }
        : { top: 72, right: 72, bottom: 260, left: 72 };

    if (selectedCoordinates.length > 0) {
      const bounds = selectedCoordinates.reduce(
        (currentBounds, coordinate) => currentBounds.extend(coordinate),
        new mapboxgl.LngLatBounds(selectedCoordinates[0], selectedCoordinates[0]),
      );
      map.fitBounds(bounds, {
        padding,
        duration: 900,
      });
    }

  }, [map, redRoute, selectedRouteId, clearRouteVisualization]);

  const effectiveOrigin = userLocation ?? manualOriginResponse?.coordinates ?? null;
  const liveLocationStatus = isLocating ? 'Locating' : userLocation ? 'On' : 'Off';
  const liveLocationDot = isLocating
    ? 'bg-amber-500'
    : userLocation
      ? 'bg-emerald-500'
      : 'bg-slate-300';
  const leavingAtLabel = leaveTimeMode === 'now' ? 'Leave now' : formatLeaveLabel(customLeaveAt);

  return (
    <div className="relative w-full space-y-3">
      <div className="rounded-[32px] border border-white/70 bg-white/92 p-3 shadow-[0_30px_80px_rgba(15,23,42,0.28)] backdrop-blur-xl sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="relative flex min-w-[176px] flex-col gap-2 self-start">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsLeaveTimeOpen((current) => !current);
              }}
              className="rounded-full border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Clock3 className="mr-2 h-4 w-4" />
              {leavingAtLabel}
            </Button>

            {isLeaveTimeOpen && (
              <div className="absolute bottom-full left-0 z-30 mb-2 w-[280px] rounded-[24px] border border-stone-200 bg-white/96 p-3 shadow-[0_20px_50px_rgba(15,23,42,0.18)] backdrop-blur">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={leaveTimeMode === 'now' ? 'default' : 'outline'}
                    onClick={() => {
                      setLeaveTimeMode('now');
                      setIsLeaveTimeOpen(false);
                    }}
                    className={
                      leaveTimeMode === 'now'
                        ? 'rounded-full bg-stone-900 text-white hover:bg-stone-800'
                        : 'rounded-full border-stone-200 bg-white text-slate-700 hover:bg-slate-50'
                    }
                  >
                    Leave now
                  </Button>
                  <Button
                    type="button"
                    variant={leaveTimeMode === 'custom' ? 'default' : 'outline'}
                    onClick={() => {
                      setLeaveTimeMode('custom');
                    }}
                    className={
                      leaveTimeMode === 'custom'
                        ? 'rounded-full bg-red-950 text-white hover:bg-red-900'
                        : 'rounded-full border-stone-200 bg-white text-slate-700 hover:bg-slate-50'
                    }
                  >
                    Custom time
                  </Button>
                </div>

                {leaveTimeMode === 'custom' && (
                  <label className="mt-3 block text-sm font-medium text-slate-700">
                    Leave at
                    <input
                      type="time"
                      value={customLeaveAt}
                      onChange={(event) => {
                        setLeaveTimeMode('custom');
                        setCustomLeaveAt(event.target.value);
                      }}
                      className="mt-2 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-red-300 focus:ring-2 focus:ring-red-100"
                    />
                  </label>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={requestUserLocation}
              disabled={!geolocationSupported || isLocating}
              className="h-auto rounded-[26px] border-red-200 bg-white/90 px-4 py-3 text-red-900 hover:bg-red-50"
            >
              {isLocating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LocateFixed className="mr-2 h-4 w-4" />
              )}
              <span className="mr-3">Live location</span>
              <span className={`h-2.5 w-2.5 rounded-full ${liveLocationDot}`} />
              <span className="ml-2 text-xs font-semibold uppercase tracking-[0.18em]">
                {liveLocationStatus}
              </span>
            </Button>
          </div>

          <form
            className="min-w-0 flex-1"
            onSubmit={handleSearchSubmit}
          >
            <div className="overflow-hidden rounded-[26px] bg-stone-100/85 shadow-inner transition-all duration-300">
              <div
                className={`overflow-hidden transition-all duration-300 ease-out ${
                  userLocation ? 'max-h-0 opacity-0' : 'max-h-16 opacity-100'
                }`}
              >
                <div className="flex items-center gap-3 px-4 py-3">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-600">
                    From
                  </span>
                  <Input
                    value={originQuery}
                    onChange={handleOriginInputChange}
                    placeholder="Where are you starting from?"
                    className="h-auto border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none placeholder:text-slate-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                    disabled={originLoading}
                    aria-label="From location"
                  />
                  {originLoading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-500" />}
                </div>
                <div className="mx-4 h-px bg-white/90" />
              </div>

              <div className="flex min-w-0 items-center gap-3 px-4 py-3">
                <span className="rounded-full bg-red-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-red-700">
                  To
                </span>
                <Input
                  value={query}
                  onChange={handleDestinationInputChange}
                  onKeyDown={handleDestinationKeyDown}
                  placeholder="Search campus buildings, Troy hubs, or shuttle stops..."
                  className="h-auto border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none placeholder:text-slate-500 focus-visible:ring-0 focus-visible:ring-offset-0 sm:text-base"
                  disabled={searchLoading}
                  aria-label="Search campus buildings, Troy hubs, or shuttle stops"
                />
                <button
                  type="submit"
                  aria-label="Search destination"
                  disabled={searchLoading}
                  className="shrink-0 rounded-full p-1 text-red-700 transition hover:bg-red-50 disabled:pointer-events-none disabled:opacity-60"
                >
                  {searchLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-red-700" />
                  ) : (
                    <Search className="h-4 w-4 text-red-700" />
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {(routeLoading || originLoading) && (
            <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Building red route
            </span>
          )}

          {redRoute && !isDetailsOpen && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsDetailsOpen(true)}
              className="rounded-full bg-stone-900 text-white hover:bg-stone-800"
            >
              Go to details
            </Button>
          )}

          {aiResponse?.coordinates && !effectiveOrigin && !originQuery.trim() && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
              Turn on live location or type a From location to build the route
            </span>
          )}
        </div>

        {redRoute && redRoute.routes.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Map legend
            </span>
            {redRoute.routes.slice(0, 3).map((route, index) => {
              const isActive = route.id === selectedRouteId;
              return (
                <button
                  key={`legend-${route.id}`}
                  type="button"
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? 'border-red-300 bg-red-50 text-red-950 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: rankColor(index) }}
                  />
                  <span>{rankLabel(index)}</span>
                  <span className="hidden text-slate-500 sm:inline">{route.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {aiResponse?.content && (
          <div className="mt-3 border-t border-stone-200/80 px-1 pt-3 text-sm leading-6 text-white">
            {aiResponse.content}
          </div>
        )}
      </div>

      {redRoute && (
        <RedRouteResults
          open={isDetailsOpen}
          result={redRoute}
          selectedRouteId={selectedRouteId}
          onSelectRoute={setSelectedRouteId}
          onOpenMap={() => setIsDetailsOpen(false)}
        />
      )}
    </div>
  );
};

export default SearchBar;
