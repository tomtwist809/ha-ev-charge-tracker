import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Car, Home, MapPin, Zap } from 'lucide-react';
import {
  ActiveSessionState,
  ChargingSession,
  HAEntityState,
  HomeZoneConfig,
  NavTab,
  TariffConfig,
  VehicleProfile,
} from '../types/ha';
import {
  estimateKwhFromSoc,
  evaluateVehicleHomeStatus,
  formatClockTime,
  formatCurrency,
  formatDuration,
  formatRelativeDate,
  getTierColor,
  isVehicleChargingByState,
  resolveTariffAtDate,
} from '../utils/energyMath';

interface OverviewViewProps {
  vehicles: VehicleProfile[];
  entities: Record<string, HAEntityState>;
  homeZone: HomeZoneConfig;
  tariffs: TariffConfig;
  sessions: ChargingSession[];
  activeSessions: Record<string, ActiveSessionState>;
  now: Date;
  isLiveHA: boolean;
  onSimulateVehicleState: (vehicleId: string, nextState: string) => void;
  onSimulateVehicleLocation: (vehicleId: string, atHome: boolean) => void;
  onSimulateSocStep: (vehicleId: string, deltaPct: number) => void;
  onNavigate: (tab: NavTab) => void;
  onSelectSession: (sessionId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  vehicles,
  entities,
  homeZone,
  tariffs,
  sessions,
  activeSessions,
  now,
  isLiveHA,
  onSimulateVehicleState,
  onSimulateVehicleLocation,
  onSimulateSocStep,
  onNavigate,
  onSelectSession,
}) => {
  const enabledVehicles = useMemo(() => vehicles.filter((v) => v.enabled), [vehicles]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // Default focal vehicle: actively charging vehicle first, otherwise first enabled
  const focalVehicle = useMemo(() => {
    const manual = enabledVehicles.find((v) => v.id === selectedVehicleId);
    if (manual) return manual;
    const chargingOne = enabledVehicles.find((v) =>
      isVehicleChargingByState(v, entities[v.chargingStateEntity]?.state)
    );
    return chargingOne || enabledVehicles[0] || null;
  }, [enabledVehicles, selectedVehicleId, entities]);

  const currentTariff = useMemo(
    () => resolveTariffAtDate(now, tariffs, entities, true, homeZone.awayPricePerKwh),
    [now, tariffs, entities, homeZone.awayPricePerKwh]
  );

  // Build 24-hour tariff profile for today's chart
  const hourlyTariffData = useMemo(() => {
    const base = new Date(now);
    base.setMinutes(0, 0, 0);
    return Array.from({ length: 24 }, (_, hour) => {
      const sample = new Date(base);
      sample.setHours(hour, 15, 0, 0);
      const t = resolveTariffAtDate(sample, tariffs, entities, true, homeZone.awayPricePerKwh);
      const color = getTierColor(t.tier).bar;
      return {
        hour: `${String(hour).padStart(2, '0')}:00`,
        shortHour: hour % 3 === 0 ? `${String(hour).padStart(2, '0')}` : '',
        price: Number(t.pricePerKwh.toFixed(3)),
        tariffName: t.name,
        tier: t.tier,
        color,
        isCurrent: hour === now.getHours(),
      };
    });
  }, [now, tariffs, entities, homeZone.awayPricePerKwh]);

  // Monthly aggregates
  const monthStats = useMemo(() => {
    const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthly = sessions.filter((s) => s.startTime.startsWith(thisMonthKey));
    const totalCost = monthly.reduce((sum, s) => sum + s.totalCost, 0);
    const totalKwh = monthly.reduce((sum, s) => sum + s.kwhAdded, 0);
    const homeSessions = monthly.filter((s) => s.atHome).length;
    const avgRate = totalKwh > 0 ? totalCost / totalKwh : 0;
    return { count: monthly.length, homeSessions, totalCost, totalKwh, avgRate };
  }, [sessions, now]);

  const focalMetrics = useMemo(() => {
    if (!focalVehicle) return null;
    const rawState = entities[focalVehicle.chargingStateEntity]?.state ?? 'unknown';
    const isCharging = isVehicleChargingByState(focalVehicle, rawState);
    const homeCheck = evaluateVehicleHomeStatus(focalVehicle, homeZone, entities);
    const socRaw = parseFloat(entities[focalVehicle.batterySocEntity]?.state ?? '0');
    const soc = Number.isNaN(socRaw) ? 0 : Math.round(socRaw);
    const rangeVal = entities[focalVehicle.rangeEntity]?.state ?? '--';
    const rangeUnit = entities[focalVehicle.rangeEntity]?.attributes?.unit_of_measurement ?? 'mi';
    const activeSess = activeSessions[focalVehicle.id];

    const elapsedMin = activeSess
      ? Math.max(1, Math.round((now.getTime() - new Date(activeSess.startTime).getTime()) / 60_000))
      : 0;
    const socAdded = activeSess ? Math.max(0, soc - activeSess.startSoc) : 0;
    const estKwh = activeSess
      ? estimateKwhFromSoc(
          activeSess.startSoc,
          soc,
          focalVehicle.batteryCapacityKwh,
          focalVehicle.chargingEfficiencyPct
        )
      : 0;
    const activeRate = resolveTariffAtDate(
      now,
      tariffs,
      entities,
      activeSess ? activeSess.atHome : homeCheck.atHome,
      homeZone.awayPricePerKwh
    );
    const estCost = estKwh * activeRate.pricePerKwh;

    return {
      rawState,
      isCharging,
      homeCheck,
      soc,
      rangeVal,
      rangeUnit,
      activeSess,
      elapsedMin,
      socAdded,
      estKwh,
      activeRate,
      estCost,
    };
  }, [focalVehicle, entities, homeZone, activeSessions, now, tariffs]);

  const recentSessions = useMemo(() => sessions.slice(0, 6), [sessions]);

  if (!focalVehicle || !focalMetrics) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-12 text-center">
        <Car className="w-8 h-8 mx-auto text-slate-400 mb-3" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No vehicles enabled
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Select at least one Home Assistant vehicle entity to begin tracking state-based charging
          sessions.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('vehicles')}
          className="mt-5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors"
        >
          Configure Vehicles
        </button>
      </div>
    );
  }

  const tierInfo = getTierColor(focalMetrics.activeRate.tier);

  return (
    <div className="space-y-6">
      {/* Focal Hero Status Card — Single-level clean split */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left: Status & Controls */}
          <div className="lg:col-span-7 p-6 lg:p-7 flex flex-col justify-between gap-6">
            <div>
              {/* Vehicle switcher (if multiple) */}
              {enabledVehicles.length > 1 && (
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 mb-5">
                  {enabledVehicles.map((v) => {
                    const selected = v.id === focalVehicle.id;
                    const vCharging = isVehicleChargingByState(
                      v,
                      entities[v.chargingStateEntity]?.state
                    );
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVehicleId(v.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {v.name}
                        {vCharging ? ' (Charging)' : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-mono">{focalVehicle.chargingStateEntity}</span>
                <span aria-hidden="true">·</span>
                <span>State-only trigger</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  {focalMetrics.homeCheck.atHome ? (
                    <>
                      <Home className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        At {homeZone.label} ({focalMetrics.homeCheck.distanceMeters} m)
                      </span>
                    </>
                  ) : (
                    <>
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        Away ({(focalMetrics.homeCheck.distanceMeters / 1000).toFixed(1)} km)
                      </span>
                    </>
                  )}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                {focalVehicle.name}
              </h2>

              <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <div className="flex items-center gap-2">
                  <Zap
                    className={`w-4 h-4 ${
                      focalMetrics.isCharging
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  />
                  <span
                    className={`text-sm font-semibold ${
                      focalMetrics.isCharging
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {focalMetrics.isCharging
                      ? `Charging ("${focalMetrics.rawState}")`
                      : `Idle ("${focalMetrics.rawState}")`}
                  </span>
                </div>
                <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  Battery {focalMetrics.soc}%
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  Range {focalMetrics.rangeVal} {focalMetrics.rangeUnit}
                </span>
                {focalMetrics.isCharging && (
                  <span className="text-sm font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatDuration(focalMetrics.elapsedMin)} elapsed
                  </span>
                )}
              </div>
            </div>

            {/* Interactive battery bar */}
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5 tabular-nums">
                <span>State of charge</span>
                <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                  {focalMetrics.soc}% of {focalVehicle.batteryCapacityKwh} kWh
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[transform] duration-300 origin-left ${
                    focalMetrics.isCharging ? 'bg-emerald-500' : 'bg-sky-600 dark:bg-sky-400'
                  }`}
                  style={{ width: `${Math.max(2, Math.min(100, focalMetrics.soc))}%` }}
                />
              </div>
            </div>

            {/* Demo State Trigger Bar (clearly shown only in Demo mode) */}
            {!isLiveHA && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                  Test state change:
                </span>
                {(['disconnected', 'plugged_in', 'charging', 'complete'] as const).map((st) => {
                  const active = focalMetrics.rawState.toLowerCase() === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onSimulateVehicleState(focalVehicle.id, st)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors whitespace-nowrap shrink-0 border ${
                        active
                          ? st === 'charging'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    onSimulateVehicleLocation(focalVehicle.id, !focalMetrics.homeCheck.atHome)
                  }
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Move to {focalMetrics.homeCheck.atHome ? 'Away' : homeZone.label}
                </button>
                {focalMetrics.isCharging && (
                  <button
                    type="button"
                    onClick={() => onSimulateSocStep(focalVehicle.id, 5)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-mono font-medium border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors whitespace-nowrap shrink-0"
                  >
                    +5% SoC
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right: Vehicle Studio Visual */}
          <div className="lg:col-span-5 bg-[#eef1f5] dark:bg-[#1a2230] relative min-h-[220px] flex items-center justify-center overflow-hidden">
            {!imgErrors[focalVehicle.id] ? (
              <img
                src={focalVehicle.imageUrl}
                alt={focalVehicle.name}
                referrerPolicy="no-referrer"
                onError={() =>
                  setImgErrors((prev) => ({ ...prev, [focalVehicle.id]: true }))
                }
                className="w-full h-full object-cover object-center dark:opacity-90"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-slate-500">
                <Car className="w-12 h-12 mb-2 opacity-60" />
                <span className="text-sm font-medium">{focalVehicle.name}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Full-width 4-Column Tabular KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active session est.
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {focalMetrics.isCharging
              ? formatCurrency(focalMetrics.estCost, tariffs.currencySymbol)
              : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {focalMetrics.isCharging
              ? `+${focalMetrics.socAdded}% SoC · ${focalMetrics.estKwh.toFixed(1)} kWh`
              : 'Waiting for "charging" state'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Current electricity rate
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(currentTariff.pricePerKwh, tariffs.currencySymbol, 3)}
            <span className="text-sm font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
              /kWh
            </span>
          </p>
          <p className={`mt-1.5 text-xs font-medium ${tierInfo.text}`}>
            {currentTariff.name} · {now.toTimeString().slice(0, 5)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            This month spend
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(monthStats.totalCost, tariffs.currencySymbol)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {monthStats.count} sessions · {monthStats.homeSessions} at {homeZone.label}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Blended rate / energy
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(monthStats.avgRate, tariffs.currencySymbol, 3)}
            <span className="text-sm font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
              /kWh
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {monthStats.totalKwh.toFixed(1)} kWh estimated from SoC
          </p>
        </div>
      </section>

      {/* 24-Hour Time-of-Day Price Curve */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Today&apos;s variable tariff schedule
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hourly electricity rate used to split overnight charging sessions across rate
              boundaries
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tariffs')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 whitespace-nowrap"
          >
            Edit tariffs
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={hourlyTariffData}
              margin={{ top: 8, right: 4, left: -12, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="currentColor"
                className="text-slate-200/70 dark:text-slate-800"
              />
              <XAxis
                dataKey="shortHour"
                tickLine={false}
                axisLine={false}
                interval={0}
                tick={{ fontSize: 11, fill: '#64748B' }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v) => `${tariffs.currencySymbol}${Number(v).toFixed(2)}`}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload;
                  return (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md text-xs">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {row.hour} · {formatCurrency(row.price, tariffs.currencySymbol, 3)}/kWh
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {row.tariffName}
                        {row.isCurrent ? ' (Current hour)' : ''}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="price" radius={[3, 3, 0, 0]} maxBarSize={28}>
                {hourlyTariffData.map((entry, idx) => (
                  <Cell
                    key={`bar-${idx}`}
                    fill={entry.color}
                    fillOpacity={entry.isCurrent ? 1 : 0.72}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
          {(['super_off_peak', 'off_peak', 'mid_peak', 'peak'] as const).map((tier) => {
            const info = getTierColor(tier);
            return (
              <span key={tier} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: info.bar }}
                />
                <span>{info.label}</span>
              </span>
            );
          })}
        </div>
      </section>

      {/* Recent Sessions Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-[#243041]">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent charging sessions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any session to inspect state transitions and time-of-day rate splits
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sessions')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 whitespace-nowrap"
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-[#243041] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Vehicle</th>
                <th className="py-3 px-4">Window</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4 text-right">SoC</th>
                <th className="py-3 px-4 text-right">Energy</th>
                <th className="py-3 px-6 text-right">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {recentSessions.map((session) => (
                <tr
                  key={session.id}
                  onClick={() => {
                    onSelectSession(session.id);
                    onNavigate('sessions');
                  }}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {session.vehicleName}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {formatRelativeDate(session.startTime)} · {formatClockTime(session.startTime)}–
                    {session.endTime ? formatClockTime(session.endTime) : 'Active'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {session.atHome ? homeZone.label : 'Away'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {session.startSoc}% → {session.endSoc}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {session.kwhAdded.toFixed(1)} kWh
                  </td>
                  <td className="py-3 px-6 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatCurrency(session.totalCost, tariffs.currencySymbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
