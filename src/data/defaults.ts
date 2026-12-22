import {
  AppConfig,
  ChargingSession,
  HAEntityState,
  HomeZoneConfig,
  TariffConfig,
  VehicleProfile,
} from '../types/ha';
import { buildSessionTariffSlices } from '../utils/energyMath';

export const SEDAN_IMAGE = '/src/assets/images/ev_sedan_studio_1797971586050.jpg';
export const SUV_IMAGE = '/src/assets/images/ev_suv_studio_1797971584430.jpg';

const HOME_LAT = 51.5074;
const HOME_LON = -0.1278;

export const INITIAL_DEMO_ENTITIES: Record<string, HAEntityState> = {
  'zone.home': {
    entity_id: 'zone.home',
    state: '1',
    attributes: {
      friendly_name: 'Home',
      latitude: HOME_LAT,
      longitude: HOME_LON,
      radius: 120,
    },
    last_changed: '2026-12-22T06:00:00Z',
  },
  'zone.office': {
    entity_id: 'zone.office',
    state: '1',
    attributes: {
      friendly_name: 'Office Park',
      latitude: 51.5218,
      longitude: -0.0894,
      radius: 180,
    },
    last_changed: '2026-12-22T08:45:00Z',
  },
  'zone.cabin': {
    entity_id: 'zone.cabin',
    state: '0',
    attributes: {
      friendly_name: 'Weekend Cottage',
      latitude: 51.2362,
      longitude: -0.5704,
      radius: 150,
    },
    last_changed: '2026-12-20T18:00:00Z',
  },
  // Model 3 entities
  'sensor.model_3_charging_state': {
    entity_id: 'sensor.model_3_charging_state',
    state: 'stopped',
    attributes: { friendly_name: 'Model 3 Charging State' },
    last_changed: '2026-12-22T06:42:00Z',
  },
  'sensor.model_3_battery_level': {
    entity_id: 'sensor.model_3_battery_level',
    state: '74',
    attributes: {
      friendly_name: 'Model 3 Battery Level',
      unit_of_measurement: '%',
      device_class: 'battery',
    },
    last_changed: '2026-12-22T06:42:00Z',
  },
  'sensor.model_3_range': {
    entity_id: 'sensor.model_3_range',
    state: '248',
    attributes: {
      friendly_name: 'Model 3 Estimated Range',
      unit_of_measurement: 'mi',
    },
    last_changed: '2026-12-22T06:42:00Z',
  },
  'sensor.model_3_odometer': {
    entity_id: 'sensor.model_3_odometer',
    state: '18412',
    attributes: {
      friendly_name: 'Model 3 Odometer',
      unit_of_measurement: 'mi',
    },
    last_changed: '2026-12-21T20:10:00Z',
  },
  'device_tracker.model_3_location': {
    entity_id: 'device_tracker.model_3_location',
    state: 'home',
    attributes: {
      friendly_name: 'Model 3 Location',
      latitude: HOME_LAT + 0.00018,
      longitude: HOME_LON - 0.00022,
    },
    last_changed: '2026-12-21T20:10:00Z',
  },
  // Polestar 4 entities
  'sensor.polestar_4_charge_status': {
    entity_id: 'sensor.polestar_4_charge_status',
    state: 'charging',
    attributes: { friendly_name: 'Polestar 4 Charge Status' },
    last_changed: '2026-12-22T11:18:00Z',
  },
  'sensor.polestar_4_battery_soc': {
    entity_id: 'sensor.polestar_4_battery_soc',
    state: '58',
    attributes: {
      friendly_name: 'Polestar 4 Battery SoC',
      unit_of_measurement: '%',
      device_class: 'battery',
    },
    last_changed: '2026-12-22T12:28:00Z',
  },
  'sensor.polestar_4_range': {
    entity_id: 'sensor.polestar_4_range',
    state: '194',
    attributes: {
      friendly_name: 'Polestar 4 Range',
      unit_of_measurement: 'mi',
    },
    last_changed: '2026-12-22T12:28:00Z',
  },
  'sensor.polestar_4_odometer': {
    entity_id: 'sensor.polestar_4_odometer',
    state: '6238',
    attributes: {
      friendly_name: 'Polestar 4 Odometer',
      unit_of_measurement: 'mi',
    },
    last_changed: '2026-12-22T10:55:00Z',
  },
  'device_tracker.polestar_4_location': {
    entity_id: 'device_tracker.polestar_4_location',
    state: 'home',
    attributes: {
      friendly_name: 'Polestar 4 Location',
      latitude: HOME_LAT - 0.00014,
      longitude: HOME_LON + 0.00019,
    },
    last_changed: '2026-12-22T10:55:00Z',
  },
  // Extra discoverable entities for user selection
  'binary_sensor.garage_ev_charging': {
    entity_id: 'binary_sensor.garage_ev_charging',
    state: 'on',
    attributes: {
      friendly_name: 'Garage EV Charging',
      device_class: 'battery_charging',
    },
    last_changed: '2026-12-22T11:18:00Z',
  },
  'sensor.ioniq_5_charging_status': {
    entity_id: 'sensor.ioniq_5_charging_status',
    state: 'disconnected',
    attributes: { friendly_name: 'IONIQ 5 Charging Status' },
    last_changed: '2026-12-22T07:20:00Z',
  },
  'sensor.ioniq_5_battery': {
    entity_id: 'sensor.ioniq_5_battery',
    state: '61',
    attributes: {
      friendly_name: 'IONIQ 5 Battery',
      unit_of_measurement: '%',
      device_class: 'battery',
    },
    last_changed: '2026-12-22T07:20:00Z',
  },
  'device_tracker.ioniq_5_location': {
    entity_id: 'device_tracker.ioniq_5_location',
    state: 'not_home',
    attributes: {
      friendly_name: 'IONIQ 5 Location',
      latitude: HOME_LAT + 0.0034,
      longitude: HOME_LON + 0.0028,
    },
    last_changed: '2026-12-22T08:15:00Z',
  },
  'sensor.home_electricity_rate': {
    entity_id: 'sensor.home_electricity_rate',
    state: '0.24',
    attributes: {
      friendly_name: 'Home Dynamic Electricity Rate',
      unit_of_measurement: '£/kWh',
    },
    last_changed: '2026-12-22T12:00:00Z',
  },
  'sensor.octopus_agile_current_rate': {
    entity_id: 'sensor.octopus_agile_current_rate',
    state: '0.185',
    attributes: {
      friendly_name: 'Agile Import Rate',
      unit_of_measurement: '£/kWh',
    },
    last_changed: '2026-12-22T12:00:00Z',
  },
};

export const DEFAULT_VEHICLES: VehicleProfile[] = [
  {
    id: 'veh-model-3',
    name: 'Model 3 Long Range',
    enabled: true,
    imageUrl: SEDAN_IMAGE,
    bodyStyle: 'sedan',
    batteryCapacityKwh: 75,
    chargingEfficiencyPct: 90,
    chargingStateEntity: 'sensor.model_3_charging_state',
    chargingTriggerStates: 'charging',
    batterySocEntity: 'sensor.model_3_battery_level',
    rangeEntity: 'sensor.model_3_range',
    deviceTrackerEntity: 'device_tracker.model_3_location',
    odometerEntity: 'sensor.model_3_odometer',
  },
  {
    id: 'veh-polestar-4',
    name: 'Polestar 4 Dual Motor',
    enabled: true,
    imageUrl: SUV_IMAGE,
    bodyStyle: 'suv',
    batteryCapacityKwh: 94,
    chargingEfficiencyPct: 89,
    chargingStateEntity: 'sensor.polestar_4_charge_status',
    chargingTriggerStates: 'charging',
    batterySocEntity: 'sensor.polestar_4_battery_soc',
    rangeEntity: 'sensor.polestar_4_range',
    deviceTrackerEntity: 'device_tracker.polestar_4_location',
    odometerEntity: 'sensor.polestar_4_odometer',
  },
];

export const DEFAULT_HOME_ZONE: HomeZoneConfig = {
  zoneEntityId: 'zone.home',
  label: 'Home',
  latitude: HOME_LAT,
  longitude: HOME_LON,
  radiusMeters: 120,
  detectionMode: 'hybrid',
  trackAwaySessions: true,
  awayPricePerKwh: 0.48,
  matchZoneNames: 'home, driveway, garage',
};

export const DEFAULT_TARIFFS: TariffConfig = {
  mode: 'schedule',
  currencySymbol: '£',
  currencyCode: 'GBP',
  dynamicPriceEntity: 'sensor.home_electricity_rate',
  fallbackPricePerKwh: 0.26,
  windows: [
    {
      id: 'tar-super-offpeak',
      name: 'Super Off-Peak',
      tier: 'super_off_peak',
      startTime: '23:30',
      endTime: '05:30',
      pricePerKwh: 0.075,
      dayPattern: 'all',
      customDays: [],
    },
    {
      id: 'tar-morning-offpeak',
      name: 'Off-Peak Morning',
      tier: 'off_peak',
      startTime: '05:30',
      endTime: '07:00',
      pricePerKwh: 0.16,
      dayPattern: 'all',
      customDays: [],
    },
    {
      id: 'tar-day-mid',
      name: 'Daytime Standard',
      tier: 'mid_peak',
      startTime: '07:00',
      endTime: '16:00',
      pricePerKwh: 0.24,
      dayPattern: 'weekdays',
      customDays: [],
    },
    {
      id: 'tar-evening-peak',
      name: 'Evening Peak',
      tier: 'peak',
      startTime: '16:00',
      endTime: '20:00',
      pricePerKwh: 0.39,
      dayPattern: 'weekdays',
      customDays: [],
    },
    {
      id: 'tar-late-mid',
      name: 'Evening Standard',
      tier: 'mid_peak',
      startTime: '20:00',
      endTime: '23:30',
      pricePerKwh: 0.21,
      dayPattern: 'weekdays',
      customDays: [],
    },
    {
      id: 'tar-weekend-day',
      name: 'Weekend Off-Peak',
      tier: 'off_peak',
      startTime: '07:00',
      endTime: '23:30',
      pricePerKwh: 0.15,
      dayPattern: 'weekends',
      customDays: [],
    },
  ],
};

export const DEFAULT_APP_CONFIG: AppConfig = {
  vehicles: DEFAULT_VEHICLES,
  homeZone: DEFAULT_HOME_ZONE,
  tariffs: DEFAULT_TARIFFS,
  panelTitle: 'EV Charging',
  panelIcon: 'mdi:car-electric',
  helperPrefix: 'ev_charge',
  useNativeHelpers: true,
};

function makeSeedSession(params: {
  id: string;
  vehicleId: string;
  vehicleName: string;
  startIso: string;
  endIso: string;
  startSoc: number;
  endSoc: number;
  kwhAdded: number;
  atHome: boolean;
  distance: number;
  endReason: string;
  entityId: string;
  tariffConfig: TariffConfig;
  homeZone: HomeZoneConfig;
}): ChargingSession {
  const { slices, totalCost, avgPricePerKwh, durationMinutes } = buildSessionTariffSlices(
    params.startIso,
    params.endIso,
    params.kwhAdded,
    params.tariffConfig,
    INITIAL_DEMO_ENTITIES,
    params.atHome,
    params.homeZone.awayPricePerKwh
  );

  return {
    id: params.id,
    vehicleId: params.vehicleId,
    vehicleName: params.vehicleName,
    startTime: params.startIso,
    endTime: params.endIso,
    startSoc: params.startSoc,
    endSoc: params.endSoc,
    kwhAdded: params.kwhAdded,
    totalCost,
    avgPricePerKwh,
    durationMinutes,
    atHome: params.atHome,
    homeDistanceMeters: params.distance,
    triggerState: 'charging',
    endReason: params.endReason,
    slices,
    events: [
      {
        timestamp: params.startIso,
        entityId: params.entityId,
        fromState: 'plugged_in',
        toState: 'charging',
        note: 'State matched trigger "charging" (power draw ignored)',
      },
      {
        timestamp: params.endIso,
        entityId: params.entityId,
        fromState: 'charging',
        toState: params.endReason.includes('complete') ? 'complete' : 'stopped',
        note: params.endReason,
      },
    ],
    source: 'demo',
  };
}

export function buildInitialSessions(
  tariffConfig: TariffConfig = DEFAULT_TARIFFS,
  homeZone: HomeZoneConfig = DEFAULT_HOME_ZONE
): ChargingSession[] {
  // Use dates near 2026-12-22 so "This Month" & "Recent" feel grounded
  const seeds = [
    {
      id: 'sess-101',
      vehicleId: 'veh-model-3',
      vehicleName: 'Model 3 Long Range',
      startIso: '2026-12-21T22:50:00',
      endIso: '2026-12-22T06:15:00',
      startSoc: 28,
      endSoc: 80,
      kwhAdded: 43.3,
      atHome: true,
      distance: 18,
      endReason: 'Status changed to "complete"',
      entityId: 'sensor.model_3_charging_state',
    },
    {
      id: 'sess-102',
      vehicleId: 'veh-polestar-4',
      vehicleName: 'Polestar 4 Dual Motor',
      startIso: '2026-12-20T23:45:00',
      endIso: '2026-12-21T05:10:00',
      startSoc: 34,
      endSoc: 72,
      kwhAdded: 40.1,
      atHome: true,
      distance: 21,
      endReason: 'Status changed to "stopped"',
      entityId: 'sensor.polestar_4_charge_status',
    },
    {
      id: 'sess-103',
      vehicleId: 'veh-model-3',
      vehicleName: 'Model 3 Long Range',
      startIso: '2026-12-19T14:20:00',
      endIso: '2026-12-19T17:10:00',
      startSoc: 41,
      endSoc: 68,
      kwhAdded: 22.5,
      atHome: true,
      distance: 16,
      endReason: 'Status changed to "stopped"',
      entityId: 'sensor.model_3_charging_state',
    },
    {
      id: 'sess-104',
      vehicleId: 'veh-polestar-4',
      vehicleName: 'Polestar 4 Dual Motor',
      startIso: '2026-12-17T13:15:00',
      endIso: '2026-12-17T14:02:00',
      startSoc: 22,
      endSoc: 78,
      kwhAdded: 52.6,
      atHome: false,
      distance: 4820,
      endReason: 'Status changed to "disconnected"',
      entityId: 'sensor.polestar_4_charge_status',
    },
    {
      id: 'sess-105',
      vehicleId: 'veh-model-3',
      vehicleName: 'Model 3 Long Range',
      startIso: '2026-12-15T23:10:00',
      endIso: '2026-12-16T05:45:00',
      startSoc: 19,
      endSoc: 80,
      kwhAdded: 50.8,
      atHome: true,
      distance: 19,
      endReason: 'Status changed to "complete"',
      entityId: 'sensor.model_3_charging_state',
    },
    {
      id: 'sess-106',
      vehicleId: 'veh-polestar-4',
      vehicleName: 'Polestar 4 Dual Motor',
      startIso: '2026-12-12T23:35:00',
      endIso: '2026-12-13T04:55:00',
      startSoc: 31,
      endSoc: 79,
      kwhAdded: 50.7,
      atHome: true,
      distance: 22,
      endReason: 'Status changed to "complete"',
      entityId: 'sensor.polestar_4_charge_status',
    },
    {
      id: 'sess-107',
      vehicleId: 'veh-model-3',
      vehicleName: 'Model 3 Long Range',
      startIso: '2026-12-09T17:40:00',
      endIso: '2026-12-09T19:30:00',
      startSoc: 52,
      endSoc: 70,
      kwhAdded: 15.0,
      atHome: true,
      distance: 17,
      endReason: 'Status changed to "stopped"',
      entityId: 'sensor.model_3_charging_state',
    },
    {
      id: 'sess-108',
      vehicleId: 'veh-model-3',
      vehicleName: 'Model 3 Long Range',
      startIso: '2026-12-05T23:30:00',
      endIso: '2026-12-06T05:25:00',
      startSoc: 24,
      endSoc: 85,
      kwhAdded: 50.8,
      atHome: true,
      distance: 15,
      endReason: 'Status changed to "complete"',
      entityId: 'sensor.model_3_charging_state',
    },
  ];

  return seeds.map((s) => makeSeedSession({ ...s, tariffConfig, homeZone }));
}
