import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

import { planRedRoute } from '@/lib/redroute/planner';
import type { RedRouteRequest, RedRouteResponse } from '@/lib/redroute/types';

const ai = process.env.GOOGLE_AI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GOOGLE_AI_API_KEY })
  : null;

async function enhanceSummary(response: RedRouteResponse) {
  if (!ai) {
    return response.summary;
  }

  try {
    const recommended = response.routes.find((route) => route.id === response.recommendedRouteId) ?? response.routes[0];
    const prompt = [
      'You are writing a short RedRoute safety recommendation for an RPI student.',
      'Keep it to 2 short sentences.',
      'Do not claim the route is guaranteed safe.',
      `Recommended route: ${recommended.title}`,
      `Mode plan: ${recommended.modePlan}`,
      `Safety score: ${recommended.safetyScore}`,
      `Risk level: ${recommended.riskLevel}`,
      `Duration: ${recommended.durationMinutes} minutes`,
      `Walking minutes: ${recommended.walkingMinutes}`,
      `Wait minutes: ${recommended.waitMinutes}`,
      `Reasons: ${recommended.reasons.join(' | ')}`,
      `Safety sources: ${response.safetyContext.sources.join(' | ')}`,
      `Snapshot generated at: ${response.safetyContext.snapshotGeneratedAt ?? 'unknown'}`,
      `Escalation: ${response.escalation.level} - ${response.escalation.description}`,
    ].join('\n');

    const result = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
      config: {
        temperature: 0.2,
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });

    return result.text?.trim() || response.summary;
  } catch {
    return response.summary;
  }
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as RedRouteRequest;

    if (!payload.origin || !payload.destination) {
      return NextResponse.json({ error: 'Origin and destination are required.' }, { status: 400 });
    }

    const response = await planRedRoute(payload);
    const summary = await enhanceSummary(response);

    return NextResponse.json({
      ...response,
      summary,
    });
  } catch (error) {
    console.error('RedRoute API error:', error);
    return NextResponse.json(
      {
        error: 'Unable to generate RedRoute recommendation.',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}
