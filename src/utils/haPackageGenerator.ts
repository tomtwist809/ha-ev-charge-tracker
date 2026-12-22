import JSZip from 'jszip';
import { AppConfig, NativeHelperDefinition } from '../types/ha';

export interface GeneratedFile {
  path: string;
  language: 'json' | 'python' | 'javascript' | 'markdown' | 'yaml';
  description: string;
  content: string;
}

export interface GeneratorOptions {
  /** Whether to pre-seed preview vehicles into const.py. Defaults to false so HA prompts the user. */
  includePreviewVehicles?: boolean;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'item'
  );
}

export function buildNativeHelpersList(config: AppConfig): NativeHelperDefinition[] {
  const p = slugify(config.helperPrefix || 'ev_charge');
  const helpers: NativeHelperDefinition[] = [
    {
      entityId: config.homeZone.zoneEntityId || 'zone.home',
      domain: 'template',
      name: 'Home Zone Reference',
      currentValue: `${config.homeZone.latitude.toFixed(5)}, ${config.homeZone.longitude.toFixed(5)}`,
      purpose: 'Reads Home coordinates directly from your existing Home Assistant zone',
      category: 'home',
    },
    {
      entityId: `input_number.${p}_home_radius_m`,
      domain: 'input_number',
      name: 'Home Geofence Radius',
      currentValue: `${config.homeZone.radiusMeters} m`,
      purpose: 'Optional live override for geofence radius inside Settings -> Helpers',
      category: 'home',
    },
    {
      entityId: `input_boolean.${p}_track_away_sessions`,
      domain: 'input_boolean',
      name: 'Track Away Sessions',
      currentValue: config.homeZone.trackAwaySessions ? 'on' : 'off',
      purpose: 'Toggle whether charging sessions outside Home are logged',
      category: 'home',
    },
    {
      entityId: `input_number.${p}_rate_away`,
      domain: 'input_number',
      name: 'Away Charging Rate',
      currentValue: `${config.tariffs.currencySymbol}${config.homeZone.awayPricePerKwh.toFixed(3)}/kWh`,
      purpose: 'Optional flat rate applied when charging outside the Home zone',
      category: 'home',
    },
  ];

  for (const w of config.tariffs.windows) {
    const ws = slugify(w.name);
    helpers.push(
      {
        entityId: `input_number.${p}_rate_${ws}`,
        domain: 'input_number',
        name: `${w.name} Price`,
        currentValue: `${config.tariffs.currencySymbol}${w.pricePerKwh.toFixed(3)}/kWh`,
        purpose: `Editable rate for ${w.name} (${w.startTime}–${w.endTime})`,
        category: 'tariff',
      },
      {
        entityId: `input_datetime.${p}_${ws}_start`,
        domain: 'input_datetime',
        name: `${w.name} Start`,
        currentValue: w.startTime,
        purpose: `Editable start time (${w.dayPattern})`,
        category: 'tariff',
      },
      {
        entityId: `input_datetime.${p}_${ws}_end`,
        domain: 'input_datetime',
        name: `${w.name} End`,
        currentValue: w.endTime,
        purpose: `Editable end time (${w.dayPattern})`,
        category: 'tariff',
      }
    );
  }

  helpers.push(
    {
      entityId: `binary_sensor.${p}_<car>_charging`,
      domain: 'template',
      name: 'Per-Car State Charging',
      currentValue: 'state == "charging"',
      purpose: 'Created dynamically once you add a car name in the sidebar panel (ignores kW draw)',
      category: 'vehicle',
    },
    {
      entityId: `binary_sensor.${p}_<car>_at_home`,
      domain: 'template',
      name: 'Per-Car At Home',
      currentValue: `within ${config.homeZone.radiusMeters} m`,
      purpose: 'Created and removed dynamically with each car you add or delete',
      category: 'home',
    }
  );

  return helpers;
}

export function generateIntegrationFiles(
  config: AppConfig,
  options: GeneratorOptions = {}
): GeneratedFile[] {
  const { includePreviewVehicles = false } = options;
  const p = slugify(config.helperPrefix || 'ev_charge');
  const panelPath = 'ev-charge-tracker';
  const panelTitle = config.panelTitle || 'EV Charging';
  const panelIcon = config.panelIcon || 'mdi:car-electric';
  const version = '1.3.0';

  const pyBool = (b: boolean) => (b ? 'True' : 'False');
  const vehiclesSource = includePreviewVehicles ? config.vehicles : [];

  const safeVehiclesPy = JSON.stringify(
    vehiclesSource.map((v) => ({
      id: v.id,
      name: v.name,
      enabled: v.enabled,
      body_style: v.bodyStyle || 'sedan',
      image_url: '',
      battery_capacity_kwh: v.batteryCapacityKwh,
      charging_efficiency_pct: v.chargingEfficiencyPct,
      charging_state_entity: v.chargingStateEntity,
      charging_trigger_states: v.chargingTriggerStates
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
      battery_soc_entity: v.batterySocEntity,
      range_entity: v.rangeEntity,
      device_tracker_entity: v.deviceTrackerEntity,
      odometer_entity: v.odometerEntity,
    })),
    null,
    4
  )
    .replace(/\btrue\b/g, 'True')
    .replace(/\bfalse\b/g, 'False')
    .replace(/\bnull\b/g, 'None');

  const safeWindowsPy = JSON.stringify(
    config.tariffs.windows.map((w) => ({
      id: w.id,
      name: w.name,
      slug: slugify(w.name),
      start_time: w.startTime,
      end_time: w.endTime,
      price_per_kwh: w.pricePerKwh,
      day_pattern: w.dayPattern,
      custom_days: w.customDays,
    })),
    null,
    4
  )
    .replace(/\btrue\b/g, 'True')
    .replace(/\bfalse\b/g, 'False')
    .replace(/\bnull\b/g, 'None');

  const safeMatchNames = config.homeZone.matchZoneNames
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const manifestJson = JSON.stringify(
    {
      domain: 'ev_charge_tracker',
      name: 'EV Charge Tracker',
      codeowners: [],
      config_flow: true,
      dependencies: ['frontend', 'http', 'panel_custom', 'websocket_api'],
      documentation: 'https://www.home-assistant.io/integrations/',
      integration_type: 'service',
      iot_class: 'local_push',
      requirements: [],
      version,
    },
    null,
    2
  );

  const constPy = `"""Constants and defaults for the EV Charge Tracker custom component."""
from __future__ import annotations

DOMAIN = "ev_charge_tracker"
PANEL_URL_PATH = ${JSON.stringify(panelPath)}
PANEL_TITLE = ${JSON.stringify(panelTitle)}
PANEL_ICON = ${JSON.stringify(panelIcon)}
STATIC_URL_PATH = "/ev_charge_tracker_static"
VERSION = ${JSON.stringify(version)}

HELPER_PREFIX = ${JSON.stringify(p)}
STORAGE_KEY = f"{DOMAIN}.data"
STORAGE_VERSION = 1

DEFAULT_HOME_ZONE = {
    "zone_entity_id": ${JSON.stringify(config.homeZone.zoneEntityId)},
    "label": ${JSON.stringify(config.homeZone.label)},
    "latitude": ${config.homeZone.latitude},
    "longitude": ${config.homeZone.longitude},
    "radius_meters": ${config.homeZone.radiusMeters},
    "detection_mode": ${JSON.stringify(config.homeZone.detectionMode)},
    "track_away_sessions": ${pyBool(config.homeZone.trackAwaySessions)},
    "away_price_per_kwh": ${config.homeZone.awayPricePerKwh},
    "match_zone_names": ${JSON.stringify(safeMatchNames)},
}

DEFAULT_TARIFFS = {
    "mode": ${JSON.stringify(config.tariffs.mode)},
    "currency_symbol": ${JSON.stringify(config.tariffs.currencySymbol)},
    "currency_code": ${JSON.stringify(config.tariffs.currencyCode)},
    "dynamic_price_entity": ${JSON.stringify(config.tariffs.dynamicPriceEntity)},
    "fallback_price_per_kwh": ${config.tariffs.fallbackPricePerKwh},
    "windows": ${safeWindowsPy},
}

DEFAULT_VEHICLES = ${safeVehiclesPy}
`;

  const initPy = `"""EV Charge Tracker custom component with dynamic vehicles & interactive side panel."""
from __future__ import annotations

from pathlib import Path
import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN, PANEL_ICON, PANEL_TITLE, PANEL_URL_PATH, STATIC_URL_PATH, VERSION
from .coordinator import EVChargeCoordinator

PLATFORMS: list[Platform] = [Platform.SENSOR, Platform.BINARY_SENSOR]


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up EV Charge Tracker from a config entry."""
    coordinator = EVChargeCoordinator(hass, entry)
    await coordinator.async_setup()

    hass.data.setdefault(DOMAIN, {})
    hass.data[DOMAIN][entry.entry_id] = coordinator

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    _register_websocket_commands(hass)

    www_dir = Path(__file__).parent / "www"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL_PATH, str(www_dir), cache_headers=False)]
    )

    if PANEL_URL_PATH not in hass.data.get("frontend_panels", {}):
        await panel_custom.async_register_panel(
            hass=hass,
            frontend_url_path=PANEL_URL_PATH,
            webcomponent_name="ev-charge-tracker-panel",
            sidebar_title=entry.data.get("panel_title", PANEL_TITLE),
            sidebar_icon=entry.data.get("panel_icon", PANEL_ICON),
            module_url=f"{STATIC_URL_PATH}/ev-charge-panel.js?v={VERSION}",
            config={"entry_id": entry.entry_id},
            require_admin=False,
        )

    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry and remove the sidebar panel."""
    coordinator: EVChargeCoordinator = hass.data[DOMAIN][entry.entry_id]
    coordinator.async_unload()

    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        hass.data[DOMAIN].pop(entry.entry_id)
        if not hass.data[DOMAIN]:
            frontend.async_remove_panel(hass, PANEL_URL_PATH)
    return unload_ok


def _get_first_coordinator(hass: HomeAssistant) -> EVChargeCoordinator | None:
    entries = hass.data.get(DOMAIN, {})
    return next(iter(entries.values()), None)


def _register_websocket_commands(hass: HomeAssistant) -> None:
    if hass.data.get(f"{DOMAIN}_ws_registered"):
        return
    hass.data[f"{DOMAIN}_ws_registered"] = True

    @websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/get_state"})
    @callback
    def ws_get_state(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        connection.send_result(msg["id"], coord.get_panel_payload())

    @websocket_api.websocket_command(
        {
            vol.Required("type"): f"{DOMAIN}/add_vehicle",
            vol.Required("vehicle"): dict,
        }
    )
    @websocket_api.async_response
    async def ws_add_vehicle(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        await coord.async_add_vehicle(msg["vehicle"])
        connection.send_result(msg["id"], coord.get_panel_payload())

    @websocket_api.websocket_command(
        {
            vol.Required("type"): f"{DOMAIN}/update_vehicle",
            vol.Required("vehicle"): dict,
        }
    )
    @websocket_api.async_response
    async def ws_update_vehicle(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        await coord.async_update_vehicle(msg["vehicle"])
        connection.send_result(msg["id"], coord.get_panel_payload())

    @websocket_api.websocket_command(
        {
            vol.Required("type"): f"{DOMAIN}/remove_vehicle",
            vol.Required("vehicle_id"): str,
        }
    )
    @websocket_api.async_response
    async def ws_remove_vehicle(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        await coord.async_remove_vehicle(msg["vehicle_id"])
        connection.send_result(msg["id"], coord.get_panel_payload())

    @websocket_api.websocket_command(
        {
            vol.Required("type"): f"{DOMAIN}/save_config",
            vol.Optional("vehicles"): list,
            vol.Optional("home_zone"): dict,
            vol.Optional("tariffs"): dict,
        }
    )
    @websocket_api.async_response
    async def ws_save_config(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        await coord.async_update_config(
            vehicles=msg.get("vehicles"),
            home_zone=msg.get("home_zone"),
            tariffs=msg.get("tariffs"),
        )
        connection.send_result(msg["id"], coord.get_panel_payload())

    @websocket_api.websocket_command(
        {
            vol.Required("type"): f"{DOMAIN}/delete_session",
            vol.Required("session_id"): str,
        }
    )
    @websocket_api.async_response
    async def ws_delete_session(hass, connection, msg):
        coord = _get_first_coordinator(hass)
        if not coord:
            connection.send_error(msg["id"], "not_ready", "Integration not initialized")
            return
        await coord.async_delete_session(msg["session_id"])
        connection.send_result(msg["id"], coord.get_panel_payload())

    websocket_api.async_register_command(hass, ws_get_state)
    websocket_api.async_register_command(hass, ws_add_vehicle)
    websocket_api.async_register_command(hass, ws_update_vehicle)
    websocket_api.async_register_command(hass, ws_remove_vehicle)
    websocket_api.async_register_command(hass, ws_save_config)
    websocket_api.async_register_command(hass, ws_delete_session)
`;

  const coordinatorPy = `"""State-based EV charging session engine with dynamic vehicles & TOU splitting."""
from __future__ import annotations

from datetime import datetime, timedelta
import logging
import math
import re
import uuid
from typing import Any, Callable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .const import (
    DEFAULT_HOME_ZONE,
    DEFAULT_TARIFFS,
    DEFAULT_VEHICLES,
    DOMAIN,
    HELPER_PREFIX,
    STORAGE_KEY,
    STORAGE_VERSION,
)

_LOGGER = logging.getLogger(__name__)


def slugify_id(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_")[:32] or "car"


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


def hhmm_to_minutes(hhmm: str) -> int:
    parts = str(hhmm)[:5].split(":")
    if len(parts) != 2:
        return 0
    return int(parts[0]) * 60 + int(parts[1])


def window_matches(
    now: datetime,
    start_hhmm: str,
    end_hhmm: str,
    day_pattern: str,
    custom_days: list[int],
) -> bool:
    dow = now.weekday()
    is_weekend = dow >= 5
    if day_pattern == "weekdays" and is_weekend:
        return False
    if day_pattern == "weekends" and not is_weekend:
        return False
    if day_pattern == "custom":
        js_day = (dow + 1) % 7
        if js_day not in custom_days:
            return False

    minute = now.hour * 60 + now.minute
    start = hhmm_to_minutes(start_hhmm)
    end = hhmm_to_minutes(end_hhmm)
    if start == end:
        return True
    if start < end:
        return start <= minute < end
    return minute >= start or minute < end


class EVChargeCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Coordinates dynamic vehicles, state-only sessions, Home geofence, and TOU slices."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            update_interval=timedelta(minutes=1),
        )
        self.entry = entry
        self._store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._unsubs: list[Any] = []
        self._add_binary_sensors_cb: Callable[[list[Any]], None] | None = None
        self._registered_vehicle_ids: set[str] = set()

        initial_vehicles = list(entry.data.get("vehicles", DEFAULT_VEHICLES))
        self.vehicles: list[dict[str, Any]] = initial_vehicles
        self.home_zone: dict[str, Any] = dict(DEFAULT_HOME_ZONE)
        self.tariffs: dict[str, Any] = dict(DEFAULT_TARIFFS)
        self.active_sessions: dict[str, dict[str, Any]] = {}
        self.sessions: list[dict[str, Any]] = []

    def register_binary_sensor_adder(self, adder: Callable[[list[Any]], None]) -> None:
        self._add_binary_sensors_cb = adder

    def mark_vehicle_entities_registered(self, vehicle_id: str) -> None:
        self._registered_vehicle_ids.add(vehicle_id)

    async def async_setup(self) -> None:
        stored = await self._store.async_load()
        if stored:
            self.vehicles = stored.get("vehicles", self.vehicles)
            self.home_zone = stored.get("home_zone", self.home_zone)
            self.tariffs = stored.get("tariffs", self.tariffs)
            self.active_sessions = stored.get("active_sessions", {})
            self.sessions = stored.get("sessions", [])

        self._resubscribe()
        await self.async_refresh()

    def _resubscribe(self) -> None:
        self.async_unload()
        watched = [
            v["charging_state_entity"]
            for v in self.vehicles
            if v.get("enabled", True) and v.get("charging_state_entity")
        ]
        if watched:
            self._unsubs.append(
                async_track_state_change_event(
                    self.hass, watched, self._handle_state_change
                )
            )

    def async_unload(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()

    def _normalize_vehicle(self, raw: dict[str, Any]) -> dict[str, Any]:
        name = str(raw.get("name", "")).strip() or "My EV"
        vid = str(raw.get("id", "")).strip() or f"{slugify_id(name)}_{str(uuid.uuid4())[:4]}"
        raw_triggers = raw.get("charging_trigger_states", ["charging"])
        if isinstance(raw_triggers, str):
            triggers = [s.strip().lower() for s in raw_triggers.split(",") if s.strip()]
        else:
            triggers = [str(s).strip().lower() for s in raw_triggers if str(s).strip()]
        if not triggers:
            triggers = ["charging"]

        body_style = str(raw.get("body_style", "sedan")).lower()
        if body_style not in ("sedan", "hatchback", "suv"):
            body_style = "sedan"

        return {
            "id": vid,
            "name": name,
            "enabled": bool(raw.get("enabled", True)),
            "body_style": body_style,
            "image_url": str(raw.get("image_url", "")).strip(),
            "battery_capacity_kwh": float(raw.get("battery_capacity_kwh", 75.0)),
            "charging_efficiency_pct": float(raw.get("charging_efficiency_pct", 90.0)),
            "charging_state_entity": str(raw.get("charging_state_entity", "")).strip(),
            "charging_trigger_states": triggers,
            "battery_soc_entity": str(raw.get("battery_soc_entity", "")).strip(),
            "range_entity": str(raw.get("range_entity", "")).strip(),
            "device_tracker_entity": str(raw.get("device_tracker_entity", "")).strip(),
            "odometer_entity": str(raw.get("odometer_entity", "")).strip(),
        }

    async def async_add_vehicle(self, raw_vehicle: dict[str, Any]) -> None:
        vehicle = self._normalize_vehicle(raw_vehicle)
        self.vehicles.append(vehicle)
        self._resubscribe()

        if self._add_binary_sensors_cb and vehicle["id"] not in self._registered_vehicle_ids:
            from .binary_sensor import EVAtHomeBinarySensor, EVChargingBinarySensor

            self._add_binary_sensors_cb(
                [
                    EVChargingBinarySensor(self, vehicle),
                    EVAtHomeBinarySensor(self, vehicle),
                ]
            )
            self._registered_vehicle_ids.add(vehicle["id"])

        await self._async_save()
        self.async_set_updated_data(self.get_panel_payload())

    async def async_update_vehicle(self, raw_vehicle: dict[str, Any]) -> None:
        vid = str(raw_vehicle.get("id", "")).strip()
        if not vid:
            return
        updated = self._normalize_vehicle(raw_vehicle)
        self.vehicles = [updated if v["id"] == vid else v for v in self.vehicles]
        self._resubscribe()
        await self._async_save()
        self.async_set_updated_data(self.get_panel_payload())

    async def async_remove_vehicle(self, vehicle_id: str) -> None:
        self.vehicles = [v for v in self.vehicles if v["id"] != vehicle_id]
        self.active_sessions.pop(vehicle_id, None)
        self._registered_vehicle_ids.discard(vehicle_id)

        ent_reg = er.async_get(self.hass)
        for suffix in ("charging", "at_home"):
            unique_id = f"{HELPER_PREFIX}_{vehicle_id}_{suffix}"
            entity_id = ent_reg.async_get_entity_id("binary_sensor", DOMAIN, unique_id)
            if entity_id:
                ent_reg.async_remove(entity_id)

        self._resubscribe()
        await self._async_save()
        self.async_set_updated_data(self.get_panel_payload())

    def _helper_float(self, entity_id: str, fallback: float) -> float:
        if not entity_id:
            return fallback
        state_obj = self.hass.states.get(entity_id)
        if not state_obj:
            return fallback
        try:
            return float(state_obj.state)
        except (TypeError, ValueError):
            return fallback

    def _helper_str(self, entity_id: str, fallback: str) -> str:
        if not entity_id:
            return fallback
        state_obj = self.hass.states.get(entity_id)
        if not state_obj or state_obj.state in ("unknown", "unavailable"):
            return fallback
        return str(state_obj.state)

    def _helper_bool(self, entity_id: str, fallback: bool) -> bool:
        if not entity_id:
            return fallback
        state_obj = self.hass.states.get(entity_id)
        if not state_obj:
            return fallback
        return state_obj.state == "on"

    def _get_effective_home(self) -> dict[str, Any]:
        zone_id = self.home_zone.get("zone_entity_id", "zone.home")
        zone_obj = self.hass.states.get(zone_id)
        lat = float(self.home_zone.get("latitude", 0.0))
        lon = float(self.home_zone.get("longitude", 0.0))
        if zone_obj:
            lat = float(zone_obj.attributes.get("latitude", lat))
            lon = float(zone_obj.attributes.get("longitude", lon))
        radius = self._helper_float(
            f"input_number.{HELPER_PREFIX}_home_radius_m",
            float(self.home_zone.get("radius_meters", 120)),
        )
        away_rate = self._helper_float(
            f"input_number.{HELPER_PREFIX}_rate_away",
            float(self.home_zone.get("away_price_per_kwh", 0.45)),
        )
        track_away = self._helper_bool(
            f"input_boolean.{HELPER_PREFIX}_track_away_sessions",
            bool(self.home_zone.get("track_away_sessions", True)),
        )
        return {
            **self.home_zone,
            "latitude": lat,
            "longitude": lon,
            "radius_meters": radius,
            "away_price_per_kwh": away_rate,
            "track_away_sessions": track_away,
        }

    def check_vehicle_home(self, vehicle: dict[str, Any]) -> tuple[bool, int]:
        home = self._get_effective_home()
        tracker_id = vehicle.get("device_tracker_entity")
        tracker = self.hass.states.get(tracker_id) if tracker_id else None
        if not tracker:
            return False, 99999

        state_name = tracker.state.strip().lower()
        match_names = {n.strip().lower() for n in home.get("match_zone_names", ["home"])}
        match_names.add("home")
        if home.get("label"):
            match_names.add(str(home["label"]).strip().lower())
        name_ok = state_name in match_names

        lat = tracker.attributes.get("latitude")
        lon = tracker.attributes.get("longitude")
        has_coords = isinstance(lat, (int, float)) and isinstance(lon, (int, float))
        dist = (
            haversine_meters(home["latitude"], home["longitude"], float(lat), float(lon))
            if has_coords
            else (0 if name_ok else int(home["radius_meters"]) + 1000)
        )
        radius_ok = has_coords and dist <= home["radius_meters"]

        mode = home.get("detection_mode", "hybrid")
        if mode == "zone_name":
            return name_ok, dist
        if mode == "radius":
            return radius_ok, dist
        return (name_ok or radius_ok), dist

    def _is_charging_state(self, vehicle: dict[str, Any], raw_state: str | None) -> bool:
        if not raw_state:
            return False
        triggers = [
            s.strip().lower() for s in vehicle.get("charging_trigger_states", ["charging"])
        ]
        return raw_state.strip().lower() in triggers

    def resolve_tariff(self, now: datetime, at_home: bool) -> dict[str, Any]:
        home = self._get_effective_home()
        if not at_home:
            return {
                "id": "away",
                "name": "Away / Public Rate",
                "price_per_kwh": home["away_price_per_kwh"],
            }

        if self.tariffs.get("mode") == "sensor":
            entity_id = self.tariffs.get("dynamic_price_entity")
            if entity_id:
                price = self._helper_float(entity_id, -1.0)
                if price >= 0:
                    return {
                        "id": "sensor",
                        "name": entity_id,
                        "price_per_kwh": price,
                    }

        for w in self.tariffs.get("windows", []):
            ws = w.get("slug") or slugify_id(w.get("name", w["id"]))
            start = self._helper_str(f"input_datetime.{HELPER_PREFIX}_{ws}_start", w["start_time"])
            end = self._helper_str(f"input_datetime.{HELPER_PREFIX}_{ws}_end", w["end_time"])
            if window_matches(now, start, end, w.get("day_pattern", "all"), w.get("custom_days", [])):
                rate = self._helper_float(
                    f"input_number.{HELPER_PREFIX}_rate_{ws}",
                    float(w["price_per_kwh"]),
                )
                return {
                    "id": w["id"],
                    "name": w["name"],
                    "price_per_kwh": rate,
                }

        return {
            "id": "fallback",
            "name": "Fallback Rate",
            "price_per_kwh": float(self.tariffs.get("fallback_price_per_kwh", 0.25)),
        }

    def _split_session_cost(
        self, start_dt: datetime, end_dt: datetime, total_kwh: float, at_home: bool
    ) -> tuple[list[dict[str, Any]], float, float]:
        total_min = max(1, round((end_dt - start_dt).total_seconds() / 60))
        kwh_per_min = total_kwh / total_min
        slices: list[dict[str, Any]] = []

        for m in range(total_min):
            t = start_dt + timedelta(minutes=m)
            t_end = t + timedelta(minutes=1)
            band = self.resolve_tariff(t, at_home)
            chunk_cost = kwh_per_min * band["price_per_kwh"]

            if slices and slices[-1]["tariff_id"] == band["id"] and abs(slices[-1]["price_per_kwh"] - band["price_per_kwh"]) < 1e-4:
                slices[-1]["end_time"] = t_end.isoformat()
                slices[-1]["minutes"] += 1
                slices[-1]["kwh_added"] += kwh_per_min
                slices[-1]["cost"] += chunk_cost
            else:
                slices.append(
                    {
                        "tariff_id": band["id"],
                        "tariff_name": band["name"],
                        "start_time": t.isoformat(),
                        "end_time": t_end.isoformat(),
                        "minutes": 1,
                        "kwh_added": kwh_per_min,
                        "price_per_kwh": band["price_per_kwh"],
                        "cost": chunk_cost,
                    }
                )

        for s in slices:
            s["kwh_added"] = round(s["kwh_added"], 2)
            s["cost"] = round(s["cost"], 3)

        total_cost = round(sum(s["cost"] for s in slices), 2)
        avg_rate = round(total_cost / total_kwh, 3) if total_kwh > 0 else 0.0
        return slices, total_cost, avg_rate

    def _get_soc(self, vehicle: dict[str, Any]) -> float | None:
        soc_entity = vehicle.get("battery_soc_entity", "")
        if not soc_entity:
            return None
        state_obj = self.hass.states.get(soc_entity)
        if not state_obj:
            return None
        try:
            return float(state_obj.state)
        except (TypeError, ValueError):
            return None

    def _get_entity_picture(self, vehicle: dict[str, Any]) -> str:
        if vehicle.get("image_url"):
            return str(vehicle["image_url"])
        for key in ("device_tracker_entity", "battery_soc_entity", "charging_state_entity"):
            eid = vehicle.get(key)
            if not eid:
                continue
            state_obj = self.hass.states.get(eid)
            if state_obj and state_obj.attributes.get("entity_picture"):
                return str(state_obj.attributes["entity_picture"])
        return ""

    @callback
    def _handle_state_change(self, event: Event) -> None:
        entity_id = event.data.get("entity_id")
        new_obj = event.data.get("new_state")
        old_obj = event.data.get("old_state")
        if not new_obj:
            return

        new_val = new_obj.state
        old_val = old_obj.state if old_obj else "unknown"
        now = dt_util.now()

        for v in self.vehicles:
            if not v.get("enabled", True) or v.get("charging_state_entity") != entity_id:
                continue

            vid = v["id"]
            was_active = vid in self.active_sessions
            is_charging = self._is_charging_state(v, new_val)

            if is_charging and not was_active:
                at_home, dist = self.check_vehicle_home(v)
                home_cfg = self._get_effective_home()
                if not at_home and not home_cfg["track_away_sessions"]:
                    return
                start_soc = self._get_soc(v)
                self.active_sessions[vid] = {
                    "id": str(uuid.uuid4())[:8],
                    "vehicle_id": vid,
                    "vehicle_name": v["name"],
                    "start_time": now.isoformat(),
                    "start_soc": start_soc if start_soc is not None else 0.0,
                    "at_home": at_home,
                    "home_distance_meters": dist,
                    "trigger_state": new_val,
                    "events": [
                        {
                            "timestamp": now.isoformat(),
                            "from_state": old_val,
                            "to_state": new_val,
                            "note": f'Matched trigger "{new_val}" (no energy draw check)',
                        }
                    ],
                }
                self.hass.async_create_task(self._async_save())
                self.async_set_updated_data(self.get_panel_payload())

            elif not is_charging and was_active:
                active = self.active_sessions.pop(vid)
                start_dt = dt_util.parse_datetime(active["start_time"]) or now
                raw_end_soc = self._get_soc(v)
                end_soc = max(active["start_soc"], raw_end_soc if raw_end_soc is not None else active["start_soc"])
                cap = float(v.get("battery_capacity_kwh", 75.0))
                eff = max(0.5, float(v.get("charging_efficiency_pct", 90.0)) / 100.0)
                kwh = round(((end_soc - active["start_soc"]) / 100.0) * cap / eff, 2)
                slices, total_cost, avg_rate = self._split_session_cost(
                    start_dt, now, kwh, active["at_home"]
                )
                duration_min = max(1, round((now - start_dt).total_seconds() / 60))

                completed = {
                    **active,
                    "end_time": now.isoformat(),
                    "end_soc": end_soc,
                    "kwh_added": kwh,
                    "total_cost": total_cost,
                    "avg_price_per_kwh": avg_rate,
                    "duration_minutes": duration_min,
                    "end_reason": f'Status changed to "{new_val}"',
                    "slices": slices,
                    "events": [
                        *active["events"],
                        {
                            "timestamp": now.isoformat(),
                            "from_state": old_val,
                            "to_state": new_val,
                            "note": f'Stopped on state "{new_val}"',
                        },
                    ],
                }
                self.sessions.insert(0, completed)
                self.sessions = self.sessions[:500]
                self.hass.async_create_task(self._async_save())
                self.async_set_updated_data(self.get_panel_payload())

    async def async_update_config(
        self,
        vehicles: list[dict[str, Any]] | None = None,
        home_zone: dict[str, Any] | None = None,
        tariffs: dict[str, Any] | None = None,
    ) -> None:
        if vehicles is not None:
            self.vehicles = [self._normalize_vehicle(v) for v in vehicles]
        if home_zone is not None:
            self.home_zone = {**self.home_zone, **home_zone}
        if tariffs is not None:
            windows = []
            for w in tariffs.get("windows", []):
                windows.append(
                    {
                        **w,
                        "id": w.get("id") or f"win_{str(uuid.uuid4())[:6]}",
                        "slug": slugify_id(w.get("name", "rate")),
                        "price_per_kwh": float(w.get("price_per_kwh", 0.0)),
                    }
                )
            self.tariffs = {
                **self.tariffs,
                **tariffs,
                "windows": windows,
            }
        self._resubscribe()
        await self._async_save()
        self.async_set_updated_data(self.get_panel_payload())

    async def async_delete_session(self, session_id: str) -> None:
        self.sessions = [s for s in self.sessions if s.get("id") != session_id]
        await self._async_save()
        self.async_set_updated_data(self.get_panel_payload())

    async def _async_save(self) -> None:
        await self._store.async_save(
            {
                "vehicles": self.vehicles,
                "home_zone": self.home_zone,
                "tariffs": self.tariffs,
                "active_sessions": self.active_sessions,
                "sessions": self.sessions,
            }
        )

    def get_panel_payload(self) -> dict[str, Any]:
        now = dt_util.now()
        current_band = self.resolve_tariff(now, True)
        month_prefix = now.strftime("%Y-%m")
        monthly = [
            s for s in self.sessions if str(s.get("start_time", "")).startswith(month_prefix)
        ]

        vehicle_states = []
        for v in self.vehicles:
            raw_state = self._helper_str(v.get("charging_state_entity", ""), "unknown")
            at_home, dist = self.check_vehicle_home(v)
            soc = self._get_soc(v)
            vehicle_states.append(
                {
                    **v,
                    "current_state": raw_state,
                    "is_charging": self._is_charging_state(v, raw_state),
                    "soc": soc,
                    "resolved_image": self._get_entity_picture(v),
                    "at_home": at_home,
                    "distance_meters": dist,
                }
            )

        return {
            "currency": self.tariffs.get("currency_symbol", "£"),
            "currency_code": self.tariffs.get("currency_code", "GBP"),
            "current_tariff": current_band,
            "monthly_cost": round(sum(s.get("total_cost", 0) for s in monthly), 2),
            "monthly_kwh": round(sum(s.get("kwh_added", 0) for s in monthly), 2),
            "monthly_sessions": len(monthly),
            "vehicles": vehicle_states,
            "home_zone": self._get_effective_home(),
            "tariffs": self.tariffs,
            "active_sessions": self.active_sessions,
            "sessions": self.sessions[:250],
        }

    async def _async_update_data(self) -> dict[str, Any]:
        return self.get_panel_payload()
`;

  const configFlowPy = `"""UI config flow for EV Charge Tracker — prompts for your car name(s)."""
from __future__ import annotations

import uuid
import voluptuous as vol
from homeassistant import config_entries

from .const import DOMAIN, PANEL_ICON, PANEL_TITLE
from .coordinator import slugify_id


class EVChargeTrackerConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Setup flow prompting for panel title and optional first car name."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")

        if user_input is not None:
            vehicles = []
            car_name = str(user_input.get("first_car_name", "")).strip()
            if car_name:
                vehicles.append(
                    {
                        "id": f"{slugify_id(car_name)}_{str(uuid.uuid4())[:4]}",
                        "name": car_name,
                        "enabled": True,
                        "body_style": "sedan",
                        "image_url": "",
                        "battery_capacity_kwh": 75.0,
                        "charging_efficiency_pct": 90.0,
                        "charging_state_entity": "",
                        "charging_trigger_states": ["charging"],
                        "battery_soc_entity": "",
                        "range_entity": "",
                        "device_tracker_entity": "",
                        "odometer_entity": "",
                    }
                )
            return self.async_create_entry(
                title=user_input["panel_title"],
                data={
                    "panel_title": user_input["panel_title"],
                    "panel_icon": user_input["panel_icon"],
                    "vehicles": vehicles,
                },
            )

        schema = vol.Schema(
            {
                vol.Required("panel_title", default=PANEL_TITLE): str,
                vol.Required("panel_icon", default=PANEL_ICON): str,
                vol.Optional("first_car_name", default=""): str,
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema)
`;

  const sensorPy = `"""Native sensor entities for EV Charge Tracker."""
from __future__ import annotations

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, HELPER_PREFIX
from .coordinator import EVChargeCoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: EVChargeCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        [
            EVCurrentRateSensor(coordinator),
            EVMonthlyCostSensor(coordinator),
            EVMonthlyEnergySensor(coordinator),
        ]
    )


class EVCurrentRateSensor(CoordinatorEntity[EVChargeCoordinator], SensorEntity):
    _attr_name = "EV Active Tariff Rate"
    _attr_unique_id = f"{HELPER_PREFIX}_active_rate"

    @property
    def native_value(self):
        return self.coordinator.data.get("current_tariff", {}).get("price_per_kwh")

    @property
    def native_unit_of_measurement(self):
        return f"{self.coordinator.data.get('currency', '£')}/kWh"

    @property
    def extra_state_attributes(self):
        t = self.coordinator.data.get("current_tariff", {})
        return {"tariff_name": t.get("name")}


class EVMonthlyCostSensor(CoordinatorEntity[EVChargeCoordinator], SensorEntity):
    _attr_name = "EV Monthly Charging Cost"
    _attr_unique_id = f"{HELPER_PREFIX}_monthly_cost"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_state_class = SensorStateClass.TOTAL

    @property
    def native_value(self):
        return self.coordinator.data.get("monthly_cost", 0.0)

    @property
    def native_unit_of_measurement(self):
        return self.coordinator.data.get("currency_code", "GBP")


class EVMonthlyEnergySensor(CoordinatorEntity[EVChargeCoordinator], SensorEntity):
    _attr_name = "EV Monthly Charging Energy"
    _attr_unique_id = f"{HELPER_PREFIX}_monthly_kwh"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_state_class = SensorStateClass.TOTAL
    _attr_native_unit_of_measurement = "kWh"

    @property
    def native_value(self):
        return self.coordinator.data.get("monthly_kwh", 0.0)
`;

  const binarySensorPy = `"""Dynamic state-verified charging & home presence binary sensors."""
from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, HELPER_PREFIX
from .coordinator import EVChargeCoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: EVChargeCoordinator = hass.data[DOMAIN][entry.entry_id]
    coordinator.register_binary_sensor_adder(async_add_entities)

    entities: list[BinarySensorEntity] = []
    for v in coordinator.vehicles:
        entities.append(EVChargingBinarySensor(coordinator, v))
        entities.append(EVAtHomeBinarySensor(coordinator, v))
        coordinator.mark_vehicle_entities_registered(v["id"])

    if entities:
        async_add_entities(entities)


class EVChargingBinarySensor(CoordinatorEntity[EVChargeCoordinator], BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.BATTERY_CHARGING

    def __init__(self, coordinator: EVChargeCoordinator, vehicle: dict) -> None:
        super().__init__(coordinator)
        self._vehicle_id = vehicle["id"]
        self._attr_unique_id = f"{HELPER_PREFIX}_{vehicle['id']}_charging"

    def _get_vehicle(self) -> dict:
        return next(
            (v for v in self.coordinator.vehicles if v["id"] == self._vehicle_id),
            {"name": "Vehicle", "charging_state_entity": "", "charging_trigger_states": ["charging"]},
        )

    @property
    def name(self) -> str:
        return f"{self._get_vehicle()['name']} State Charging"

    @property
    def is_on(self) -> bool:
        return self._vehicle_id in self.coordinator.active_sessions

    @property
    def extra_state_attributes(self):
        v = self._get_vehicle()
        return {
            "source_entity": v.get("charging_state_entity"),
            "trigger_states": v.get("charging_trigger_states"),
            "detection_mode": "state_only",
        }


class EVAtHomeBinarySensor(CoordinatorEntity[EVChargeCoordinator], BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.PRESENCE

    def __init__(self, coordinator: EVChargeCoordinator, vehicle: dict) -> None:
        super().__init__(coordinator)
        self._vehicle_id = vehicle["id"]
        self._attr_unique_id = f"{HELPER_PREFIX}_{vehicle['id']}_at_home"

    def _get_vehicle(self) -> dict:
        return next(
            (v for v in self.coordinator.vehicles if v["id"] == self._vehicle_id),
            {"name": "Vehicle", "device_tracker_entity": ""},
        )

    @property
    def name(self) -> str:
        return f"{self._get_vehicle()['name']} At Home"

    @property
    def is_on(self) -> bool:
        at_home, _ = self.coordinator.check_vehicle_home(self._get_vehicle())
        return at_home

    @property
    def extra_state_attributes(self):
        _, dist = self.coordinator.check_vehicle_home(self._get_vehicle())
        return {"distance_meters": dist}
`;

  const panelJs = `/* EV Charge Tracker v${version} — Tidy Sidebar Panel with Car Pictures, Battery Prompts & Sessions Graph */
const CURRENCIES = [
  { code: 'GBP', symbol: '£' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'CAD', symbol: 'CA$' },
  { code: 'AUD', symbol: 'A$' },
  { code: 'NOK', symbol: 'kr' },
];

function carSilhouetteSvg(style, charging) {
  const accent = charging ? '#16a34a' : '#0284c7';
  if (style === 'suv') {
    return \`<svg viewBox="0 0 240 96" class="car-svg" aria-hidden="true">
      <ellipse cx="120" cy="84" rx="88" ry="6" fill="currentColor" opacity="0.1"/>
      <path d="M28 66 L34 45 L58 34 L126 30 L176 42 L206 50 L212 66 Z" fill="currentColor" opacity="0.14" stroke="currentColor" stroke-width="2"/>
      <path d="M62 37 L124 33 L166 43 L118 46 L52 46 Z" fill="\${accent}" opacity="0.28"/>
      <circle cx="68" cy="68" r="14" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
      <circle cx="68" cy="68" r="6" fill="currentColor" opacity="0.5"/>
      <circle cx="176" cy="68" r="14" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
      <circle cx="176" cy="68" r="6" fill="currentColor" opacity="0.5"/>
    </svg>\`;
  }
  if (style === 'hatchback') {
    return \`<svg viewBox="0 0 240 96" class="car-svg" aria-hidden="true">
      <ellipse cx="120" cy="84" rx="82" ry="6" fill="currentColor" opacity="0.1"/>
      <path d="M38 66 L44 43 L68 33 L132 34 L168 45 L202 52 L204 66 Z" fill="currentColor" opacity="0.14" stroke="currentColor" stroke-width="2"/>
      <path d="M70 37 L128 38 L158 47 L60 47 Z" fill="\${accent}" opacity="0.28"/>
      <circle cx="72" cy="68" r="13" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
      <circle cx="72" cy="68" r="5" fill="currentColor" opacity="0.5"/>
      <circle cx="172" cy="68" r="13" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
      <circle cx="172" cy="68" r="5" fill="currentColor" opacity="0.5"/>
    </svg>\`;
  }
  return \`<svg viewBox="0 0 240 96" class="car-svg" aria-hidden="true">
    <ellipse cx="120" cy="84" rx="90" ry="6" fill="currentColor" opacity="0.1"/>
    <path d="M24 66 L36 49 L76 34 L138 33 L184 48 L214 54 L216 66 Z" fill="currentColor" opacity="0.14" stroke="currentColor" stroke-width="2"/>
    <path d="M78 38 L135 37 L170 49 L64 49 Z" fill="\${accent}" opacity="0.28"/>
    <circle cx="68" cy="68" r="13" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
    <circle cx="68" cy="68" r="5" fill="currentColor" opacity="0.5"/>
    <circle cx="178" cy="68" r="13" fill="var(--card-background-color,#fff)" stroke="currentColor" stroke-width="3"/>
    <circle cx="178" cy="68" r="5" fill="currentColor" opacity="0.5"/>
  </svg>\`;
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return \`\${y}-\${m}-\${day}\`;
}

class EVChargeTrackerPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._tab = 'overview';
    this._payload = null;
    this._loading = false;
    this._draftTariffs = null;
    this._draftHome = null;
    this._editingVehicleId = null;
    this._showAddVehicle = false;
    this._notice = '';
    this._confirmRemoveId = null;
    this._pickerValues = {};

    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    this._rangePreset = 'month';
    this._fromDate = toIsoDate(monthStart);
    this._toDate = toIsoDate(today);
    this._sessionVehicleFilter = 'all';
    this._chartMetric = 'cost';
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this.shadowRoot) {
      this.shadowRoot.querySelectorAll('ha-entity-picker').forEach((el) => {
        el.hass = hass;
      });
    }
    if (first) {
      this._ensurePickerLoaded();
      this._refresh();
    }
  }

  async _ensurePickerLoaded() {
    if (customElements.get('ha-entity-picker')) return;
    try {
      if (typeof window.loadCardHelpers === 'function') {
        await window.loadCardHelpers();
      }
    } catch {
      // Fallback to built-in searchable datalist
    }
    if (this._payload) this._mountPickers();
  }

  async _refresh() {
    if (!this._hass || this._loading) return;
    this._loading = true;
    try {
      this._payload = await this._hass.callWS({ type: 'ev_charge_tracker/get_state' });
      this._syncDrafts();
      this._render();
    } catch (err) {
      this.shadowRoot.innerHTML = \`<div style="padding:24px;color:var(--error-color,#dc2626)">Unable to load EV Charge Tracker: \${err?.message || err}</div>\`;
    } finally {
      this._loading = false;
    }
  }

  _syncDrafts() {
    if (!this._payload) return;
    this._draftTariffs = JSON.parse(JSON.stringify(this._payload.tariffs));
    this._draftHome = JSON.parse(JSON.stringify(this._payload.home_zone));
  }

  _flash(msg) {
    this._notice = msg;
    this._render();
    setTimeout(() => {
      if (this._notice === msg) {
        this._notice = '';
        this._render();
      }
    }, 2600);
  }

  _esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  _pickerSlot(key, label, domains, value, hint = '', mode = '') {
    this._pickerValues[key] = value || '';
    const liveState = value && this._hass?.states?.[value]?.state;
    const liveNote = liveState !== undefined ? \`Current state: "\${liveState}"\` : '';
    const combinedHint = [hint, liveNote].filter(Boolean).join(' · ');
    return \`<div class="field-wrap">
      <div class="picker-slot" data-picker-key="\${this._esc(key)}" data-picker-label="\${this._esc(label)}" data-picker-domains="\${this._esc(domains.join(','))}" data-picker-value="\${this._esc(value || '')}" data-picker-mode="\${this._esc(mode)}"></div>
      \${combinedHint ? \`<div class="hint" data-hint-for="\${this._esc(key)}">\${this._esc(combinedHint)}</div>\` : \`<div class="hint" data-hint-for="\${this._esc(key)}"></div>\`}
    </div>\`;
  }

  _mountPickers() {
    const sr = this.shadowRoot;
    if (!sr || !this._hass) return;

    sr.querySelectorAll('.picker-slot').forEach((slot) => {
      if (slot.childNodes.length > 0) return;
      const key = slot.getAttribute('data-picker-key');
      const label = slot.getAttribute('data-picker-label');
      const domains = (slot.getAttribute('data-picker-domains') || '')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean);
      const initial = slot.getAttribute('data-picker-value') || '';
      const mode = slot.getAttribute('data-picker-mode') || '';

      const handlePick = (nextVal) => {
        this._pickerValues[key] = nextVal || '';
        const hintEl = sr.querySelector(\`[data-hint-for="\${key}"]\`);
        const stObj = nextVal ? this._hass?.states?.[nextVal] : null;
        if (hintEl && stObj) {
          hintEl.textContent = \`Current state: "\${stObj.state}"\`;
        }
        // Smart UX: if user picks a binary_sensor for charging status, auto-set trigger to "on" if still "charging"
        if (key === 'newVehStatus' || key === 'editVehStatus') {
          const trigInput = sr.getElementById(key === 'newVehStatus' ? 'newVehTrigger' : 'editVehTrigger');
          if (trigInput && nextVal && nextVal.startsWith('binary_sensor.') && trigInput.value.trim().toLowerCase() === 'charging') {
            trigInput.value = 'on';
            if (hintEl) hintEl.textContent = \`Current state: "\${stObj?.state ?? 'unknown'}" · Trigger updated to "on" for binary sensor\`;
          }
        }
      };

      if (customElements.get('ha-entity-picker')) {
        const picker = document.createElement('ha-entity-picker');
        picker.hass = this._hass;
        picker.label = label;
        picker.value = initial;
        picker.includeDomains = domains;
        if (mode === 'battery') {
          picker.entityFilter = (stateObj) => {
            const id = stateObj.entity_id.toLowerCase();
            const unit = String(stateObj.attributes?.unit_of_measurement || '');
            const dc = String(stateObj.attributes?.device_class || '');
            return dc === 'battery' || unit === '%' || id.includes('battery') || id.includes('soc');
          };
        }
        picker.allowCustomEntity = true;
        picker.style.display = 'block';
        picker.style.width = '100%';
        picker.addEventListener('value-changed', (ev) => {
          ev.stopPropagation();
          handlePick(ev.detail?.value || '');
        });
        slot.appendChild(picker);
        return;
      }

      const listId = 'dl_' + key;
      const entities = Object.values(this._hass.states || {})
        .filter((st) => domains.some((d) => st.entity_id.startsWith(d + '.')))
        .sort((a, b) => a.entity_id.localeCompare(b.entity_id));

      const lbl = document.createElement('label');
      lbl.textContent = label;
      const input = document.createElement('input');
      input.type = 'search';
      input.setAttribute('list', listId);
      input.placeholder = 'Search by name or entity ID...';
      input.value = initial;
      input.addEventListener('input', (e) => handlePick(e.target.value.trim()));
      const dl = document.createElement('datalist');
      dl.id = listId;
      for (const ent of entities) {
        const opt = document.createElement('option');
        opt.value = ent.entity_id;
        opt.label = ent.attributes?.friendly_name || ent.entity_id;
        dl.appendChild(opt);
      }
      slot.appendChild(lbl);
      slot.appendChild(input);
      slot.appendChild(dl);
    });
  }

  _fmtMoney(val) {
    const sym = this._payload?.currency || '£';
    return sym + Number(val || 0).toFixed(2);
  }

  async _callWs(type, extra = {}, successMsg = '') {
    try {
      this._payload = await this._hass.callWS({ type, ...extra });
      this._syncDrafts();
      if (successMsg) this._flash(successMsg);
      else this._render();
    } catch (err) {
      this._flash('Error: ' + (err?.message || err));
    }
  }

  _renderSessionsChart(filteredSessions, currency) {
    const map = new Map();
    if (this._fromDate && this._toDate) {
      const start = new Date(this._fromDate + 'T00:00:00');
      const end = new Date(this._toDate + 'T00:00:00');
      const span = Math.round((end - start) / 86400000);
      if (span >= 0 && span <= 45) {
        for (let i = 0; i <= span; i++) {
          const dt = new Date(start);
          dt.setDate(start.getDate() + i);
          const key = toIsoDate(dt);
          map.set(key, { key, label: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), cost: 0, kwh: 0, count: 0 });
        }
      }
    }
    for (const s of filteredSessions) {
      const key = String(s.start_time || '').slice(0, 10);
      if (!key) continue;
      const dt = new Date(key + 'T00:00:00');
      const cur = map.get(key) || { key, label: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), cost: 0, kwh: 0, count: 0 };
      cur.cost += Number(s.total_cost || 0);
      cur.kwh += Number(s.kwh_added || 0);
      cur.count += 1;
      map.set(key, cur);
    }

    const points = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
    if (!points.length) {
      return '<div class="empty">No charging sessions in this date range.</div>';
    }

    const metric = this._chartMetric;
    const maxVal = Math.max(0.5, ...points.map((p) => p[metric]));
    const W = 760;
    const H = 190;
    const padL = 48;
    const padR = 14;
    const padT = 14;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const step = innerW / points.length;
    const barW = Math.max(4, Math.min(28, step * 0.68));
    const fill = metric === 'cost' ? '#0284c7' : '#16a34a';
    const labelEvery = Math.max(1, Math.ceil(points.length / 8));

    const gridLines = [0, 0.5, 1].map((f) => {
      const y = padT + innerH - innerH * f;
      const val = maxVal * f;
      const txt = metric === 'cost' ? currency + val.toFixed(val < 5 ? 1 : 0) : val.toFixed(0);
      return \`<line x1="\${padL}" y1="\${y}" x2="\${W - padR}" y2="\${y}" stroke="currentColor" opacity="0.12" stroke-dasharray="3 3" />
              <text x="\${padL - 8}" y="\${y + 4}" text-anchor="end" font-size="10" fill="currentColor" opacity="0.6" font-family="monospace">\${txt}</text>\`;
    }).join('');

    const bars = points.map((pt, i) => {
      const val = pt[metric];
      const bh = val > 0 ? Math.max(3, (val / maxVal) * innerH) : 0;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + innerH - bh;
      const tip = \`\${pt.label}: \${currency}\${pt.cost.toFixed(2)} · \${pt.kwh.toFixed(1)} kWh (\${pt.count} session\${pt.count === 1 ? '' : 's'})\`;
      const xLabel = i % labelEvery === 0 || i === points.length - 1
        ? \`<text x="\${x + barW / 2}" y="\${H - 8}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.6">\${pt.label}</text>\`
        : '';
      return \`<g><title>\${this._esc(tip)}</title><rect x="\${x}" y="\${y}" width="\${barW}" height="\${bh}" rx="3" fill="\${fill}" opacity="\${val > 0 ? 0.9 : 0}" />\${xLabel}</g>\`;
    }).join('');

    return \`<svg viewBox="0 0 \${W} \${H}" class="chart-svg" role="img" aria-label="Charging sessions chart">\${gridLines}\${bars}</svg>\`;
  }

  _render() {
    const d = this._payload;
    if (!d) return;

    const tabs = [
      { id: 'overview', label: 'Overview' },
      { id: 'sessions', label: 'Sessions' },
      { id: 'vehicles', label: 'Vehicles' },
      { id: 'home', label: 'Home' },
      { id: 'tariffs', label: 'Tariffs' },
    ];
    const navHtml = tabs
      .map(
        (t) =>
          \`<button class="tab \${this._tab === t.id ? 'active' : ''}" data-tab="\${t.id}">\${t.label}</button>\`
      )
      .join('');

    let bodyHtml = '';

    // ---------------- OVERVIEW (with car pictures!) ----------------
    if (this._tab === 'overview') {
      const vehiclesHtml = d.vehicles.length
        ? \`<div class="car-grid">\${d.vehicles
            .map((v) => {
              const socLabel = v.soc === null || v.soc === undefined ? '—' : \`\${Math.round(v.soc)}%\`;
              const hasImg = Boolean(v.resolved_image);
              const mediaHtml = hasImg
                ? \`<img src="\${this._esc(v.resolved_image)}" alt="\${this._esc(v.name)}" class="car-photo" />\`
                : carSilhouetteSvg(v.body_style || 'sedan', v.is_charging);
              return \`
              <div class="card car-card">
                <div class="car-media">\${mediaHtml}</div>
                <div class="car-body">
                  <div class="between">
                    <strong style="font-size:15px">\${this._esc(v.name)}</strong>
                    <span class="\${v.is_charging ? 'green' : 'muted'}">
                      \${v.is_charging ? 'Charging' : 'Idle'} ("\${this._esc(v.current_state)}")
                    </span>
                  </div>
                  <div class="car-stats">
                    <div><span class="label">Battery</span><strong>\${socLabel}</strong></div>
                    <div><span class="label">Location</span><strong>\${v.at_home ? this._esc(d.home_zone.label) : 'Away'}</strong></div>
                    <div><span class="label">Distance</span><strong>\${v.distance_meters < 1000 ? v.distance_meters + ' m' : (v.distance_meters / 1000).toFixed(1) + ' km'}</strong></div>
                  </div>
                  \${v.battery_soc_entity ? '' : \`<button class="text-link" data-fix-veh="\${this._esc(v.id)}">Set battery % entity →</button>\`}
                </div>
              </div>\`;
            })
            .join('')}</div>\`
        : \`<div class="card empty">
            <p><strong>No cars added yet</strong></p>
            <p class="meta">Add your first vehicle by name to create its Home Assistant entities and start tracking charging sessions.</p>
            <button class="primary" style="margin-top:12px" data-go-add-car="1">Add your first vehicle</button>
          </div>\`;

      bodyHtml = \`
        <div class="kpi-grid">
          <div class="card"><div class="label">Current Rate</div><div class="value">\${this._esc(d.currency)}\${Number(d.current_tariff.price_per_kwh).toFixed(3)}<span class="unit">/kWh</span></div><div class="meta">\${this._esc(d.current_tariff.name)}</div></div>
          <div class="card"><div class="label">Monthly Cost</div><div class="value">\${this._fmtMoney(d.monthly_cost)}</div><div class="meta">\${d.monthly_sessions} sessions</div></div>
          <div class="card"><div class="label">Monthly Energy</div><div class="value">\${Number(d.monthly_kwh).toFixed(1)}<span class="unit">kWh</span></div><div class="meta">From battery % delta</div></div>
          <div class="card"><div class="label">Detection</div><div class="value" style="font-size:17px">State-only</div><div class="meta">Ignores energy draw</div></div>
        </div>
        \${vehiclesHtml}
      \`;
    }

    // ---------------- SESSIONS (Date Selector + Graph!) ----------------
    else if (this._tab === 'sessions') {
      const filtered = d.sessions.filter((s) => {
        if (this._sessionVehicleFilter !== 'all' && s.vehicle_id !== this._sessionVehicleFilter) return false;
        const day = String(s.start_time || '').slice(0, 10);
        if (this._fromDate && day < this._fromDate) return false;
        if (this._toDate && day > this._toDate) return false;
        return true;
      });
      const totalCost = filtered.reduce((acc, s) => acc + Number(s.total_cost || 0), 0);
      const totalKwh = filtered.reduce((acc, s) => acc + Number(s.kwh_added || 0), 0);
      const vehOpts = ['<option value="all">All vehicles</option>']
        .concat(
          d.vehicles.map(
            (v) => \`<option value="\${this._esc(v.id)}" \${this._sessionVehicleFilter === v.id ? 'selected' : ''}>\${this._esc(v.name)}</option>\`
          )
        )
        .join('');

      const rows = filtered.length
        ? filtered
            .map(
              (s) => \`
              <tr>
                <td><strong>\${this._esc(s.vehicle_name)}</strong><div class="entity">\${s.start_soc}% → \${s.end_soc}%</div></td>
                <td>\${new Date(s.start_time).toLocaleString()}</td>
                <td>\${s.at_home ? this._esc(d.home_zone.label) : 'Away'}</td>
                <td class="num">\${Number(s.kwh_added).toFixed(1)} kWh</td>
                <td class="num"><strong>\${this._fmtMoney(s.total_cost)}</strong></td>
                <td class="num"><button class="link-del" data-del-session="\${this._esc(s.id)}">Delete</button></td>
              </tr>\`
            )
            .join('')
        : '<tr><td colspan="6" class="empty">No sessions match this date range yet.</td></tr>';

      bodyHtml = \`
        <div class="card" style="margin-bottom:14px">
          <div class="toolbar">
            <div class="toolbar-group">
              <div class="tabs">
                <button class="tab \${this._rangePreset === '7d' ? 'active' : ''}" data-preset="7d">7D</button>
                <button class="tab \${this._rangePreset === '30d' ? 'active' : ''}" data-preset="30d">30D</button>
                <button class="tab \${this._rangePreset === 'month' ? 'active' : ''}" data-preset="month">This Month</button>
                <button class="tab \${this._rangePreset === 'all' ? 'active' : ''}" data-preset="all">All</button>
              </div>
              <input id="sessFrom" type="date" class="date-input" value="\${this._esc(this._fromDate)}" />
              <span class="muted">to</span>
              <input id="sessTo" type="date" class="date-input" value="\${this._esc(this._toDate)}" />
            </div>
            <div class="toolbar-group">
              <select id="sessVehFilter" style="width:auto;min-width:150px">\${vehOpts}</select>
            </div>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px">
          <div class="between" style="margin-bottom:12px">
            <div>
              <strong>\${this._chartMetric === 'cost' ? 'Daily charging cost' : 'Daily estimated energy'}</strong>
              <span class="meta" style="margin-left:10px">\${filtered.length} sessions · \${totalKwh.toFixed(1)} kWh · \${this._fmtMoney(totalCost)}</span>
            </div>
            <div class="tabs">
              <button class="tab \${this._chartMetric === 'cost' ? 'active' : ''}" data-metric="cost">Cost (\${this._esc(d.currency)})</button>
              <button class="tab \${this._chartMetric === 'kwh' ? 'active' : ''}" data-metric="kwh">Energy (kWh)</button>
            </div>
          </div>
          \${this._renderSessionsChart(filtered, d.currency)}
        </div>

        <div class="card table-wrap">
          <table>
            <thead><tr><th>Vehicle</th><th>Started</th><th>Location</th><th class="num">Energy</th><th class="num">Cost</th><th></th></tr></thead>
            <tbody>\${rows}</tbody>
          </table>
        </div>
      \`;
    }

    // ---------------- VEHICLES (Tidy 2-column grouped forms) ----------------
    else if (this._tab === 'vehicles') {
      const renderVehicleForm = (isNew, v = {}) => {
        const prefix = isNew ? 'newVeh' : 'editVeh';
        const triggers = isNew ? 'charging' : (v.charging_trigger_states || ['charging']).join(', ');
        return \`<div class="card form-card">
          <div class="between" style="margin-bottom:16px">
            <strong style="font-size:15px">\${isNew ? 'Add a new vehicle' : 'Edit ' + this._esc(v.name)}</strong>
            <button class="secondary" \${isNew ? 'id="cancelAddVeh"' : 'data-cancel-edit="1"'}>Cancel</button>
          </div>

          <div class="form-section">
            <div class="section-title">Vehicle details</div>
            <div class="form-grid-3">
              <div class="field-wrap"><label>Car name</label><input id="\${prefix}Name" type="text" placeholder="e.g. Polestar 2" value="\${this._esc(v.name || '')}" /></div>
              <div class="field-wrap"><label>Car style (for overview)</label>
                <select id="\${prefix}Style">
                  <option value="sedan" \${(v.body_style || 'sedan') === 'sedan' ? 'selected' : ''}>Sedan / Fastback</option>
                  <option value="hatchback" \${v.body_style === 'hatchback' ? 'selected' : ''}>Hatchback</option>
                  <option value="suv" \${v.body_style === 'suv' ? 'selected' : ''}>SUV / Crossover</option>
                </select>
              </div>
              <div class="field-wrap"><label>Picture URL or /local path (optional)</label><input id="\${prefix}Img" type="text" placeholder="/local/polestar.jpg" value="\${this._esc(v.image_url || '')}" /><div class="hint">Leave blank to use HA entity picture or silhouette.</div></div>
            </div>
          </div>

          <div class="form-section">
            <div class="section-title">Home Assistant entities</div>
            <div class="form-grid-2">
              \${this._pickerSlot(prefix + 'Status', 'Charging status entity (trigger)', ['sensor', 'binary_sensor'], v.charging_state_entity || '', 'Starts tracking when state matches trigger word.')}
              \${this._pickerSlot(prefix + 'Soc', 'Battery % entity (required for % & kWh)', ['sensor'], v.battery_soc_entity || '', 'Filtered to battery / % sensors.', 'battery')}
              \${this._pickerSlot(prefix + 'Tracker', 'Location / device tracker', ['device_tracker', 'person'], v.device_tracker_entity || '', 'Used to check if parked at Home.')}
              <div class="field-wrap"><label>Charging state word(s)</label><input id="\${prefix}Trigger" type="text" value="\${this._esc(triggers)}" /><div class="hint">Use "charging" for sensors or "on" for binary_sensor.</div></div>
            </div>
          </div>

          <div class="form-section" style="border-bottom:0;padding-bottom:0">
            <div class="section-title">Battery calculation</div>
            <div class="form-grid-2">
              <div class="field-wrap"><label>Battery capacity (kWh)</label><input id="\${prefix}Cap" type="number" step="0.5" min="10" value="\${v.battery_capacity_kwh ?? 75}" /><div class="hint">Usable pack size used to convert % gained to kWh.</div></div>
              <div class="field-wrap"><label>Charging efficiency (%)</label><input id="\${prefix}Eff" type="number" step="1" min="65" max="100" value="\${v.charging_efficiency_pct ?? 90}" /><div class="hint">Wall-to-battery energy retained (AC loss is ~10%). Set 100 for raw battery %.</div></div>
            </div>
          </div>

          <div style="margin-top:18px;display:flex;justify-content:flex-end">
            <button class="primary" \${isNew ? 'id="saveNewVeh"' : \`data-save-veh="\${this._esc(v.id)}"\`}>\${isNew ? 'Create car & entities' : 'Save changes'}</button>
          </div>
        </div>\`;
      };

      const addFormHtml = this._showAddVehicle ? renderVehicleForm(true) : '';
      const cardsHtml = d.vehicles.length
        ? d.vehicles
            .map((v) => {
              if (this._editingVehicleId === v.id) return renderVehicleForm(false, v);
              const socLabel = v.soc === null || v.soc === undefined ? 'Not set' : \`\${Math.round(v.soc)}%\`;
              return \`<div class="card" style="margin-bottom:12px">
                <div class="between">
                  <div>
                    <strong>\${this._esc(v.name)}</strong>
                    <div class="meta">Status: <code>\${this._esc(v.charging_state_entity || 'not set')}</code> · Trigger: <code>\${this._esc((v.charging_trigger_states || ['charging']).join(', '))}</code></div>
                    <div class="meta">Battery: <code>\${this._esc(v.battery_soc_entity || 'not set')}</code> (\${socLabel} · \${v.battery_capacity_kwh} kWh) · Tracker: <code>\${this._esc(v.device_tracker_entity || 'not set')}</code></div>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center">
                    <button class="secondary" data-edit-veh="\${this._esc(v.id)}">Edit</button>
                    \${
                      this._confirmRemoveId === v.id
                        ? \`<button class="danger" data-confirm-remove="\${this._esc(v.id)}">Confirm remove</button><button class="secondary" data-cancel-remove="1">Keep</button>\`
                        : \`<button class="link-del" data-remove-veh="\${this._esc(v.id)}">Remove</button>\`
                    }
                  </div>
                </div>
              </div>\`;
            })
            .join('')
        : \`<div class="card empty">No vehicles configured yet. Click "Add vehicle" to name your car and pick its entities.</div>\`;

      bodyHtml = \`
        <div class="between" style="margin-bottom:14px">
          <div class="meta" style="margin:0">Uses Home Assistant&apos;s searchable entity picker. Adding or removing a car updates its entities immediately.</div>
          \${this._showAddVehicle ? '' : '<button class="primary" id="openAddVeh">Add vehicle</button>'}
        </div>
        \${addFormHtml}
        \${cardsHtml}
      \`;
    }

    // ---------------- HOME ZONE (Tidy 2-column form) ----------------
    else if (this._tab === 'home') {
      const h = this._draftHome || d.home_zone;
      bodyHtml = \`<div class="card form-card">
        <strong style="display:block;font-size:15px;margin-bottom:16px">Home geofence settings</strong>
        <div class="form-section">
          <div class="form-grid-2">
            \${this._pickerSlot('homeZoneEntity', 'Home Assistant zone', ['zone'], h.zone_entity_id, 'Uses this zone’s latitude and longitude.')}
            <div class="field-wrap"><label>Display label</label><input id="homeLabel" type="text" value="\${this._esc(h.label)}" /></div>
            <div class="field-wrap"><label>Detection mode</label>
              <select id="homeMode">
                <option value="hybrid" \${h.detection_mode === 'hybrid' ? 'selected' : ''}>Hybrid (zone name or radius)</option>
                <option value="zone_name" \${h.detection_mode === 'zone_name' ? 'selected' : ''}>Zone name only</option>
                <option value="radius" \${h.detection_mode === 'radius' ? 'selected' : ''}>GPS radius only</option>
              </select>
            </div>
            <div class="field-wrap"><label>Geofence radius (meters)</label><input id="homeRadius" type="number" min="25" max="2000" value="\${h.radius_meters}" /></div>
          </div>
        </div>
        <div class="form-section" style="border-bottom:0;padding-bottom:0">
          <div class="section-title">Away / public charging</div>
          <div class="form-grid-2" style="align-items:center">
            <label class="checkbox-row">
              <input id="homeTrackAway" type="checkbox" style="width:auto" \${h.track_away_sessions ? 'checked' : ''} />
              <span>Track charging sessions outside Home</span>
            </label>
            <div class="field-wrap"><label>Away charging rate (\${this._esc(d.currency)}/kWh)</label><input id="homeAwayRate" type="number" step="0.005" min="0" value="\${h.away_price_per_kwh}" /></div>
          </div>
        </div>
        <div style="margin-top:18px;display:flex;justify-content:flex-end">
          <button id="saveHomeBtn" class="primary">Save home settings</button>
        </div>
      </div>\`;
    }

    // ---------------- TARIFFS ----------------
    else if (this._tab === 'tariffs') {
      const t = this._draftTariffs || d.tariffs;
      const currencyOpts = CURRENCIES.map(
        (c) => \`<option value="\${c.code}" \${c.code === t.currency_code ? 'selected' : ''}>\${c.code} (\${c.symbol})</option>\`
      ).join('');

      const rows = t.windows
        .map(
          (w, i) => \`
          <tr>
            <td><input class="cell-input" data-wi="\${i}" data-wk="name" type="text" placeholder="e.g. Off-Peak, Day" value="\${this._esc(w.name)}" /></td>
            <td>
              <select class="cell-input" data-wi="\${i}" data-wk="day_pattern">
                <option value="all" \${w.day_pattern === 'all' ? 'selected' : ''}>All days</option>
                <option value="weekdays" \${w.day_pattern === 'weekdays' ? 'selected' : ''}>Weekdays</option>
                <option value="weekends" \${w.day_pattern === 'weekends' ? 'selected' : ''}>Weekends</option>
              </select>
            </td>
            <td><input class="cell-input mono" data-wi="\${i}" data-wk="start_time" type="time" value="\${this._esc(w.start_time)}" /></td>
            <td>
              <div style="display:flex;align-items:center;gap:6px">
                <input class="cell-input mono" data-wi="\${i}" data-wk="end_time" type="time" value="\${this._esc(w.end_time)}" />
                \${w.end_time < w.start_time ? '<span class="wrap-flag">+1d</span>' : ''}
              </div>
            </td>
            <td class="num"><input class="cell-input mono num-input" data-wi="\${i}" data-wk="price_per_kwh" type="number" step="0.005" min="0" value="\${w.price_per_kwh}" /></td>
            <td class="num"><button class="link-del" data-del-win="\${i}">Delete</button></td>
          </tr>\`
        )
        .join('');

      bodyHtml = \`
        <div class="card" style="margin-bottom:14px">
          <div class="form-grid-3">
            <div class="field-wrap"><label>Pricing mode</label>
              <select id="tariffMode">
                <option value="schedule" \${t.mode === 'schedule' ? 'selected' : ''}>Time-of-day schedule</option>
                <option value="sensor" \${t.mode === 'sensor' ? 'selected' : ''}>Dynamic HA price sensor</option>
              </select>
            </div>
            <div class="field-wrap"><label>Currency</label><select id="tariffCurrency">\${currencyOpts}</select></div>
            <div class="field-wrap"><label>Fallback rate (\${this._esc(t.currency_symbol)}/kWh)</label><input id="tariffFallback" type="number" step="0.005" min="0" value="\${t.fallback_price_per_kwh}" /></div>
          </div>
          \${
            t.mode === 'sensor'
              ? \`<div style="margin-top:14px;max-width:460px">\${this._pickerSlot('tariffSensor', 'Dynamic price sensor entity', ['sensor'], t.dynamic_price_entity || '')}</div>\`
              : ''
          }
        </div>

        <div class="card table-wrap">
          <div class="between" style="padding:14px 16px;border-bottom:1px solid var(--divider-color,#e2e8f0)">
            <strong style="font-size:14px">Time-of-day rate windows</strong>
            <div style="display:flex;gap:8px">
              <button class="secondary" id="addWinBtn">Add window</button>
              <button class="primary" id="saveTariffsBtn">Save tariffs</button>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Label</th>
                <th>Days</th>
                <th>Start</th>
                <th>End</th>
                <th class="num">Price (\${this._esc(t.currency_symbol)}/kWh)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>\${rows}</tbody>
          </table>
        </div>
      \`;
    }

    this.shadowRoot.innerHTML = \`
      <style>
        :host { display: block; min-height: 100vh; background: var(--primary-background-color, #f4f6f8); color: var(--primary-text-color, #0f172a); font-family: var(--paper-font-body1_-_font-family, sans-serif); padding: 24px; box-sizing: border-box; }
        .container { max-width: 1140px; margin: 0 auto; }
        .header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
        h1 { margin: 0; font-size: 22px; font-weight: 600; }
        .tabs { display: inline-flex; flex-wrap: wrap; gap: 4px; background: var(--secondary-background-color, rgba(148,163,184,0.16)); padding: 4px; border-radius: 8px; }
        .tab { border: 0; background: transparent; color: var(--secondary-text-color, #475569); padding: 7px 13px; border-radius: 6px; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }
        .tab.active { background: var(--card-background-color, #fff); color: var(--primary-text-color, #0f172a); }
        .notice { margin-bottom: 14px; padding: 10px 14px; border-radius: 8px; background: rgba(2,132,199,0.12); color: var(--primary-text-color, #0f172a); font-size: 13px; }
        .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 16px; }
        .car-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
        .card { background: var(--card-background-color, #fff); border: 1px solid var(--divider-color, #e2e8f0); border-radius: 10px; padding: 18px; }
        .form-card { margin-bottom: 16px; }
        .form-section { padding: 14px 0; border-bottom: 1px solid var(--divider-color, #e2e8f0); }
        .section-title { font-size: 12px; font-weight: 600; color: var(--secondary-text-color, #64748b); margin-bottom: 12px; }
        .form-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; align-items: start; }
        .form-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; align-items: start; }
        .field-wrap { min-width: 0; }
        .car-card { padding: 0; overflow: hidden; }
        .car-media { height: 150px; background: var(--secondary-background-color, #eef1f5); display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .car-photo { width: 100%; height: 100%; object-fit: cover; }
        .car-svg { width: 82%; max-width: 240px; height: auto; color: var(--primary-text-color, #334155); }
        .car-body { padding: 16px; }
        .car-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--divider-color, #e2e8f0); font-size: 13px; }
        .car-stats .label { display: block; font-size: 11px; margin-bottom: 2px; }
        .label { font-size: 12px; color: var(--secondary-text-color, #64748b); }
        .value { font-size: 24px; font-weight: 600; margin-top: 6px; font-variant-numeric: tabular-nums; }
        .unit { font-size: 13px; font-weight: 400; margin-left: 4px; color: var(--secondary-text-color, #64748b); }
        .meta { font-size: 12px; color: var(--secondary-text-color, #64748b); margin-top: 4px; }
        .entity { font-family: monospace; font-size: 11px; color: var(--secondary-text-color, #64748b); margin-top: 6px; }
        .between { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
        .toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
        .toolbar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .date-input { width: auto; font-family: monospace; font-size: 12px; padding: 7px 9px; }
        .chart-svg { width: 100%; height: auto; display: block; }
        .green { color: #16a34a; font-weight: 600; font-size: 12px; }
        .muted { color: var(--secondary-text-color, #64748b); font-size: 12px; }
        .table-wrap { overflow-x: auto; padding: 0; }
        table { width: 100%; border-collapse: collapse; font-size: 13px; }
        th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid var(--divider-color, #e2e8f0); vertical-align: middle; }
        th { font-size: 11px; color: var(--secondary-text-color, #64748b); font-weight: 600; white-space: nowrap; }
        .num { text-align: right; font-variant-numeric: tabular-nums; font-family: monospace; }
        .empty { text-align: center; padding: 28px; color: var(--secondary-text-color, #64748b); font-size: 13px; }
        label { display: block; font-size: 12px; color: var(--secondary-text-color, #64748b); margin-bottom: 6px; }
        .checkbox-row { display: flex; align-items: center; gap: 8px; margin: 18px 0 0; cursor: pointer; font-size: 13px; color: inherit; }
        input, select { width: 100%; box-sizing: border-box; height: 40px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--divider-color, #cbd5e1); background: var(--primary-background-color, #fff); color: inherit; font-size: 13px; }
        .cell-input { height: 34px; padding: 0 8px; font-size: 12px; min-width: 90px; }
        .num-input { text-align: right; width: 96px; }
        .mono { font-family: monospace; }
        .hint { font-size: 11px; color: var(--secondary-text-color, #64748b); margin-top: 5px; line-height: 1.35; }
        .wrap-flag { font-size: 10px; font-family: monospace; color: var(--primary-color, #0284c7); white-space: nowrap; }
        .picker-slot { min-width: 0; }
        button.primary { background: #0f172a; color: #ffffff; border: 0; padding: 9px 16px; border-radius: 6px; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }
        @media (prefers-color-scheme: dark) {
          button.primary { background: #38bdf8; color: #0f172a; }
        }
        button.secondary { background: transparent; color: inherit; border: 1px solid var(--divider-color, #cbd5e1); padding: 7px 12px; border-radius: 6px; font-size: 13px; cursor: pointer; white-space: nowrap; }
        button.danger { background: #dc2626; color: #fff; border: 0; padding: 7px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; white-space: nowrap; }
        button.link-del { background: transparent; border: 0; color: #dc2626; cursor: pointer; font-size: 12px; white-space: nowrap; }
        button.text-link { margin-top: 10px; background: transparent; border: 0; padding: 0; color: #0284c7; font-size: 12px; font-weight: 500; cursor: pointer; }
      </style>
      <div class="container">
        <div class="header">
          <h1>${panelTitle}</h1>
          <div class="tabs">\${navHtml}</div>
        </div>
        \${this._notice ? \`<div class="notice">\${this._esc(this._notice)}</div>\` : ''}
        \${bodyHtml}
      </div>
    \`;

    this._mountPickers();
    this._bindEvents();
  }

  _bindEvents() {
    const sr = this.shadowRoot;

    sr.querySelectorAll('[data-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this._tab = el.getAttribute('data-tab');
        this._confirmRemoveId = null;
        this._render();
      });
    });

    const goAdd = sr.querySelector('[data-go-add-car]');
    if (goAdd) {
      goAdd.addEventListener('click', () => {
        this._tab = 'vehicles';
        this._showAddVehicle = true;
        this._render();
      });
    }

    sr.querySelectorAll('[data-fix-veh]').forEach((el) => {
      el.addEventListener('click', () => {
        this._tab = 'vehicles';
        this._editingVehicleId = el.getAttribute('data-fix-veh');
        this._render();
      });
    });

    // Sessions date presets & metric toggle
    sr.querySelectorAll('[data-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const preset = el.getAttribute('data-preset');
        this._rangePreset = preset;
        const end = new Date();
        if (preset === '7d') {
          const st = new Date(end);
          st.setDate(st.getDate() - 6);
          this._fromDate = toIsoDate(st);
          this._toDate = toIsoDate(end);
        } else if (preset === '30d') {
          const st = new Date(end);
          st.setDate(st.getDate() - 29);
          this._fromDate = toIsoDate(st);
          this._toDate = toIsoDate(end);
        } else if (preset === 'month') {
          this._fromDate = toIsoDate(new Date(end.getFullYear(), end.getMonth(), 1));
          this._toDate = toIsoDate(end);
        } else if (preset === 'all') {
          this._fromDate = '';
          this._toDate = '';
        }
        this._render();
      });
    });
    const sessFrom = sr.getElementById('sessFrom');
    if (sessFrom) sessFrom.addEventListener('change', (e) => { this._rangePreset = 'custom'; this._fromDate = e.target.value; this._render(); });
    const sessTo = sr.getElementById('sessTo');
    if (sessTo) sessTo.addEventListener('change', (e) => { this._rangePreset = 'custom'; this._toDate = e.target.value; this._render(); });
    const sessVeh = sr.getElementById('sessVehFilter');
    if (sessVeh) sessVeh.addEventListener('change', (e) => { this._sessionVehicleFilter = e.target.value; this._render(); });

    sr.querySelectorAll('[data-metric]').forEach((el) => {
      el.addEventListener('click', () => {
        this._chartMetric = el.getAttribute('data-metric');
        this._render();
      });
    });

    sr.querySelectorAll('[data-del-session]').forEach((el) => {
      el.addEventListener('click', () =>
        this._callWs('ev_charge_tracker/delete_session', { session_id: el.getAttribute('data-del-session') }, 'Session deleted')
      );
    });

    // Vehicles CRUD
    const openAdd = sr.getElementById('openAddVeh');
    if (openAdd) openAdd.addEventListener('click', () => { this._showAddVehicle = true; this._render(); });
    const cancelAdd = sr.getElementById('cancelAddVeh');
    if (cancelAdd) cancelAdd.addEventListener('click', () => { this._showAddVehicle = false; this._render(); });

    const saveNewVeh = sr.getElementById('saveNewVeh');
    if (saveNewVeh) {
      saveNewVeh.addEventListener('click', () => {
        const name = sr.getElementById('newVehName').value.trim();
        if (!name) {
          this._flash('Please enter a car name first.');
          return;
        }
        const vehicle = {
          name,
          body_style: sr.getElementById('newVehStyle').value,
          image_url: sr.getElementById('newVehImg').value.trim(),
          charging_state_entity: this._pickerValues['newVehStatus'] || '',
          charging_trigger_states: sr.getElementById('newVehTrigger').value,
          battery_soc_entity: this._pickerValues['newVehSoc'] || '',
          device_tracker_entity: this._pickerValues['newVehTracker'] || '',
          battery_capacity_kwh: Number(sr.getElementById('newVehCap').value) || 75,
          charging_efficiency_pct: Number(sr.getElementById('newVehEff').value) || 90,
          enabled: true,
        };
        this._showAddVehicle = false;
        this._callWs('ev_charge_tracker/add_vehicle', { vehicle }, \`Added "\${name}" and created its Home Assistant entities\`);
      });
    }

    sr.querySelectorAll('[data-edit-veh]').forEach((el) => {
      el.addEventListener('click', () => {
        this._editingVehicleId = el.getAttribute('data-edit-veh');
        this._render();
      });
    });

    const cancelEdit = sr.querySelector('[data-cancel-edit]');
    if (cancelEdit) cancelEdit.addEventListener('click', () => { this._editingVehicleId = null; this._render(); });

    sr.querySelectorAll('[data-save-veh]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-save-veh');
        const vehicle = {
          id,
          name: sr.getElementById('editVehName').value.trim() || 'My EV',
          body_style: sr.getElementById('editVehStyle').value,
          image_url: sr.getElementById('editVehImg').value.trim(),
          charging_state_entity: this._pickerValues['editVehStatus'] || '',
          charging_trigger_states: sr.getElementById('editVehTrigger').value,
          battery_soc_entity: this._pickerValues['editVehSoc'] || '',
          device_tracker_entity: this._pickerValues['editVehTracker'] || '',
          battery_capacity_kwh: Number(sr.getElementById('editVehCap').value) || 75,
          charging_efficiency_pct: Number(sr.getElementById('editVehEff').value) || 90,
          enabled: true,
        };
        this._editingVehicleId = null;
        this._callWs('ev_charge_tracker/update_vehicle', { vehicle }, 'Vehicle updated');
      });
    });

    sr.querySelectorAll('[data-remove-veh]').forEach((el) => {
      el.addEventListener('click', () => {
        this._confirmRemoveId = el.getAttribute('data-remove-veh');
        this._render();
      });
    });
    const cancelRem = sr.querySelector('[data-cancel-remove]');
    if (cancelRem) cancelRem.addEventListener('click', () => { this._confirmRemoveId = null; this._render(); });
    sr.querySelectorAll('[data-confirm-remove]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-confirm-remove');
        this._confirmRemoveId = null;
        this._callWs('ev_charge_tracker/remove_vehicle', { vehicle_id: id }, 'Vehicle and its entities removed');
      });
    });

    // Home Zone
    const saveHome = sr.getElementById('saveHomeBtn');
    if (saveHome) {
      saveHome.addEventListener('click', () => {
        const home_zone = {
          ...this._draftHome,
          zone_entity_id: this._pickerValues['homeZoneEntity'] || 'zone.home',
          label: sr.getElementById('homeLabel').value.trim() || 'Home',
          detection_mode: sr.getElementById('homeMode').value,
          radius_meters: Number(sr.getElementById('homeRadius').value) || 120,
          away_price_per_kwh: Number(sr.getElementById('homeAwayRate').value) || 0,
          track_away_sessions: sr.getElementById('homeTrackAway').checked,
        };
        this._callWs('ev_charge_tracker/save_config', { home_zone }, 'Home geofence saved');
      });
    }

    // Tariffs
    const tariffMode = sr.getElementById('tariffMode');
    if (tariffMode) {
      tariffMode.addEventListener('change', (e) => {
        this._draftTariffs.mode = e.target.value;
        this._render();
      });
    }
    const tariffCurr = sr.getElementById('tariffCurrency');
    if (tariffCurr) {
      tariffCurr.addEventListener('change', (e) => {
        const found = CURRENCIES.find((c) => c.code === e.target.value);
        if (found) {
          this._draftTariffs.currency_code = found.code;
          this._draftTariffs.currency_symbol = found.symbol;
          this._render();
        }
      });
    }
    const tariffFallback = sr.getElementById('tariffFallback');
    if (tariffFallback) {
      tariffFallback.addEventListener('input', (e) => {
        this._draftTariffs.fallback_price_per_kwh = Number(e.target.value) || 0;
      });
    }

    sr.querySelectorAll('[data-wi]').forEach((el) => {
      const idx = Number(el.getAttribute('data-wi'));
      const key = el.getAttribute('data-wk');
      const evt = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, (e) => {
        const val = key === 'price_per_kwh' ? Number(e.target.value) || 0 : e.target.value;
        this._draftTariffs.windows[idx][key] = val;
      });
    });

    sr.querySelectorAll('[data-del-win]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-del-win'));
        this._draftTariffs.windows.splice(idx, 1);
        this._render();
      });
    });

    const addWin = sr.getElementById('addWinBtn');
    if (addWin) {
      addWin.addEventListener('click', () => {
        this._draftTariffs.windows.push({
          id: 'win_' + Date.now().toString(36),
          name: 'New Tariff',
          day_pattern: 'all',
          start_time: '00:00',
          end_time: '04:00',
          price_per_kwh: 0.12,
          custom_days: [],
        });
        this._render();
      });
    }

    const saveTariffs = sr.getElementById('saveTariffsBtn');
    if (saveTariffs) {
      saveTariffs.addEventListener('click', () => {
        if (this._draftTariffs.mode === 'sensor') {
          this._draftTariffs.dynamic_price_entity = this._pickerValues['tariffSensor'] || '';
        }
        this._callWs('ev_charge_tracker/save_config', { tariffs: this._draftTariffs }, 'Tariffs saved');
      });
    }
  }
}

customElements.define('ev-charge-tracker-panel', EVChargeTrackerPanel);
`;

  const readmeMd = `# EV Charge Tracker v${version} — Custom Component

## What changed in v${version}
- **Tidy grouped forms**: Vehicle & Home settings now sit in clean 2/3-column layouts with aligned inputs inside a centered container.
- **Smart Battery % & Binary Sensor hints**: Battery % picker filters to battery/% entities, shows \`—\` instead of \`0%\` when unset, and automatically switches trigger word to \`"on"\` if you pick a \`binary_sensor.*\`.
- **Car pictures on Overview**: Uses custom image URLs / \`/local/\` photos, automatic Home Assistant \`entity_picture\` attributes, or built-in sedan/hatchback/SUV silhouettes.
- **Sessions date selector & graph**: Filter sessions by preset (\`7D\`, \`30D\`, \`This Month\`, \`All\`), custom date range, and vehicle with an interactive daily **Cost / Energy (kWh)** bar chart.
`;

  return [
    {
      path: 'custom_components/ev_charge_tracker/__init__.py',
      language: 'python',
      description: 'Registers panel, WebSocket CRUD commands, & platforms.',
      content: initPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/coordinator.py',
      language: 'python',
      description: 'Dynamic vehicle add/remove, state-only sessions, car pictures & TOU splitter.',
      content: coordinatorPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/www/ev-charge-panel.js',
      language: 'javascript',
      description: 'Tidy sidebar panel with car photos, battery % filter & sessions graph.',
      content: panelJs,
    },
    {
      path: 'custom_components/ev_charge_tracker/config_flow.py',
      language: 'python',
      description: 'Setup flow prompting for your first car name.',
      content: configFlowPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/binary_sensor.py',
      language: 'python',
      description: 'Dynamically registers charging & at-home entities per car.',
      content: binarySensorPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/sensor.py',
      language: 'python',
      description: 'Active rate, monthly cost, and monthly energy sensors.',
      content: sensorPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/const.py',
      language: 'python',
      description: 'Defaults with empty vehicle list & 2 clean tariff windows.',
      content: constPy,
    },
    {
      path: 'custom_components/ev_charge_tracker/manifest.json',
      language: 'json',
      description: 'Home Assistant integration manifest (v1.3.0).',
      content: manifestJson,
    },
    {
      path: 'README.md',
      language: 'markdown',
      description: 'Install & upgrade instructions.',
      content: readmeMd,
    },
  ];
}

export async function downloadIntegrationZip(
  config: AppConfig,
  options: GeneratorOptions = {}
): Promise<void> {
  const files = generateIntegrationFiles(config, options);
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ev_charge_tracker_v1.3.0.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
