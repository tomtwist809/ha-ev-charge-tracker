export type NavTab =
  | 'overview'
  | 'sessions'
  | 'vehicles'
  | 'home'
  | 'tariffs'
  | 'integration';

export type DayPattern = 'all' | 'weekdays' | 'weekends' | 'custom';

export type TariffTier = 'super_off_peak' | 'off_peak' | 'mid_peak' | 'peak';

export type HomeDetectionMode = 'hybrid' | 'zone_name' | 'radius';

export type TariffSourceMode = 'schedule' | 'sensor';

export interface HAEntityState {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    latitude?: number;
    longitude?: number;
    radius?: number;
    device_class?: string;
    state_class?: string;
    [key: string]: unknown;
  };
  last_changed: string;
}

export interface VehicleProfile {
  id: string;
  name: string;
  enabled: boolean;
  imageUrl: string;
  bodyStyle: 'sedan' | 'suv';
  batteryCapacityKwh: number;
  chargingEfficiencyPct: number;
  chargingStateEntity: string;
  /** Exact state value(s) treated as actively charging, comma-separated (default: "charging"). */
  chargingTriggerStates: string;
  batterySocEntity: string;
  rangeEntity: string;
  deviceTrackerEntity: string;
  odometerEntity: string;
}

export interface HomeZoneConfig {
  zoneEntityId: string;
  label: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  detectionMode: HomeDetectionMode;
  trackAwaySessions: boolean;
  awayPricePerKwh: number;
  matchZoneNames: string;
}

export interface TariffWindow {
  id: string;
  name: string;
  tier: TariffTier;
  startTime: string; // HH:MM (24h)
  endTime: string;   // HH:MM (24h), may be < startTime to wrap past midnight
  pricePerKwh: number;
  dayPattern: DayPattern;
  customDays: number[]; // 0=Sun .. 6=Sat
}

export interface TariffConfig {
  mode: TariffSourceMode;
  currencySymbol: string;
  currencyCode: string;
  dynamicPriceEntity: string;
  fallbackPricePerKwh: number;
  windows: TariffWindow[];
}

export interface StateEventRecord {
  timestamp: string;
  entityId: string;
  fromState: string;
  toState: string;
  note: string;
}

export interface TariffSlice {
  tariffId: string;
  tariffName: string;
  tier: TariffTier;
  startTime: string; // ISO
  endTime: string;   // ISO
  minutes: number;
  kwhAdded: number;
  pricePerKwh: number;
  cost: number;
}

export interface ChargingSession {
  id: string;
  vehicleId: string;
  vehicleName: string;
  startTime: string; // ISO
  endTime: string | null; // null when active
  startSoc: number;
  endSoc: number;
  kwhAdded: number;
  totalCost: number;
  avgPricePerKwh: number;
  durationMinutes: number;
  atHome: boolean;
  homeDistanceMeters: number;
  triggerState: string;
  endReason: string;
  slices: TariffSlice[];
  events: StateEventRecord[];
  source: 'demo' | 'simulator' | 'home_assistant';
}

export interface HAConnectionConfig {
  url: string;
  token: string;
  rememberToken: boolean;
  autoConnect: boolean;
}

export type HAConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface ActiveSessionState {
  vehicleId: string;
  sessionId: string;
  startTime: string;
  startSoc: number;
  atHome: boolean;
  homeDistanceMeters: number;
  triggerState: string;
  events: StateEventRecord[];
}

export interface AppConfig {
  vehicles: VehicleProfile[];
  homeZone: HomeZoneConfig;
  tariffs: TariffConfig;
  panelTitle: string;
  panelIcon: string;
  helperPrefix: string;
  useNativeHelpers: boolean;
}

export interface NativeHelperDefinition {
  entityId: string;
  domain:
    | 'input_number'
    | 'input_boolean'
    | 'input_datetime'
    | 'input_select'
    | 'input_text'
    | 'schedule'
    | 'template'
    | 'utility_meter';
  name: string;
  currentValue: string;
  purpose: string;
  category: 'vehicle' | 'home' | 'tariff' | 'session';
}

