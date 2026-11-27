import React from 'react';
import type { ActiveDriverLocation, GpsLog } from '../shared/types.ts';

interface HubNode {
  city: string;
  lat: number;
  lng: number;
}

const HUB_NODES: HubNode[] = [
  { city: 'Addis Ababa', lat: 9.0054, lng: 38.7636 },
  { city: 'Modjo', lat: 8.5867, lng: 39.1211 },
  { city: 'Adama', lat: 8.54, lng: 39.27 },
  { city: 'Hawassa', lat: 7.0504, lng: 38.4955 },
  { city: 'Hosanna', lat: 7.55, lng: 37.85 },
  { city: 'Wolaita Sodo', lat: 6.85, lng: 37.75 },
  { city: 'Bonga', lat: 7.2667, lng: 36.2333 },
  { city: 'Jimma', lat: 7.6734, lng: 36.8344 },
  { city: 'Gambela', lat: 8.25, lng: 34.5833 },
  { city: 'Assosa', lat: 10.0667, lng: 34.5333 },
  { city: 'Dire Dawa', lat: 9.6009, lng: 41.8501 },
  { city: 'Harar', lat: 9.3139, lng: 42.1182 },
  { city: 'Jijiga', lat: 9.35, lng: 42.8 },
  { city: 'Semera', lat: 11.7956, lng: 41.0086 },
  { city: 'Kombolcha', lat: 11.0815, lng: 39.7434 },
  { city: 'Bahir Dar', lat: 11.5742, lng: 37.3614 },
  { city: 'Gondar', lat: 12.6, lng: 37.4667 },
  { city: 'Mekelle', lat: 13.4967, lng: 39.4753 },
];

const CORRIDOR_EDGES: Array<[string, string]> = [
  ['Addis Ababa', 'Modjo'],
  ['Modjo', 'Adama'],
  ['Adama', 'Dire Dawa'],
  ['Dire Dawa', 'Harar'],
  ['Harar', 'Jijiga'],
  ['Modjo', 'Hawassa'],
  ['Addis Ababa', 'Hosanna'],
  ['Hosanna', 'Wolaita Sodo'],
  ['Addis Ababa', 'Jimma'],
  ['Jimma', 'Bonga'],
  ['Jimma', 'Gambela'],
  ['Addis Ababa', 'Assosa'],
  ['Addis Ababa', 'Bahir Dar'],
  ['Bahir Dar', 'Gondar'],
  ['Addis Ababa', 'Kombolcha'],
  ['Kombolcha', 'Semera'],
  ['Kombolcha', 'Mekelle'],
];

function projectCoord(lat: number, lng: number): { x: number; y: number } {
  // Ethiopia full national bounding projection (lng 33.8..44.4, lat 4.8..14.6)
  const minLng = 33.8;
  const maxLng = 44.4;
  const minLat = 4.8;
  const maxLat = 14.6;
  const x = ((lng - minLng) / (maxLng - minLng)) * 640 + 40;
  const y = 390 - ((lat - minLat) / (maxLat - minLat)) * 350;
  return { x, y };
}

interface EthiopiaCorridorMapProps {
  originCity?: string;
  destinationCity?: string;
  originLat?: number;
  originLng?: number;
  destinationLat?: number;
  destinationLng?: number;
  gpsTrail: GpsLog[];
  trackingCode?: string;
  fleetDrivers?: ActiveDriverLocation[];
  selectedDriverId?: string | null;
  onSelectDriver?: (driver: ActiveDriverLocation) => void;
}

export const EthiopiaCorridorMap: React.FC<EthiopiaCorridorMapProps> = ({
  originCity,
  destinationCity,
  originLat,
  originLng,
  destinationLat,
  destinationLng,
  gpsTrail,
  trackingCode,
  fleetDrivers,
  selectedDriverId,
  onSelectDriver,
}) => {
  const nodeMap = new Map(HUB_NODES.map((n) => [n.city, n]));
  const latestPing = gpsTrail.length > 0 ? gpsTrail[gpsTrail.length - 1] : null;

  const hasCustomRoute =
    typeof originLat === 'number' &&
    typeof originLng === 'number' &&
    typeof destinationLat === 'number' &&
    typeof destinationLng === 'number';

  const routeOrigin = hasCustomRoute ? projectCoord(originLat!, originLng!) : null;
  const routeDest = hasCustomRoute ? projectCoord(destinationLat!, destinationLng!) : null;
  const trailPoints = gpsTrail.map((p) => projectCoord(p.lat, p.lng));

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-400">
            {trackingCode
              ? `Tracking ${trackingCode}`
              : fleetDrivers
              ? `Live Fleet Telemetry (${fleetDrivers.length} active vehicles)`
              : 'National Freight Telemetry'}
          </p>
          <p className="text-sm font-semibold text-white mt-0.5">
            {originCity && destinationCity
              ? `${originCity} → ${destinationCity}`
              : 'All 14 Ethiopian Regions Highway Grid'}
          </p>
        </div>
        {latestPing && (
          <div className="flex items-center gap-4 text-xs text-slate-300 font-mono-tabular">
            <span>{latestPing.location_label || 'Active Corridor'}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>{Math.round(latestPing.speed_kmh)} km/h</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              {latestPing.lat.toFixed(4)}, {latestPing.lng.toFixed(4)}
            </span>
          </div>
        )}
      </div>

      <div className="relative bg-[#0B1220]">
        <svg viewBox="0 0 720 420" className="w-full h-auto block" role="img" aria-label="Ethiopia 14-region freight corridor telemetry map">
          <defs>
            <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="720" height="420" fill="url(#grid)" />

          {/* Ethiopia national perimeter */}
          <path
            d="M 102 145 L 185 65 L 330 35 L 430 85 L 555 150 L 680 225 L 642 325 L 515 362 L 345 394 L 195 375 L 90 305 L 58 220 Z"
            fill="rgba(15, 118, 110, 0.08)"
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="1.5"
          />

          {/* Baseline highway corridors */}
          {CORRIDOR_EDGES.map(([a, b]) => {
            const nodeA = nodeMap.get(a);
            const nodeB = nodeMap.get(b);
            if (!nodeA || !nodeB) return null;
            const pA = projectCoord(nodeA.lat, nodeA.lng);
            const pB = projectCoord(nodeB.lat, nodeB.lng);
            return (
              <line
                key={`${a}-${b}`}
                x1={pA.x}
                y1={pA.y}
                x2={pB.x}
                y2={pB.y}
                stroke="rgba(148,163,184,0.28)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Active route corridor line */}
          {routeOrigin && routeDest && (
            <line
              x1={routeOrigin.x}
              y1={routeOrigin.y}
              x2={routeDest.x}
              y2={routeDest.y}
              stroke="#D97706"
              strokeWidth="2.5"
              strokeOpacity="0.55"
              strokeDasharray="6 4"
            />
          )}

          {/* Recorded GPS breadcrumb path */}
          {trailPoints.length > 1 && (
            <polyline
              fill="none"
              stroke="#14B8A6"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={trailPoints.map((p) => `${p.x},${p.y}`).join(' ')}
            />
          )}

          {/* Individual GPS trail nodes */}
          {trailPoints.map((pt, idx) => (
            <circle
              key={`trail-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={idx === trailPoints.length - 1 ? 6 : 3}
              fill={idx === trailPoints.length - 1 ? '#F59E0B' : '#14B8A6'}
              stroke="#0F172A"
              strokeWidth="1.5"
            />
          ))}

          {/* All 14 Regional Capital & Hub Markers */}
          {HUB_NODES.map((hub) => {
            const p = projectCoord(hub.lat, hub.lng);
            const isEndpoint = hub.city === originCity || hub.city === destinationCity;
            return (
              <g key={hub.city}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isEndpoint ? 5.5 : 3.2}
                  fill={isEndpoint ? '#F59E0B' : '#94A3B8'}
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
                <text
                  x={p.x + 7}
                  y={p.y + 3}
                  fontSize="10"
                  fontWeight={isEndpoint ? '600' : '400'}
                  fill={isEndpoint ? '#F8FAFC' : '#94A3B8'}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {hub.city}
                </text>
              </g>
            );
          })}

          {/* Active Fleet Driver Pins (Admin Command Map) */}
          {fleetDrivers?.map((drv) => {
            const pt = projectCoord(drv.current_lat, drv.current_lng);
            const isSelected = selectedDriverId === drv.driver_id;
            const isOnTrip = drv.availability_status === 'on_trip' || Boolean(drv.active_tracking_code);
            return (
              <g
                key={`drv-${drv.driver_id}`}
                onClick={() => onSelectDriver?.(drv)}
                style={{ cursor: onSelectDriver ? 'pointer' : 'default' }}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 11 : 8}
                  fill={isOnTrip ? 'rgba(245, 158, 11, 0.25)' : 'rgba(20, 184, 166, 0.22)'}
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 6 : 4.5}
                  fill={isOnTrip ? '#F59E0B' : '#14B8A6'}
                  stroke="#F8FAFC"
                  strokeWidth="1.5"
                />
                <text
                  x={pt.x + 9}
                  y={pt.y - 6}
                  fontSize="10"
                  fontWeight="600"
                  fill="#FFFFFF"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {drv.plate_number || drv.driver_name.split(' ')[0]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {gpsTrail.length > 0 && (
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>{gpsTrail.length} GPS checkpoints recorded</span>
            <span className="font-mono-tabular">
              Last updated {new Date(gpsTrail[gpsTrail.length - 1].recorded_at).toLocaleTimeString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
