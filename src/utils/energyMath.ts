import {
  ChargingSession,
  HAEntityState,
  HomeZoneConfig,
  TariffConfig,
  TariffSlice,
  TariffTier,
  TariffWindow,
  VehicleProfile,
} from '../types/ha';

/** Haversine distance between two WGS84 coordinates in meters. */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/** Parse comma-separated trigger state values into normalized lowercase list. */
export function parseTriggerStates(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Pure state-based charging check.
 * Deliberately ignores power/kW sensors — strictly checks whether the configured
 * charging status entity matches one of the trigger states (default: "charging").
 */
export function isVehicleChargingByState(
  vehicle: VehicleProfile,
  entityStateValue: string | undefined
): boolean {
  if (!entityStateValue) return false;
  const normalized = entityStateValue.trim().toLowerCase();
  const triggers = parseTriggerStates(vehicle.chargingTriggerStates || 'charging');
  if (triggers.length === 0) return normalized === 'charging';
  return triggers.includes(normalized);
}

export interface HomeCheckResult {
  atHome: boolean;
  distanceMeters: number;
  matchedBy: 'zone_name' | 'radius' | 'none';
}

/** Evaluate whether a vehicle is currently inside the configured Home zone. */
export function evaluateVehicleHomeStatus(
  vehicle: VehicleProfile,
  homeZone: HomeZoneConfig,
  entities: Record<string, HAEntityState>
): HomeCheckResult {
  const tracker = entities[vehicle.deviceTrackerEntity];
  const stateName = tracker?.state?.trim().toLowerCase() ?? '';
  const matchNames = homeZone.matchZoneNames
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!matchNames.includes('home')) matchNames.push('home');
  if (homeZone.label && !matchNames.includes(homeZone.label.trim().toLowerCase())) {
    matchNames.push(homeZone.label.trim().toLowerCase());
  }

  const nameMatches = matchNames.includes(stateName);

  const vLat = typeof tracker?.attributes?.latitude === 'number'
    ? tracker.attributes.latitude
    : homeZone.latitude;
  const vLon = typeof tracker?.attributes?.longitude === 'number'
    ? tracker.attributes.longitude
    : homeZone.longitude;

  const hasCoords =
    typeof tracker?.attributes?.latitude === 'number' &&
    typeof tracker?.attributes?.longitude === 'number';

  const distanceMeters = hasCoords
    ? calculateDistanceMeters(homeZone.latitude, homeZone.longitude, vLat, vLon)
    : nameMatches
      ? 0
      : homeZone.radiusMeters + 1250;

  const radiusMatches = hasCoords && distanceMeters <= homeZone.radiusMeters;

  if (homeZone.detectionMode === 'zone_name') {
    return {
      atHome: nameMatches,
      distanceMeters,
      matchedBy: nameMatches ? 'zone_name' : 'none',
    };
  }
  if (homeZone.detectionMode === 'radius') {
    return {
      atHome: radiusMatches,
      distanceMeters,
      matchedBy: radiusMatches ? 'radius' : 'none',
    };
  }
  // Hybrid mode
  if (nameMatches) {
    return { atHome: true, distanceMeters, matchedBy: 'zone_name' };
  }
  if (radiusMatches) {
    return { atHome: true, distanceMeters, matchedBy: 'radius' };
  }
  return { atHome: false, distanceMeters, matchedBy: 'none' };
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTimeLabel(totalMinutes: number): string {
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function doesTariffMatchDay(window: TariffWindow, dayOfWeek: number): boolean {
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  switch (window.dayPattern) {
    case 'all':
      return true;
    case 'weekdays':
      return !isWeekend;
    case 'weekends':
      return isWeekend;
    case 'custom':
      return window.customDays.includes(dayOfWeek);
    default:
      return true;
  }
}

export function doesTariffMatchMinute(window: TariffWindow, minuteOfDay: number): boolean {
  const start = timeToMinutes(window.startTime);
  const end = timeToMinutes(window.endTime);
  if (start === end) return true; // Full 24h band
  if (start < end) {
    return minuteOfDay >= start && minuteOfDay < end;
  }
  // Wraps across midnight, e.g., 23:00 -> 07:00
  return minuteOfDay >= start || minuteOfDay < end;
}

export interface ActiveTariffResult {
  id: string;
  name: string;
  tier: TariffTier;
  pricePerKwh: number;
  source: 'schedule' | 'sensor' | 'away' | 'fallback';
}

/** Resolve the active electricity price for a given moment. */
export function resolveTariffAtDate(
  date: Date,
  config: TariffConfig,
  entities: Record<string, HAEntityState>,
  atHome = true,
  awayPricePerKwh = 0.42
): ActiveTariffResult {
  if (!atHome) {
    return {
      id: 'away-rate',
      name: 'Away / Public Rate',
      tier: 'peak',
      pricePerKwh: awayPricePerKwh,
      source: 'away',
    };
  }

  if (config.mode === 'sensor' && config.dynamicPriceEntity) {
    const sensorVal = parseFloat(entities[config.dynamicPriceEntity]?.state ?? '');
    if (!Number.isNaN(sensorVal)) {
      const tier: TariffTier =
        sensorVal <= 0.12
          ? 'super_off_peak'
          : sensorVal <= 0.20
            ? 'off_peak'
            : sensorVal <= 0.30
              ? 'mid_peak'
              : 'peak';
      return {
        id: 'ha-sensor',
        name: entities[config.dynamicPriceEntity]?.attributes?.friendly_name || 'Live Price Sensor',
        tier,
        pricePerKwh: sensorVal,
        source: 'sensor',
      };
    }
  }

  const day = date.getDay();
  const minute = date.getHours() * 60 + date.getMinutes();

  // Prefer more specific dayPattern (custom > weekdays/weekends > all)
  const specificity = (w: TariffWindow) =>
    w.dayPattern === 'custom' ? 3 : w.dayPattern === 'all' ? 1 : 2;

  const matches = config.windows
    .filter((w) => doesTariffMatchDay(w, day) && doesTariffMatchMinute(w, minute))
    .sort((a, b) => specificity(b) - specificity(a));

  if (matches.length > 0) {
    const best = matches[0];
    return {
      id: best.id,
      name: best.name,
      tier: best.tier,
      pricePerKwh: best.pricePerKwh,
      source: 'schedule',
    };
  }

  return {
    id: 'fallback',
    name: 'Standard Fallback',
    tier: 'mid_peak',
    pricePerKwh: config.fallbackPricePerKwh,
    source: 'fallback',
  };
}

/**
 * Split a charging session across time-of-day tariff boundaries using 1-minute resolution.
 * Energy added is derived from SoC delta × battery capacity adjusted for charging efficiency
 * (never relies on an external power meter).
 */
export function buildSessionTariffSlices(
  startIso: string,
  endIso: string,
  totalKwhAdded: number,
  tariffConfig: TariffConfig,
  entities: Record<string, HAEntityState>,
  atHome: boolean,
  awayPricePerKwh: number
): { slices: TariffSlice[]; totalCost: number; avgPricePerKwh: number; durationMinutes: number } {
  const startMs = new Date(startIso).getTime();
  const endMs = Math.max(startMs + 60_000, new Date(endIso).getTime());
  const totalMinutes = Math.max(1, Math.round((endMs - startMs) / 60_000));
  const kwhPerMin = totalKwhAdded / totalMinutes;

  const slices: TariffSlice[] = [];
  let cursorMs = startMs;

  // Step by 1 minute for exact tariff boundary splits (cap steps for very long sessions)
  const stepMinutes = totalMinutes > 1440 ? 5 : 1;
  const stepMs = stepMinutes * 60_000;

  while (cursorMs < endMs) {
    const chunkEndMs = Math.min(endMs, cursorMs + stepMs);
    const chunkMinutes = (chunkEndMs - cursorMs) / 60_000;
    const tariff = resolveTariffAtDate(
      new Date(cursorMs),
      tariffConfig,
      entities,
      atHome,
      awayPricePerKwh
    );
    const chunkKwh = kwhPerMin * chunkMinutes;
    const chunkCost = chunkKwh * tariff.pricePerKwh;

    const prev = slices[slices.length - 1];
    if (prev && prev.tariffId === tariff.id && Math.abs(prev.pricePerKwh - tariff.pricePerKwh) < 0.0001) {
      prev.endTime = new Date(chunkEndMs).toISOString();
      prev.minutes = Math.round(prev.minutes + chunkMinutes);
      prev.kwhAdded += chunkKwh;
      prev.cost += chunkCost;
    } else {
      slices.push({
        tariffId: tariff.id,
        tariffName: tariff.name,
        tier: tariff.tier,
        startTime: new Date(cursorMs).toISOString(),
        endTime: new Date(chunkEndMs).toISOString(),
        minutes: Math.round(chunkMinutes),
        kwhAdded: chunkKwh,
        pricePerKwh: tariff.pricePerKwh,
        cost: chunkCost,
      });
    }

    cursorMs = chunkEndMs;
  }

  const totalCost = slices.reduce((sum, s) => sum + s.cost, 0);
  const avgPricePerKwh = totalKwhAdded > 0 ? totalCost / totalKwhAdded : 0;

  return {
    slices: slices.map((s) => ({
      ...s,
      kwhAdded: Number(s.kwhAdded.toFixed(2)),
      cost: Number(s.cost.toFixed(3)),
    })),
    totalCost: Number(totalCost.toFixed(2)),
    avgPricePerKwh: Number(avgPricePerKwh.toFixed(3)),
    durationMinutes: totalMinutes,
  };
}

export function estimateKwhFromSoc(
  startSoc: number,
  endSoc: number,
  batteryCapacityKwh: number,
  efficiencyPct: number
): number {
  const socDelta = Math.max(0, endSoc - startSoc);
  const batteryEnergy = (socDelta / 100) * batteryCapacityKwh;
  const eff = Math.max(0.5, Math.min(1, efficiencyPct / 100));
  return Number((batteryEnergy / eff).toFixed(2));
}

export function formatCurrency(amount: number, symbol: string, decimals = 2): string {
  return `${symbol}${amount.toFixed(decimals)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 1) return '< 1m';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function getTierColor(tier: TariffTier): {
  bg: string;
  bar: string;
  text: string;
  label: string;
} {
  switch (tier) {
    case 'super_off_peak':
      return {
        bg: 'bg-sky-500/15',
        bar: '#0284C7',
        text: 'text-sky-700 dark:text-sky-300',
        label: 'Super Off-Peak',
      };
    case 'off_peak':
      return {
        bg: 'bg-emerald-500/15',
        bar: '#16A34A',
        text: 'text-emerald-700 dark:text-emerald-300',
        label: 'Off-Peak',
      };
    case 'mid_peak':
      return {
        bg: 'bg-amber-500/15',
        bar: '#D97706',
        text: 'text-amber-700 dark:text-amber-300',
        label: 'Mid-Peak',
      };
    case 'peak':
      return {
        bg: 'bg-rose-500/15',
        bar: '#DC2626',
        text: 'text-rose-700 dark:text-rose-300',
        label: 'Peak',
      };
  }
}

export function generateSessionsCsv(sessions: ChargingSession[], currencySymbol: string): string {
  const headers = [
    'Session ID',
    'Vehicle',
    'Date',
    'Start Time',
    'End Time',
    'Duration (min)',
    'Location',
    'Distance to Home (m)',
    'Start SoC (%)',
    'End SoC (%)',
    'Estimated kWh',
    `Avg Rate (${currencySymbol}/kWh)`,
    `Total Cost (${currencySymbol})`,
    'Trigger State',
    'End Reason',
    'Source',
  ];

  const escape = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = sessions.map((s) => [
    s.id,
    s.vehicleName,
    new Date(s.startTime).toISOString().slice(0, 10),
    formatClockTime(s.startTime),
    s.endTime ? formatClockTime(s.endTime) : 'Active',
    s.durationMinutes,
    s.atHome ? 'Home' : 'Away',
    s.homeDistanceMeters,
    s.startSoc,
    s.endSoc,
    s.kwhAdded.toFixed(2),
    s.avgPricePerKwh.toFixed(3),
    s.totalCost.toFixed(2),
    s.triggerState,
    s.endReason,
    s.source,
  ]);

  return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
}
