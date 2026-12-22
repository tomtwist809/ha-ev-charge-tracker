import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
type RangePreset = '7d' | '30d' | 'month' | 'all' | 'custom';

function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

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
  const [chartMetric, setChartMetric] = useState<'cost' | 'kwh'>('cost');

  const todayStr = useMemo(() => toDateInputValue(new Date('2026-12-22T12:00:00')), []);
  const monthStartStr = useMemo(() => `${todayStr.slice(0, 7)}-01`, [todayStr]);

  const [rangePreset, setRangePreset] = useState<RangePreset>('month');
  const [fromDate, setFromDate] = useState<string>(monthStartStr);
  const [toDate, setToDate] = useState<string>(todayStr);

  const applyPreset = (preset: RangePreset) => {
    setRangePreset(preset);
    const end = new Date('2026-12-22T12:00:00');
    if (preset === '7d') {
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      setFromDate(toDateInputValue(start));
      setToDate(toDateInputValue(end));
    } else if (preset === '30d') {
      const start = new Date(end);
      start.setDate(start.getDate() - 29);
      setFromDate(toDateInputValue(start));
      setToDate(toDateInputValue(end));
    } else if (preset === 'month') {
      setFromDate(monthStartStr);
      setToDate(toDateInputValue(end));
    } else if (preset === 'all') {
      setFromDate('');
      setToDate('');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => {
        if (vehicleFilter !== 'all' && s.vehicleId !== vehicleFilter) return false;
        if (locationFilter === 'home' && !s.atHome) return false;
        if (locationFilter === 'away' && s.atHome) return false;
        const sessionDay = s.startTime.slice(0, 10);
        if (fromDate && sessionDay < fromDate) return false;
        if (toDate && sessionDay > toDate) return false;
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
  }, [sessions, vehicleFilter, locationFilter, fromDate, toDate, query, sortBy, sortDir]);

  const dailyChartData = useMemo(() => {
    const map = new Map<string, { day: string; label: string; cost: number; kwh: number; count: number }>();

    // Seed continuous range when <= 45 days so empty days show neatly
    if (fromDate && toDate) {
      const start = new Date(`${fromDate}T00:00:00`);
      const end = new Date(`${toDate}T00:00:00`);
      const spanDays = Math.round((end.getTime() - start.getTime()) / 86_400_000);
      if (spanDays >= 0 && spanDays <= 45) {
        for (let i = 0; i <= spanDays; i++) {
          const d = new Date(start);
          d.setDate(start.getDate() + i);
          const key = toDateInputValue(d);
          map.set(key, {
            day: key,
            label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
            cost: 0,
            kwh: 0,
            count: 0,
          });
        }
      }
    }

    for (const s of filtered) {
      const key = s.startTime.slice(0, 10);
      const d = new Date(`${key}T00:00:00`);
      const cur = map.get(key) || {
        day: key,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        cost: 0,
        kwh: 0,
        count: 0,
      };
      cur.cost = Number((cur.cost + s.totalCost).toFixed(2));
      cur.kwh = Number((cur.kwh + s.kwhAdded).toFixed(1));
      cur.count += 1;
      map.set(key, cur);
    }

    return Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day));
  }, [filtered, fromDate, toDate]);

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
      {/* Date Range & Filter Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {([
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: 'month', label: 'This Month' },
                { id: 'all', label: 'All' },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rangePreset === p.id
                      ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={fromDate}
                aria-label="Start date"
                onChange={(e) => {
                  setRangePreset('custom');
                  setFromDate(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                aria-label="End date"
                onChange={(e) => {
                  setRangePreset('custom');
                  setToDate(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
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

        <div className="pt-3 border-t border-slate-100 dark:border-[#243041] flex flex-wrap items-center gap-3">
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
      </div>

      {/* Daily Graph Card */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {chartMetric === 'cost' ? 'Daily charging cost' : 'Daily estimated energy'}
            </h3>
            <span>
              <strong className="text-slate-900 dark:text-slate-100">{totals.count}</strong> sessions
            </span>
            <span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {totals.kwh.toFixed(1)} kWh
              </strong>
            </span>
            <span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {formatCurrency(totals.cost, tariffs.currencySymbol)}
              </strong>
            </span>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setChartMetric('cost')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartMetric === 'cost'
                  ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Cost ({tariffs.currencySymbol})
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('kwh')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartMetric === 'kwh'
                  ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Energy (kWh)
            </button>
          </div>
        </div>

        <div className="h-52 w-full">
          {dailyChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No charging data in selected date range.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="currentColor"
                  className="text-slate-200/70 dark:text-slate-800"
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) =>
                    chartMetric === 'cost'
                      ? `${tariffs.currencySymbol}${Number(v).toFixed(0)}`
                      : `${v}`
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload;
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md text-xs tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.label}
                        </div>
                        <div className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                          {formatCurrency(row.cost, tariffs.currencySymbol)} · {row.kwh.toFixed(1)} kWh
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.count} session{row.count === 1 ? '' : 's'}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey={chartMetric}
                  fill={chartMetric === 'cost' ? '#0284C7' : '#16A34A'}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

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
                Try widening your date range or clearing filters.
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
