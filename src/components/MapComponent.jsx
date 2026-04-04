"use client";

import React, { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import Image from 'next/image';
import 'mapbox-gl/dist/mapbox-gl.css';

import SearchBar from '@/components/SearchBar';
import diningHalls from '@/data/dining_halls.geojson';
import lectureHalls from '@/data/lecture_halls.geojson';
import parkingLots from '@/data/parking.geojson';
import studyHalls from '@/data/study_halls.geojson';

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

const defaultMapStyle = 'mapbox://styles/mapbox/navigation-day-v1';

const campusCenter = [
  parseFloat(process.env.NEXT_PUBLIC_CAMPUS_CENTER_LNG),
  parseFloat(process.env.NEXT_PUBLIC_CAMPUS_CENTER_LAT),
];

const campusLayers = [
  { id: 'lecture-points', source: 'lecture-source', data: lectureHalls, color: '#991b1b' },
  { id: 'study-points', source: 'study-source', data: studyHalls, color: '#0f766e' },
  { id: 'dining-points', source: 'dining-source', data: diningHalls, color: '#c2410c' },
  { id: 'parking-points', source: 'parking-source', data: parkingLots, color: '#475569' },
];

function getStaticMapUrl() {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token || campusCenter.some((value) => Number.isNaN(value))) {
    return null;
  }

  const styleId = defaultMapStyle.replace('mapbox://styles/', '');
  const [lng, lat] = campusCenter;
  return `https://api.mapbox.com/styles/v1/${styleId}/static/${lng},${lat},14.9,0/1280x1280?access_token=${token}`;
}

function formatNestedObject(value) {
  if (!value || typeof value !== 'object') {
    return '';
  }

  return Object.entries(value)
    .map(([key, nestedValue]) => {
      const label = key
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('-');

      if (nestedValue && typeof nestedValue === 'object') {
        return `
          <div class="mb-2">
            <div class="font-medium">${label}</div>
            <div class="pl-3 text-gray-600">${formatNestedObject(nestedValue)}</div>
          </div>`;
      }

      return `<div><span class="font-medium">${label}:</span> ${nestedValue}</div>`;
    })
    .join('');
}

function createPopupContent(feature) {
  const properties = feature.properties;
  if (!properties) {
    return null;
  }

  let content = `
    <div class="max-w-sm p-4">
      <h3 class="mb-2 text-lg font-bold text-red-900">${properties.name || 'Unnamed location'}</h3>`;

  if (properties.location) {
    content += `<p class="mb-2 text-sm text-gray-600">${properties.location}</p>`;
  }

  if (Array.isArray(properties.departments) && properties.departments.length) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Departments</div>
        <ul class="list-disc pl-4">
          ${properties.departments.map((department) => `<li>${department}</li>`).join('')}
        </ul>
      </div>`;
  }

  if (Array.isArray(properties.features) && properties.features.length) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Features</div>
        <ul class="list-disc pl-4">
          ${properties.features.map((item) => `<li>${item}</li>`).join('')}
        </ul>
      </div>`;
  }

  if (Array.isArray(properties.special_facilities) && properties.special_facilities.length) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Special Facilities</div>
        <ul class="list-disc pl-4">
          ${properties.special_facilities.map((facility) => `<li>${facility}</li>`).join('')}
        </ul>
      </div>`;
  }

  if (Array.isArray(properties.payment_methods) && properties.payment_methods.length) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Payment Methods</div>
        <div class="text-gray-700">${properties.payment_methods.join(', ')}</div>
      </div>`;
  }

  if (properties.hours) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Hours</div>
        <div class="text-gray-700">${typeof properties.hours === 'object' ? formatNestedObject(properties.hours) : properties.hours}</div>
      </div>`;
  }

  if (properties.notes) {
    content += `
      <div class="mb-3 text-sm">
        <div class="mb-1 font-semibold">Notes</div>
        <div class="text-gray-700">${properties.notes}</div>
      </div>`;
  }

  const links = [properties.additional_info_link, properties.menu_link, properties.website].filter(Boolean);

  if (links.length) {
    content += `
      <div class="text-sm">
        ${links
          .map(
            (link) =>
              `<a href="${link}" target="_blank" rel="noreferrer" class="mr-3 text-blue-600 underline hover:text-blue-800">More information</a>`,
          )
          .join('')}
      </div>`;
  }

  content += '</div>';
  return content;
}

function addCampusLayers(map) {
  campusLayers.forEach((layer) => {
    if (!map.getSource(layer.source)) {
      map.addSource(layer.source, {
        type: 'geojson',
        data: layer.data,
      });
    }

    if (!map.getLayer(layer.id)) {
      map.addLayer({
        id: layer.id,
        type: 'circle',
        source: layer.source,
        paint: {
          'circle-color': layer.color,
          'circle-radius': 6,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-opacity': 0.9,
        },
      });
    }
  });
}

export default function MapComponent() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const popup = useRef(null);
  const [mapInstance, setMapInstance] = useState(null);
  const [isLiveMapReady, setIsLiveMapReady] = useState(false);
  const [mapError, setMapError] = useState(null);
  const staticMapUrl = getStaticMapUrl();
  const showFallbackMap = !isLiveMapReady && Boolean(staticMapUrl);

  useEffect(() => {
    if (map.current) {
      return undefined;
    }

    let readinessTimeout = null;

    try {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: defaultMapStyle,
        center: campusCenter,
        zoom: 15,
        fadeDuration: 250,
        crossSourceCollisions: true,
        attributionControl: false,
      });
    } catch (error) {
      console.error('Map initialization failed:', error);
      setMapError('Live map unavailable in this browser. Showing a static campus map instead.');
      return undefined;
    }

    readinessTimeout = window.setTimeout(() => {
      setMapError('Live map is taking longer than expected. Keeping the static campus map visible.');
    }, 2500);

    popup.current = new mapboxgl.Popup({
      closeButton: true,
      closeOnClick: true,
      className: 'custom-popup',
      maxWidth: '320px',
      offset: [15, 0],
    });

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.current.addControl(new mapboxgl.AttributionControl({ compact: true }), 'top-left');
    map.current.addControl(
      new mapboxgl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: true,
        },
        trackUserLocation: true,
      }),
      'top-right',
    );

    map.current.on('load', () => {
      addCampusLayers(map.current);
      setMapInstance(map.current);
    });

    map.current.once('idle', () => {
      window.clearTimeout(readinessTimeout);
      setMapError(null);
      setIsLiveMapReady(true);
      window.setTimeout(() => {
        map.current?.resize();
      }, 250);
    });

    map.current.on('error', (event) => {
      console.error('Mapbox error:', event?.error ?? event);
      const errorMessage = event?.error?.message ?? '';
      if (errorMessage.includes('Failed to initialize WebGL')) {
        window.clearTimeout(readinessTimeout);
        setIsLiveMapReady(false);
        setMapError('Live map unavailable in this browser. Showing a static campus map instead.');
      }
    });

    const handleContextLost = () => {
      window.clearTimeout(readinessTimeout);
      setIsLiveMapReady(false);
      setMapError('Live map unavailable in this browser. Showing a static campus map instead.');
    };

    map.current.getCanvas().addEventListener('webglcontextlost', handleContextLost);

    map.current.on('click', (event) => {
      const features = map.current.queryRenderedFeatures(event.point, {
        layers: campusLayers.map((layer) => layer.id),
      });

      if (!features.length) {
        popup.current.remove();
        return;
      }

      const feature = features[0];
      const coordinates = feature.geometry.coordinates.slice();
      const popupContent = createPopupContent(feature);

      if (!popupContent) {
        return;
      }

      while (Math.abs(event.lngLat.lng - coordinates[0]) > 180) {
        coordinates[0] += event.lngLat.lng > coordinates[0] ? 360 : -360;
      }

      popup.current.setLngLat(coordinates).setHTML(popupContent).addTo(map.current);
    });

    map.current.on('mouseenter', (event) => {
      const features = map.current.queryRenderedFeatures(event.point, {
        layers: campusLayers.map((layer) => layer.id),
      });
      map.current.getCanvas().style.cursor = features.length ? 'pointer' : '';
    });

    map.current.on('mouseleave', () => {
      map.current.getCanvas().style.cursor = '';
    });

    const handleResize = () => {
      map.current?.resize();
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.clearTimeout(readinessTimeout);
      map.current?.getCanvas()?.removeEventListener('webglcontextlost', handleContextLost);
      window.removeEventListener('resize', handleResize);
      popup.current?.remove();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-stone-950">
      <div
        ref={mapContainer}
        className={`absolute inset-0 z-0 transition-opacity duration-500 ${
          isLiveMapReady ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {showFallbackMap && (
        <Image
          src={staticMapUrl}
          alt="Campus map fallback"
          fill
          unoptimized
          sizes="100vw"
          className="absolute inset-0 z-10 object-cover"
        />
      )}
      {showFallbackMap && (
        <div className="absolute bottom-4 left-4 z-20 rounded-full border border-white/70 bg-white/88 px-3 py-1.5 text-[10px] font-medium text-slate-600 shadow-lg backdrop-blur">
          <a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noreferrer" className="hover:text-slate-900">
            © Mapbox
          </a>
          <span className="mx-1.5">·</span>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="hover:text-slate-900">
            © OpenStreetMap
          </a>
          <span className="mx-1.5">·</span>
          <a href="https://www.mapbox.com/map-feedback/" target="_blank" rel="noreferrer" className="hover:text-slate-900">
            Improve this map
          </a>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-stone-950/40 via-transparent to-stone-950/10" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-stone-950/30 to-transparent" />
      {!isLiveMapReady && (
        <div className="pointer-events-none absolute left-4 top-4 z-20 max-w-xs rounded-full border border-white/20 bg-stone-950/72 px-4 py-2 text-xs font-medium text-white/90 shadow-lg backdrop-blur sm:left-6 sm:top-6">
          {mapError ?? 'Loading live map...'}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-6 sm:px-6 sm:pb-8">
        <div className="w-full max-w-4xl">
          <SearchBar map={mapInstance} />
        </div>
      </div>
    </div>
  );
}
