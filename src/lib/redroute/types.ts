export type RedRouteModePlan = 'walk' | 'shuttle' | 'cdta' | 'mixed' | 'bike' | 'drive';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type CoverageTier = 'tier1' | 'tier2';
export type RiskLevel = 'low' | 'moderate' | 'high' | 'extreme';

export interface RedRouteRequest {
  origin: [number, number];
  destination: [number, number];
  currentLocation?: [number, number] | null;
  allowedModes?: RedRouteModePlan[];
  timeContext?: string;
  localSafetyProfile?: 'standard' | 'cautious';
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface RouteSegment {
  id: string;
  type: 'walk' | 'transit';
  provider: 'mapbox' | 'rpi-shuttle' | 'cdta';
  mode: RedRouteModePlan;
  name: string;
  startLabel: string;
  endLabel: string;
  geometry: RouteGeometry;
  durationMinutes: number;
  distanceMeters: number;
  waitMinutes?: number;
  live?: boolean;
  confidence: ConfidenceLevel;
}

export interface SafetyFactor {
  kind:
    | 'walking-exposure'
    | 'corridor'
    | 'crash-history'
    | 'traffic-volume'
    | 'disruption-history'
    | 'pedestrian-infrastructure'
    | 'data-fallback'
    | 'wait'
    | 'transfer'
    | 'late-night'
    | 'confidence'
    | 'coverage';
  label: string;
  impact: number;
  details: string;
}

export interface RouteHotspot {
  id: string;
  label: string;
  reason: string;
  coordinates: [number, number];
  severity: 'low' | 'moderate' | 'high';
  sources?: Array<'crash-history' | 'traffic-volume' | 'disruption-history' | 'data-fallback'>;
}

export interface TransitStopView {
  id: string;
  name: string;
  coordinates: [number, number];
  provider: 'rpi-shuttle' | 'cdta';
  routeLabel?: string;
}

export interface RouteOption {
  id: string;
  modePlan: RedRouteModePlan;
  title: string;
  segments: RouteSegment[];
  durationMinutes: number;
  walkingMinutes: number;
  waitMinutes: number;
  distanceMeters: number;
  safetyScore: number;
  riskScore: number;
  riskLevel: RiskLevel;
  confidence: ConfidenceLevel;
  coverageTier: CoverageTier;
  reasons: string[];
  hotspots: RouteHotspot[];
  safetyFactors: SafetyFactor[];
  liveTransit: boolean;
  fallbackMode: string[];
}

export interface EscalationAction {
  label: string;
  href: string;
}

export interface EscalationRecommendation {
  level: 'none' | 'escort' | 'emergency';
  title: string;
  description: string;
  primaryAction?: EscalationAction;
  secondaryAction?: EscalationAction;
}

export interface SafetyContext {
  coverageTier: CoverageTier;
  notes: string[];
  sources: string[];
  snapshotGeneratedAt?: string;
}

export interface TransitContext {
  shuttleStatus: 'live' | 'schedule' | 'unavailable';
  cdtaStatus: 'static' | 'unavailable';
  relevantStops: TransitStopView[];
}

export interface RedRouteResponse {
  generatedAt: string;
  origin: [number, number];
  destination: [number, number];
  summary: string;
  recommendedRouteId: string;
  routes: RouteOption[];
  safetyContext: SafetyContext;
  transitContext: TransitContext;
  escalation: EscalationRecommendation;
  confidence: ConfidenceLevel;
  fallbackMode: string[];
}
