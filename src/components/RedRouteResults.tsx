import React from 'react';
import { AlertTriangle, BusFront, Clock3, Footprints, Map, Phone, Route, ShieldCheck, ShieldX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { RedRouteResponse, RouteOption } from '@/lib/redroute/types';

interface RedRouteResultsProps {
  open: boolean;
  result: RedRouteResponse;
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  onOpenMap: () => void;
}

function formatDistance(distanceMeters: number) {
  const miles = distanceMeters / 1609.34;
  return miles >= 1 ? `${miles.toFixed(1)} mi` : `${Math.round(distanceMeters)} m`;
}

function toneForRisk(route: RouteOption) {
  if (route.riskLevel === 'low') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }
  if (route.riskLevel === 'moderate') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }
  if (route.riskLevel === 'high') {
    return 'border-orange-300 bg-orange-50 text-orange-950';
  }
  return 'border-red-300 bg-red-50 text-red-950';
}

function labelForMode(route: RouteOption) {
  if (route.modePlan === 'walk') {
    return 'Walk only';
  }
  if (route.modePlan === 'shuttle') {
    return 'Walk + shuttle';
  }
  if (route.modePlan === 'cdta') {
    return 'Walk + CDTA';
  }
  if (route.modePlan === 'mixed') {
    return 'Walk + shuttle + CDTA';
  }
  return route.modePlan;
}

export default function RedRouteResults({
  open,
  result,
  selectedRouteId,
  onSelectRoute,
  onOpenMap,
}: RedRouteResultsProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 bg-stone-950/55 backdrop-blur-md">
      <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-4">
          <div className="overflow-hidden rounded-[32px] border border-white/60 bg-white shadow-2xl">
            <div className="relative overflow-hidden bg-gradient-to-br from-red-950 via-stone-900 to-black p-5 text-white sm:p-6">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.16),transparent_30%),radial-gradient(circle_at_bottom_left,rgba(220,38,38,0.2),transparent_28%)]" />

              <div className="relative flex items-start justify-between gap-3">
                <div className="rounded-full bg-white/88 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-red-800 backdrop-blur">
                  RedRoute details
                </div>
                <Button onClick={onOpenMap} className="rounded-full bg-white text-slate-900 hover:bg-red-50">
                  <Map className="mr-2 h-4 w-4" />
                  Open map
                </Button>
              </div>

              <div className="relative mt-14 sm:mt-20">
                <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-red-100">
                  Safer option overview
                </div>
                <h2 className="mt-2 text-2xl font-semibold sm:text-3xl">Your current red route</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-white/85">{result.summary}</p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs text-white/90">
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1">
                    Confidence: {result.confidence}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1">
                    Shuttle: {result.transitContext.shuttleStatus}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1">
                    CDTA: {result.transitContext.cdtaStatus}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1">
                    Coverage: {result.safetyContext.coverageTier.toUpperCase()}
                  </span>
                  {result.safetyContext.snapshotGeneratedAt && (
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1">
                      Snapshot:{' '}
                      {new Date(result.safetyContext.snapshotGeneratedAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {result.escalation.level !== 'none' && (
            <Card className="border-red-300 bg-red-950 text-white shadow-sm">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-red-100">
                  {result.escalation.level === 'emergency' ? <ShieldX className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  PubSafe escalation
                </div>
                <div>
                  <div className="text-base font-semibold">{result.escalation.title}</div>
                  <p className="mt-1 text-sm text-red-100">{result.escalation.description}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {result.escalation.primaryAction && (
                    <Button asChild className="bg-white text-red-950 hover:bg-red-100">
                      <a href={result.escalation.primaryAction.href}>
                        <Phone className="mr-2 h-4 w-4" />
                        {result.escalation.primaryAction.label}
                      </a>
                    </Button>
                  )}
                  {result.escalation.secondaryAction && (
                    <Button asChild variant="outline" className="border-red-200 bg-transparent text-white hover:bg-red-900 hover:text-white">
                      <a href={result.escalation.secondaryAction.href}>{result.escalation.secondaryAction.label}</a>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-slate-600">
              <div className="flex flex-wrap gap-2">
                {result.fallbackMode.length === 0 ? (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1">Live planning active</span>
                ) : (
                  result.fallbackMode.map((item, index) => (
                    <span key={`result-fallback-${index}-${item}`} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1">
                      {item}
                    </span>
                  ))
                )}
              </div>
              <div>Updated {new Date(result.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white/95 shadow-sm">
            <CardContent className="space-y-3 p-4 text-sm text-slate-600">
              <div className="font-semibold text-slate-900">Safety inputs</div>
              <div className="flex flex-wrap gap-2">
                {result.safetyContext.sources.map((source, index) => (
                  <span
                    key={`safety-source-${index}`}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700"
                  >
                    {source}
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {result.routes.map((route) => {
              const isRecommended = route.id === result.recommendedRouteId;
              const isSelected = route.id === selectedRouteId;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => onSelectRoute(route.id)}
                  className="block w-full text-left"
                >
                  <Card
                    className={`transition-all duration-150 ${toneForRisk(route)} ${
                      isSelected ? 'ring-2 ring-red-700 shadow-md' : 'hover:shadow-md'
                    }`}
                  >
                    <CardContent className="space-y-3 p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-semibold">{route.title}</span>
                            {isRecommended && (
                              <span className="rounded-full bg-red-900 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                                Recommended
                              </span>
                            )}
                            {isSelected && (
                              <span className="rounded-full border border-red-300 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-red-900">
                                On map
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-sm opacity-80">{labelForMode(route)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-2xl font-semibold">{Math.round(route.safetyScore)}</div>
                          <div className="text-xs uppercase tracking-[0.2em] opacity-80">safety</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
                        <div className="rounded-2xl bg-white/70 p-3">
                          <div className="flex items-center gap-2 font-medium">
                            <Clock3 className="h-4 w-4" />
                            {Math.round(route.durationMinutes)} min
                          </div>
                          <div className="mt-1 text-xs opacity-70">total travel</div>
                        </div>
                        <div className="rounded-2xl bg-white/70 p-3">
                          <div className="flex items-center gap-2 font-medium">
                            <Footprints className="h-4 w-4" />
                            {Math.round(route.walkingMinutes)} min
                          </div>
                          <div className="mt-1 text-xs opacity-70">walking</div>
                        </div>
                        <div className="rounded-2xl bg-white/70 p-3">
                          <div className="flex items-center gap-2 font-medium">
                            <BusFront className="h-4 w-4" />
                            {Math.round(route.waitMinutes)} min
                          </div>
                          <div className="mt-1 text-xs opacity-70">wait</div>
                        </div>
                        <div className="rounded-2xl bg-white/70 p-3">
                          <div className="flex items-center gap-2 font-medium">
                            <Route className="h-4 w-4" />
                            {formatDistance(route.distanceMeters)}
                          </div>
                          <div className="mt-1 text-xs opacity-70">distance</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs font-medium">
                        <span className="rounded-full border border-current/20 px-2 py-1">risk: {route.riskLevel}</span>
                        <span className="rounded-full border border-current/20 px-2 py-1">confidence: {route.confidence}</span>
                        {route.fallbackMode.map((item, index) => (
                          <span key={`${route.id}-fallback-${index}-${item}`} className="rounded-full border border-current/20 px-2 py-1">
                            {item}
                          </span>
                        ))}
                      </div>

                      <div className="space-y-1 text-sm">
                        {route.reasons.map((reason, index) => (
                          <div key={`${route.id}-reason-${index}`} className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{reason}</span>
                          </div>
                        ))}
                      </div>

                      {route.hotspots.length > 0 && (
                        <div className="rounded-2xl bg-white/60 p-3 text-sm">
                          <div className="mb-1 font-semibold">Top hotspots</div>
                          {route.hotspots.map((hotspot) => (
                            <div key={hotspot.id} className="space-y-1 py-1">
                              <div className="leading-6">
                                <span className="font-medium">{hotspot.label}:</span> {hotspot.reason}
                              </div>
                              {hotspot.sources?.length ? (
                                <div className="flex flex-wrap gap-2 text-[11px] uppercase tracking-[0.16em] opacity-70">
                                  {hotspot.sources.map((source, index) => (
                                    <span key={`${route.id}-hotspot-source-${hotspot.id}-${index}`}>{source.replace('-', ' ')}</span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>

          <Card className="border-slate-200 bg-slate-50">
            <CardContent className="space-y-2 p-4 text-sm text-slate-600">
              <div className="font-semibold text-slate-900">Safety notes</div>
              {result.safetyContext.notes.map((note, index) => (
                <div key={`note-${index}`}>{note}</div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
