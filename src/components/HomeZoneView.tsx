import React, { useMemo } from 'react';
import { Home, MapPin } from 'lucide-react';
import {
  HAEntityState,
  HomeDetectionMode,
  HomeZoneConfig,
  TariffConfig,
  VehicleProfile,
} from '../types/ha';
import {
  evaluateVehicleHomeStatus,
  formatCurrency,
} from '../utils/energyMath';
import { EntityPicker } from './EntityPicker';

interface HomeZoneViewProps {
  homeZone: HomeZoneConfig;
  vehicles: VehicleProfile[];
  entities: Record<string, HAEntityState>;
  tariffs: TariffConfig;
  helperPrefix: string;
  onUpdateHomeZone: (patch: Partial<HomeZoneConfig>) => void;
  onSimulateVehicleLocation: (vehicleId: string, atHome: boolean) => void;
  isLiveHA: boolean;
}

export const HomeZoneView: React.FC<HomeZoneViewProps> = ({
  homeZone,
  vehicles,
  entities,
  tariffs,
  helperPrefix,
  onUpdateHomeZone,
  onSimulateVehicleLocation,
  isLiveHA,
}) => {
  const handleSelectZoneEntity = (entityId: string) => {
    const zone = entities[entityId];
    const patch: Partial<HomeZoneConfig> = { zoneEntityId: entityId };
    if (zone?.attributes?.friendly_name) {
      patch.label = zone.attributes.friendly_name;
    }
    if (typeof zone?.attributes?.latitude === 'number') {
      patch.latitude = zone.attributes.latitude;
    }
    if (typeof zone?.attributes?.longitude === 'number') {
      patch.longitude = zone.attributes.longitude;
    }
    if (typeof zone?.attributes?.radius === 'number') {
      patch.radiusMeters = Math.round(zone.attributes.radius);
    }
    onUpdateHomeZone(patch);
  };

  // Evaluate each vehicle relative to current home zone
  const vehiclePositions = useMemo(() => {
    return vehicles.map((v) => {
      const check = evaluateVehicleHomeStatus(v, homeZone, entities);
      const tracker = entities[v.deviceTrackerEntity];
      const lat =
        typeof tracker?.attributes?.latitude === 'number'
          ? tracker.attributes.latitude
          : homeZone.latitude;
      const lon =
        typeof tracker?.attributes?.longitude === 'number'
          ? tracker.attributes.longitude
          : homeZone.longitude;
      // Convert delta to approximate meters (north = -y, east = +x)
      const dxMeters =
        (lon - homeZone.longitude) * 111320 * Math.cos((homeZone.latitude * Math.PI) / 180);
      const dyMeters = (homeZone.latitude - lat) * 110540;
      return {
        vehicle: v,
        check,
        trackerState: tracker?.state ?? 'unknown',
        lat,
        lon,
        dxMeters,
        dyMeters,
      };
    });
  }, [vehicles, homeZone, entities]);

  // SVG Geofence plot scale: radius * 2.4 or minimum 300m
  const maxViewMeters = Math.max(300, homeZone.radiusMeters * 2.4);
  const svgSize = 360;
  const center = svgSize / 2;
  const pxPerMeter = (svgSize * 0.42) / maxViewMeters;
  const zoneRadiusPx = Math.max(18, homeZone.radiusMeters * pxPerMeter);

  const handleRadarClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * svgSize;
    const clickY = ((e.clientY - rect.top) / rect.height) * svgSize;
    const dxMeters = (clickX - center) / pxPerMeter;
    const dyMeters = (clickY - center) / pxPerMeter;
    const newLon =
      homeZone.longitude +
      dxMeters / (111320 * Math.cos((homeZone.latitude * Math.PI) / 180));
    const newLat = homeZone.latitude - dyMeters / 110540;
    onUpdateHomeZone({
      latitude: Number(newLat.toFixed(6)),
      longitude: Number(newLon.toFixed(6)),
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Home geofence &amp; location rules
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
          Define where Home is using a Home Assistant zone entity, exact GPS coordinates, or both.
          Charging sessions outside this boundary are flagged as Away and priced using your away
          rule or excluded from totals.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Configuration form */}
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <EntityPicker
              label="Home Assistant zone entity"
              value={homeZone.zoneEntityId}
              entities={entities}
              domainFilter={['zone']}
              helperText="Selecting a zone syncs its coordinates and radius."
              onChange={handleSelectZoneEntity}
            />

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Display label
              </label>
              <input
                type="text"
                value={homeZone.label}
                onChange={(e) => onUpdateHomeZone({ label: e.target.value })}
                className="w-full px-3 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Latitude
              </label>
              <input
                type="number"
                step={0.00001}
                value={homeZone.latitude}
                onChange={(e) =>
                  onUpdateHomeZone({ latitude: parseFloat(e.target.value) || 0 })
                }
                className="w-full px-3 py-2.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Longitude
              </label>
              <input
                type="number"
                step={0.00001}
                value={homeZone.longitude}
                onChange={(e) =>
                  onUpdateHomeZone({ longitude: parseFloat(e.target.value) || 0 })
                }
                className="w-full px-3 py-2.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label className="font-medium text-slate-600 dark:text-slate-400">
                Geofence radius
              </label>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {homeZone.radiusMeters} m
              </span>
            </div>
            <input
              type="range"
              min={25}
              max={500}
              step={5}
              value={homeZone.radiusMeters}
              onChange={(e) =>
                onUpdateHomeZone({ radiusMeters: parseInt(e.target.value, 10) })
              }
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-1 tabular-nums">
              <span>25 m</span>
              <span>120 m</span>
              <span>250 m</span>
              <span>500 m</span>
            </div>
            <p className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Optional live helper override: input_number.{helperPrefix || 'ev_charge'}_home_radius_m
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              Detection method
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'hybrid', label: 'Hybrid (Both)', desc: 'Zone name or GPS radius' },
                  { id: 'zone_name', label: 'Zone name only', desc: 'Tracker state matches name' },
                  { id: 'radius', label: 'GPS radius only', desc: 'Haversine distance check' },
                ] as { id: HomeDetectionMode; label: string; desc: string }[]
              ).map((opt) => {
                const active = homeZone.detectionMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateHomeZone({ detectionMode: opt.id })}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Accepted Home zone names
            </label>
            <input
              type="text"
              value={homeZone.matchZoneNames}
              onChange={(e) => onUpdateHomeZone({ matchZoneNames: e.target.value })}
              placeholder="home, driveway, garage"
              className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-[#243041] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={homeZone.trackAwaySessions}
                onChange={(e) =>
                  onUpdateHomeZone({ trackAwaySessions: e.target.checked })
                }
                className="w-4 h-4 rounded accent-sky-600"
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Track away / public charging sessions separately
              </span>
            </label>

            {homeZone.trackAwaySessions && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Fallback away rate:
                </span>
                <input
                  type="number"
                  step={0.01}
                  min={0}
                  value={homeZone.awayPricePerKwh}
                  onChange={(e) =>
                    onUpdateHomeZone({ awayPricePerKwh: parseFloat(e.target.value) || 0 })
                  }
                  className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {tariffs.currencySymbol}/kWh
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Geofence Radar */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Geofence boundary preview
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Click anywhere on the grid to nudge the Home center pin
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              r = {homeZone.radiusMeters} m
            </span>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-2 flex items-center justify-center">
            <svg
              viewBox={`0 0 ${svgSize} ${svgSize}`}
              onClick={handleRadarClick}
              className="w-full max-w-[360px] h-auto cursor-crosshair select-none"
              role="img"
              aria-label="Interactive home geofence boundary plot showing vehicle positions"
            >
              {/* Concentric reference rings */}
              {[0.25, 0.5, 0.75, 1].map((frac) => (
                <circle
                  key={frac}
                  cx={center}
                  cy={center}
                  r={svgSize * 0.42 * frac}
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray="3 4"
                  className="text-slate-200 dark:text-slate-700/80"
                />
              ))}
              {/* Crosshairs */}
              <line
                x1={center}
                y1={16}
                x2={center}
                y2={svgSize - 16}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
              />
              <line
                x1={16}
                y1={center}
                x2={svgSize - 16}
                y2={center}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
              />

              {/* Cardinal labels */}
              <text x={center} y={13} textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">N</text>
              <text x={center} y={svgSize - 4} textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">S</text>
              <text x={svgSize - 8} y={center + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">E</text>
              <text x={8} y={center + 3} textAnchor="start" className="fill-slate-400 text-[10px] font-mono">W</text>

              {/* Active Home geofence circle */}
              <circle
                cx={center}
                cy={center}
                r={zoneRadiusPx}
                fill="rgba(2, 132, 199, 0.12)"
                stroke="#0284C7"
                strokeWidth="1.5"
              />

              {/* Home center pin */}
              <circle cx={center} cy={center} r={5} fill="#0284C7" />
              <text
                x={center}
                y={center - 10}
                textAnchor="middle"
                className="fill-sky-700 dark:fill-sky-300 text-[10px] font-semibold"
              >
                {homeZone.label}
              </text>

              {/* Vehicle pins */}
              {vehiclePositions.map(({ vehicle, check, dxMeters, dyMeters }) => {
                const rawX = center + dxMeters * pxPerMeter;
                const rawY = center + dyMeters * pxPerMeter;
                const distFromCenter = Math.hypot(rawX - center, rawY - center);
                const maxDrawR = svgSize * 0.42;
                const clampedX =
                  distFromCenter > maxDrawR
                    ? center + ((rawX - center) / distFromCenter) * maxDrawR
                    : rawX;
                const clampedY =
                  distFromCenter > maxDrawR
                    ? center + ((rawY - center) / distFromCenter) * maxDrawR
                    : rawY;

                return (
                  <g key={vehicle.id}>
                    <line
                      x1={center}
                      y1={center}
                      x2={clampedX}
                      y2={clampedY}
                      stroke={check.atHome ? '#16A34A' : '#D97706'}
                      strokeWidth="1"
                      strokeDasharray="2 2"
                      opacity="0.7"
                    />
                    <circle
                      cx={clampedX}
                      cy={clampedY}
                      r={6}
                      fill={check.atHome ? '#16A34A' : '#D97706'}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <text
                      x={clampedX}
                      y={clampedY + 17}
                      textAnchor="middle"
                      className="fill-slate-800 dark:fill-slate-200 text-[10px] font-medium"
                    >
                      {vehicle.name.split(' ')[0]} ({check.distanceMeters}m)
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Live Vehicle Presence Readout */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {vehiclePositions.map(({ vehicle, check, trackerState }) => (
              <div key={vehicle.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                    {check.atHome ? (
                      <Home className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="truncate">{vehicle.name}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {check.atHome ? `At ${homeZone.label}` : 'Away'} · {check.distanceMeters} m · state: "{trackerState}"
                  </div>
                </div>
                {!isLiveHA && (
                  <button
                    type="button"
                    onClick={() => onSimulateVehicleLocation(vehicle.id, !check.atHome)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
                  >
                    Move {check.atHome ? 'away' : 'home'}
                  </button>
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            Away charging sessions use {formatCurrency(homeZone.awayPricePerKwh, tariffs.currencySymbol, 2)}/kWh when enabled.
          </p>
        </div>
      </div>
    </div>
  );
};
