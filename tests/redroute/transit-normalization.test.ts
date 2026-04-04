import { describe, expect, it } from 'vitest';

import { buildCdtaRouteSnapshot } from '@/lib/redroute/transit-normalization.js';

const gtfsText = {
  routes: [
    'route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_url,route_color,route_text_color,route_sort_order',
    '87-251,1,87,"Hoosick St - RPI","Mock 87",3,https://example.com/87,123573,FFFFFF,1',
    '286-251,1,286,"Downtown Troy","Mock 286",3,https://example.com/286,005bbb,FFFFFF,2',
    '999-251,1,999,"Ignore me","Should be filtered",3,https://example.com/999,444444,FFFFFF,3',
  ].join('\n'),
  trips: [
    'route_id,service_id,trip_id,trip_headsign,direction_id,shape_id,wheelchair_accessible,bikes_allowed',
    '87-251,FEB26-TroyRMB-Weekday-01,trip-87-out,"Riverfront",0,shape-87-out,1,1',
    '87-251,FEB26-TroyRMB-Weekday-01,trip-87-out-2,"Riverfront",0,shape-87-out,1,1',
    '87-251,FEB26-TroyRMB-Weekday-01,trip-87-in,"RPI",1,shape-87-in,1,1',
    '286-251,FEB26-TroyRMB-Weekday-01,trip-286-out,"Downtown",0,shape-286-out,1,1',
    '999-251,FEB26-TroyRMB-Weekday-01,trip-ignore,"Elsewhere",0,shape-ignore,1,1',
  ].join('\n'),
  stops: [
    'stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon,zone_id,stop_url,location_type,stop_timezone,wheelchair_boarding,stp_has_shelter',
    '02886,02886,"15th St & RPI Walk Over Bridge",,42.72947,-73.67764,0,https://example.com/2886,0,America/New_York,1,1',
    '07118,07118,"Riverfront Station - New 3rd St & Front St",,42.732888,-73.69,0,https://example.com/7118,0,America/New_York,1,0',
    '10970,10970,"Burdett Ave & Samaritan Hospital",,42.73352,-73.67146,0,https://example.com/10970,0,America/New_York,1,0',
    '90000,90000,"Far Away Stop",,42.81,-73.82,0,https://example.com/far,0,America/New_York,1,0',
  ].join('\n'),
  stopTimes: [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type,timepoint',
    'trip-87-out,08:00:00,08:00:00,02886,1,0,0,1',
    'trip-87-out,08:11:00,08:11:00,07118,2,0,0,1',
    'trip-87-out-2,08:20:00,08:20:00,02886,1,0,0,1',
    'trip-87-out-2,08:31:00,08:31:00,07118,2,0,0,1',
    'trip-87-in,08:40:00,08:40:00,07118,1,0,0,1',
    'trip-87-in,08:51:00,08:51:00,02886,2,0,0,1',
    'trip-286-out,09:00:00,09:00:00,10970,1,0,0,1',
    'trip-286-out,09:06:00,09:06:00,02886,2,0,0,1',
    'trip-ignore,10:00:00,10:00:00,90000,1,0,0,1',
    'trip-ignore,10:05:00,10:05:00,07118,2,0,0,1',
  ].join('\n'),
  shapes: [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'shape-87-out,42.72947,-73.67764,1',
    'shape-87-out,42.732888,-73.69,2',
    'shape-87-in,42.732888,-73.69,1',
    'shape-87-in,42.72947,-73.67764,2',
    'shape-286-out,42.73352,-73.67146,1',
    'shape-286-out,42.72947,-73.67764,2',
    'shape-ignore,42.81,-73.82,1',
    'shape-ignore,42.732888,-73.69,2',
  ].join('\n'),
};

describe('CDTA transit normalization', () => {
  it('builds a bounded route snapshot and enforces the route allowlist', () => {
    const snapshot = buildCdtaRouteSnapshot({
      gtfsText,
      stopEnrichmentRows: [
        {
          stop_id: '2886',
          description: '15th St & RPI Walk Over Bridge',
          municipality: 'Troy',
          shelter: 'Yes',
          bench: 'No',
          bikerack: 'No',
          info_booth: 'No',
          signpost: 'Yes',
        },
      ],
      generatedAt: '2026-04-04T00:00:00.000Z',
      source: 'test feed',
      sourceUrl: 'https://example.com/feed.zip',
    });

    expect(snapshot.routeIds).toEqual(['87', '286']);
    expect(snapshot.routes['999']).toBeUndefined();
    expect(snapshot.routes['87'].directions['0'].averageHeadwayMinutes).toBe(20);

    const walkoverStop = snapshot.routes['87'].directions['0'].stops[0];
    expect(walkoverStop.stopId).toBe('2886');
    expect(walkoverStop.amenities.shelter).toBe(true);
    expect(walkoverStop.enrichmentMatch).toBe('stop-id');
    expect(snapshot.enrichmentCoverage.matchedStops).toBeGreaterThan(0);
  });
});
