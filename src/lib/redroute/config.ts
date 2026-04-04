import corridorProfilesData from '@/data/redroute_corridors.json';

export const TIER1_BOUNDS = {
  minLng: -73.6915,
  maxLng: -73.657,
  minLat: 42.724,
  maxLat: 42.7396,
};

export const WALK_ACCESS_MAX_METERS = 850;
export const TRANSIT_ACCESS_MAX_TOTAL_METERS = 1550;

export const PUBLIC_SAFETY_CONTACTS = {
  escort: {
    label: 'Request Public Safety Escort',
    href: 'tel:5182766656',
    phone: '518-276-6656',
  },
  emergency: {
    label: 'Call Public Safety',
    href: 'tel:5182766611',
    phone: '518-276-6611',
  },
  emergency911: {
    label: 'Call 911',
    href: 'tel:911',
    phone: '911',
  },
};

export const CORRIDOR_PROFILES = corridorProfilesData as Array<{
  id: string;
  label: string;
  patterns: string[];
  stateRoutes?: string[];
  centroid: [number, number];
  severity: 'low' | 'moderate' | 'high';
  note: string;
  fallbackRisk: number;
  fallbackCrashScore: number;
  fallbackTrafficScore: number;
  fallbackCombinedScore: number;
}>;

export const SHUTTLE_DEFAULT_HEADWAYS = {
  NORTH: 12,
  WEST: 15,
} as const;

export const SHUTTLE_SERVICE_WINDOWS = {
  weekday: { startHour: 7, endHour: 24 },
  saturday: { startHour: 9, endHour: 24 },
  sunday: { startHour: 9, endHour: 20 },
} as const;

export const TRANSFER_HUBS = [
  {
    id: 'houston',
    label: 'Houston Field House',
    shuttleStopKeys: ['HOUSTON_FIELD_HOUSE'],
    cdtaStopPatterns: ['houston field house'],
  },
  {
    id: 'student-union',
    label: 'Student Union / Walkover',
    shuttleStopKeys: ['STUDENT_UNION', 'STUDENT_UNION_RETURN'],
    cdtaStopPatterns: ['walk over bridge', '15th st & peoples ave'],
  },
  {
    id: 'ecav-terminal',
    label: 'ECAV / RPI Terminal',
    shuttleStopKeys: ['ECAV'],
    cdtaStopPatterns: ['rpi terminal'],
  },
] as const;
