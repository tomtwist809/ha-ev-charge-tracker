import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Home,
  MapPin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ChargingSession, HomeZoneConfig, TariffConfig, VehicleProfile } from '../types/ha';
import {
  formatClockTime,
  formatCurrency,
  formatDuration,
  formatRelativeDate,
  generateSessionsCsv,
  getTierColor,
} from '../utils/energyMath';

interface SessionsViewProps {
  sessions: ChargingSession[];
  vehicles: VehicleProfile[];
  homeZone: HomeZoneConfig;
  tariffs: TariffConfig;
  selectedSessionId: string | null;
  onSelectSession: (id: string | null) => void;
  onDeleteSession: (id: string) => void;
}

type SortField = 'date' | 'duration' | 'kwh' | 'cost';

export const SessionsView: React.FC<SessionsViewProps> = ({
  sessions,
  vehicles,
  homeZone,
  tariffs,
  selectedSessionId,
  onSelectSession,
  onDeleteSession,
}) => {
  const [query, setQuery] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<'all' | 'home' | 'away'>('all');
  const [sortBy, setSortBy] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => {
        if (vehicleFilter !== 'all' && s.vehicleId !== vehicleFilter) return false;
        if (locationFilter === 'home' && !s.atHome) return false;
        if (locationFilter === 'away' && s.atHome) return false;
        if (!q) return true;
        return (
          s.vehicleName.toLowerCase().includes(q) ||
          s.endReason.toLowerCase().includes(q) ||
          s.triggerState.toLowerCase().includes(q) ||
          s.slices.some((sl) => sl.tariffName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        switch (sortBy) {
          case 'duration':
            return (a.durationMinutes - b.durationMinutes) * mult;
          case 'kwh':
            return (a.kwhAdded - b.kwhAdded) * mult;
          case 'cost':
            return (a.totalCost - b.totalCost) * mult;
          case 'date':
          default:
            return (new Date(a.startTime).getTime() - new Date(b.startTime).getTime()) * mult;
        }
      });
  }, [sessions, vehicleFilter, locationFilter, query, sortBy, sortDir]);

  const totals = useMemo(() => {
    const kwh = filtered.reduce((acc, s) => acc + s.kwhAdded, 0);
    const cost = filtered.reduce((acc, s) => acc + s.totalCost, 0);
    const mins = filtered.reduce((acc, s) => acc + s.durationMinutes, 0);
    return { count: filtered.length, kwh, cost, mins };
  }, [filtered]);

  const activeDetail = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const csv = generateSessionsCsv(filtered, tariffs.currencySymbol);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ev-charging-sessions.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Filter toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vehicle, tariff, state..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            aria-label="Filter by vehicle"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">All vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {(['all', 'home', 'away'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setLocationFilter(loc)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  locationFilter === loc
                    ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {loc === 'all' ? 'All' : loc === 'home' ? homeZone.label : 'Away'}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Filtered Summary Line */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
        <span>
          <strong className="text-slate-900 dark:text-slate-100 font-semibold">
            {totals.count}
          </strong>{' '}
          sessions
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
            {formatDuration(totals.mins)}
          </strong>{' '}
          total duration
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
            {totals.kwh.toFixed(1)} kWh
          </strong>{' '}
          estimated
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
            {formatCurrency(totals.cost, tariffs.currencySymbol)}
          </strong>{' '}
          total cost
        </span>
      </div>

      {/* Split Layout: Table + Optional Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div
          className={`${
            activeDetail ? 'xl:col-span-7' : 'xl:col-span-12'
          } rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden`}
        >
          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No matching charging sessions
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Try clearing your filters or trigger a vehicle status change to "charging" on the
                Overview screen.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-[#243041] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Vehicle</th>
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('date')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        Date / Window
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('duration')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        Duration
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('kwh')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        kWh
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('cost')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        Cost
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {filtered.map((s) => {
                    const selected = s.id === selectedSessionId;
                    return (
                      <tr
                        key={s.id}
                        onClick={() => onSelectSession(selected ? null : s.id)}
                        className={`cursor-pointer transition-colors ${
                          selected
                            ? 'bg-sky-50/80 dark:bg-sky-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-3 px-5 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {s.vehicleName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {s.startSoc}% → {s.endSoc}%
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400 tabular-nums">
                          {formatRelativeDate(s.startTime)} · {formatClockTime(s.startTime)}–
                          {s.endTime ? formatClockTime(s.endTime) : 'Active'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            {s.atHome ? (
                              <Home className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            ) : (
                              <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            )}
                            {s.atHome ? homeZone.label : 'Away'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDuration(s.durationMinutes)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {s.kwhAdded.toFixed(1)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(s.totalCost, tariffs.currencySymbol)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Session Breakdown Detail Panel */}
        {activeDetail && (
          <aside className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatRelativeDate(activeDetail.startTime)} ·{' '}
                  {formatClockTime(activeDetail.startTime)}–
                  {activeDetail.endTime ? formatClockTime(activeDetail.endTime) : 'Active'}
                </p>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeDetail.vehicleName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectSession(null)}
                aria-label="Close session details"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 dark:border-[#243041]">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Total cost</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(activeDetail.totalCost, tariffs.currencySymbol)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Est. energy</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeDetail.kwhAdded.toFixed(1)} kWh
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg. rate</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(activeDetail.avgPricePerKwh, tariffs.currencySymbol, 3)}
                </div>
              </div>
            </div>

            {/* Time-of-Day Cost Breakdown */}
            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Time-of-day tariff split
              </h4>
              <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 mb-3">
                {activeDetail.slices.map((slice, idx) => {
                  const widthPct = Math.max(
                    3,
                    (slice.minutes / Math.max(1, activeDetail.durationMinutes)) * 100
                  );
                  return (
                    <div
                      key={`${slice.tariffId}-${idx}`}
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: getTierColor(slice.tier).bar,
                      }}
                      title={`${slice.tariffName}: ${formatDuration(slice.minutes)}`}
                    />
                  );
                })}
              </div>
              <div className="space-y-2">
                {activeDetail.slices.map((slice, idx) => {
                  const tierColor = getTierColor(slice.tier);
                  return (
                    <div
                      key={`${slice.tariffId}-row-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/60 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: tierColor.bar }}
                          />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {slice.tariffName}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pl-4 tabular-nums">
                          {formatClockTime(slice.startTime)}–{formatClockTime(slice.endTime)} ·{' '}
                          {formatDuration(slice.minutes)} ·{' '}
                          {formatCurrency(slice.pricePerKwh, tariffs.currencySymbol, 3)}/kWh
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(slice.cost, tariffs.currencySymbol)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {slice.kwhAdded.toFixed(1)} kWh
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* State Transition Log */}
            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                State transition log
              </h4>
              <div className="space-y-2.5">
                {activeDetail.events.map((ev, i) => (
                  <div
                    key={i}
                    className="text-xs py-2 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-slate-800 dark:text-slate-200 font-medium">
                        {ev.fromState} → {ev.toState}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatClockTime(ev.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {ev.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-[#243041]">
              <span>
                {activeDetail.atHome ? `At ${homeZone.label}` : 'Away'} ({activeDetail.homeDistanceMeters} m)
              </span>
              <button
                type="button"
                onClick={() => {
                  onDeleteSession(activeDetail.id);
                  onSelectSession(null);
                }}
                className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete session
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
