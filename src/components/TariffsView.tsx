import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  DayPattern,
  HAEntityState,
  TariffConfig,
  TariffTier,
  TariffWindow,
} from '../types/ha';
import {
  formatCurrency,
  getTierColor,
  minutesToTimeLabel,
  resolveTariffAtDate,
} from '../utils/energyMath';
import { EntityPicker } from './EntityPicker';

interface TariffsViewProps {
  tariffs: TariffConfig;
  entities: Record<string, HAEntityState>;
  onUpdateTariffs: (patch: Partial<TariffConfig>) => void;
  onAddWindow: () => void;
  onUpdateWindow: (id: string, patch: Partial<TariffWindow>) => void;
  onDeleteWindow: (id: string) => void;
}

const CURRENCIES = [
  { code: 'GBP', symbol: '£' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'CAD', symbol: 'CA$' },
  { code: 'AUD', symbol: 'A$' },
  { code: 'NOK', symbol: 'kr' },
];

export const TariffsView: React.FC<TariffsViewProps> = ({
  tariffs,
  entities,
  onUpdateTariffs,
  onAddWindow,
  onUpdateWindow,
  onDeleteWindow,
}) => {
  const [previewDayType, setPreviewDayType] = useState<'weekday' | 'weekend'>('weekday');
  const [scrubMinute, setScrubMinute] = useState<number>(23 * 60 + 45);

  // Build 48 half-hour slots across 24h for the visual ribbon
  const ribbonSlots = useMemo(() => {
    const base = new Date('2026-12-22T00:00:00'); // Tuesday = weekday
    if (previewDayType === 'weekend') {
      base.setDate(26); // Saturday = weekend
    }
    return Array.from({ length: 48 }, (_, i) => {
      const minute = i * 30;
      const d = new Date(base);
      d.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
      const res = resolveTariffAtDate(d, { ...tariffs, mode: 'schedule' }, entities, true);
      return {
        minute,
        label: minutesToTimeLabel(minute),
        ...res,
        color: getTierColor(res.tier).bar,
      };
    });
  }, [previewDayType, tariffs, entities]);

  const scrubbedResult = useMemo(() => {
    const d = new Date('2026-12-22T00:00:00');
    if (previewDayType === 'weekend') d.setDate(26);
    d.setHours(Math.floor(scrubMinute / 60), scrubMinute % 60, 0, 0);
    return resolveTariffAtDate(d, tariffs, entities, true);
  }, [scrubMinute, previewDayType, tariffs, entities]);

  const scrubbedTier = getTierColor(scrubbedResult.tier);

  return (
    <div className="space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Variable time-of-day energy tariffs
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
            Configure rate windows by time of day and day of week. Overnight charging sessions that
            cross midnight automatically split into exact per-band minutes and costs.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Currency"
            value={tariffs.currencyCode}
            onChange={(e) => {
              const found = CURRENCIES.find((c) => c.code === e.target.value);
              if (found) {
                onUpdateTariffs({ currencyCode: found.code, currencySymbol: found.symbol });
              }
            }}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol})
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {([
              { id: 'schedule', label: 'Time-of-day' },
              { id: 'sensor', label: 'HA price sensor' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateTariffs({ mode: m.id })}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tariffs.mode === m.id
                    ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Dynamic HA Sensor Override */}
      {tariffs.mode === 'sensor' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <EntityPicker
            label="Dynamic electricity price entity"
            value={tariffs.dynamicPriceEntity}
            entities={entities}
            domainFilter={['sensor']}
            helperText="Uses the live numeric rate from Home Assistant (e.g. Octopus Agile, Nordpool)."
            onChange={(entityId) => onUpdateTariffs({ dynamicPriceEntity: entityId })}
          />
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Fallback price if sensor unavailable ({tariffs.currencySymbol}/kWh)
            </label>
            <input
              type="number"
              step={0.005}
              min={0}
              value={tariffs.fallbackPricePerKwh}
              onChange={(e) =>
                onUpdateTariffs({ fallbackPricePerKwh: parseFloat(e.target.value) || 0 })
              }
              className="w-full px-3 py-2.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      )}

      {/* Interactive 24-hour Visual Ribbon + Clock Scrubber */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              24-hour price ribbon &amp; rate tester
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Scrub the clock to verify which tariff applies at any hour, including midnight wraps.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {(['weekday', 'weekend'] as const).map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => setPreviewDayType(day)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  previewDayType === day
                    ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        {/* 48-slot ribbon */}
        <div>
          <div className="relative flex h-10 w-full rounded-lg overflow-hidden border border-slate-200/70 dark:border-slate-800">
            {ribbonSlots.map((slot) => (
              <button
                key={slot.minute}
                type="button"
                onClick={() => setScrubMinute(slot.minute)}
                title={`${slot.label} · ${slot.name} (${formatCurrency(slot.pricePerKwh, tariffs.currencySymbol, 3)}/kWh)`}
                style={{ backgroundColor: slot.color }}
                className="flex-1 h-full opacity-85 hover:opacity-100 transition-opacity focus:outline-none"
              />
            ))}
            {/* Marker for scrubbed minute */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-slate-950 dark:bg-white shadow-sm"
              style={{ left: `${(scrubMinute / 1440) * 100}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1.5 tabular-nums">
            <span>00:00</span>
            <span>04:00</span>
            <span>08:00</span>
            <span>12:00</span>
            <span>16:00</span>
            <span>20:00</span>
            <span>24:00</span>
          </div>
        </div>

        {/* Clock scrubber readout */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1">
            <input
              type="range"
              min={0}
              max={1435}
              step={5}
              value={scrubMinute}
              aria-label="Test time of day"
              onChange={(e) => setScrubMinute(parseInt(e.target.value, 10))}
              className="w-full accent-sky-600"
            />
          </div>
          <div className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {minutesToTimeLabel(scrubMinute)}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className={`font-medium ${scrubbedTier.text}`}>
              {scrubbedResult.name}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {formatCurrency(scrubbedResult.pricePerKwh, tariffs.currencySymbol, 3)}/kWh
            </span>
          </div>
        </div>
      </section>

      {/* CRUD Window Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-[#243041] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Rate windows
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              End times earlier than start times wrap cleanly past midnight. Matching{' '}
              <span className="font-mono">input_number</span> /{' '}
              <span className="font-mono">input_datetime</span> helpers override prices live.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddWindow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add window
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-[#243041] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Label</th>
                <th className="py-3 px-3">Tier</th>
                <th className="py-3 px-3">Days</th>
                <th className="py-3 px-3">Start</th>
                <th className="py-3 px-3">End</th>
                <th className="py-3 px-3 text-right">Rate ({tariffs.currencySymbol}/kWh)</th>
                <th className="py-3 px-5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {tariffs.windows.map((win) => {
                const wrapsMidnight = win.endTime < win.startTime;
                return (
                  <tr key={win.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-6 min-w-[160px]">
                      <input
                        type="text"
                        value={win.name}
                        onChange={(e) => onUpdateWindow(win.id, { name: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </td>
                    <td className="py-3 px-3 min-w-[140px]">
                      <select
                        value={win.tier}
                        onChange={(e) =>
                          onUpdateWindow(win.id, { tier: e.target.value as TariffTier })
                        }
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs"
                      >
                        <option value="super_off_peak">Super Off-Peak</option>
                        <option value="off_peak">Off-Peak</option>
                        <option value="mid_peak">Mid-Peak</option>
                        <option value="peak">Peak</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 min-w-[120px]">
                      <select
                        value={win.dayPattern}
                        onChange={(e) =>
                          onUpdateWindow(win.id, { dayPattern: e.target.value as DayPattern })
                        }
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs"
                      >
                        <option value="all">Every day</option>
                        <option value="weekdays">Weekdays</option>
                        <option value="weekends">Weekends</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="time"
                        value={win.startTime}
                        onChange={(e) => onUpdateWindow(win.id, { startTime: e.target.value })}
                        className="px-2 py-1.5 font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          value={win.endTime}
                          onChange={(e) => onUpdateWindow(win.id, { endTime: e.target.value })}
                          className="px-2 py-1.5 font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs"
                        />
                        {wrapsMidnight && (
                          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                            +1d
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        step={0.005}
                        value={win.pricePerKwh}
                        onChange={(e) =>
                          onUpdateWindow(win.id, {
                            pricePerKwh: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-24 px-2.5 py-1.5 text-right font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs"
                      />
                    </td>
                    <td className="py-3 px-5 text-right">
                      {tariffs.windows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteWindow(win.id)}
                          aria-label={`Delete ${win.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
