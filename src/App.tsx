import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Menu } from 'lucide-react';
import {
  ActiveSessionState,
  AppConfig,
  ChargingSession,
  HAConnectionConfig,
  HAConnectionStatus,
  HAEntityState,
  HomeZoneConfig,
  NavTab,
  TariffConfig,
  TariffWindow,
  VehicleProfile,
} from './types/ha';
import {
  buildInitialSessions,
  DEFAULT_APP_CONFIG,
  INITIAL_DEMO_ENTITIES,
  SEDAN_IMAGE,
  SUV_IMAGE,
} from './data/defaults';
import {
  buildSessionTariffSlices,
  estimateKwhFromSoc,
  evaluateVehicleHomeStatus,
  isVehicleChargingByState,
} from './utils/energyMath';
import { fetchHomeAssistantStates, HomeAssistantSocket } from './utils/haClient';
import { downloadIntegrationZip } from './utils/haPackageGenerator';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { SessionsView } from './components/SessionsView';
import { VehiclesView } from './components/VehiclesView';
import { HomeZoneView } from './components/HomeZoneView';
import { TariffsView } from './components/TariffsView';
import { IntegrationView } from './components/IntegrationView';

const STORAGE_CONFIG_KEY = 'ev_charge_tracker_config_v1';
const STORAGE_SESSIONS_KEY = 'ev_charge_tracker_sessions_v1';
const STORAGE_THEME_KEY = 'ev_charge_tracker_theme_v1';
const STORAGE_HA_CONN_KEY = 'ev_charge_tracker_ha_conn_v1';

const TAB_TITLES: Record<NavTab, { title: string; breadcrumb: string }> = {
  overview: { title: 'Charging Dashboard', breadcrumb: 'Overview' },
  sessions: { title: 'Charging Sessions', breadcrumb: 'Sessions' },
  vehicles: { title: 'Vehicle Entities', breadcrumb: 'Vehicles' },
  home: { title: 'Home Zone', breadcrumb: 'Home Zone' },
  tariffs: { title: 'Energy Tariffs', breadcrumb: 'Energy Tariffs' },
  integration: { title: 'HA Integration', breadcrumb: 'Integration' },
};

function loadSavedJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const [appConfig, setAppConfig] = useState<AppConfig>(() => ({
    ...DEFAULT_APP_CONFIG,
    ...loadSavedJson<Partial<AppConfig>>(STORAGE_CONFIG_KEY, DEFAULT_APP_CONFIG),
  }));

  const [sessions, setSessions] = useState<ChargingSession[]>(() =>
    loadSavedJson<ChargingSession[]>(
      STORAGE_SESSIONS_KEY,
      buildInitialSessions(DEFAULT_APP_CONFIG.tariffs, DEFAULT_APP_CONFIG.homeZone)
    )
  );

  const [entities, setEntities] = useState<Record<string, HAEntityState>>(INITIAL_DEMO_ENTITIES);

  const [activeSessions, setActiveSessions] = useState<Record<string, ActiveSessionState>>(() => ({
    'veh-polestar-4': {
      vehicleId: 'veh-polestar-4',
      sessionId: 'active-polestar-demo',
      startTime: new Date(Date.now() - 74 * 60_000).toISOString(),
      startSoc: 44,
      atHome: true,
      homeDistanceMeters: 21,
      triggerState: 'charging',
      events: [
        {
          timestamp: new Date(Date.now() - 74 * 60_000).toISOString(),
          entityId: 'sensor.polestar_4_charge_status',
          fromState: 'plugged_in',
          toState: 'charging',
          note: 'State matched trigger "charging" (power draw ignored)',
        },
      ],
    },
  }));

  const [connectionConfig, setConnectionConfig] = useState<HAConnectionConfig>(() =>
    loadSavedJson<HAConnectionConfig>(STORAGE_HA_CONN_KEY, {
      url: '',
      token: '',
      rememberToken: false,
      autoConnect: false,
    })
  );
  const [connectionStatus, setConnectionStatus] = useState<HAConnectionStatus>('disconnected');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const socketRef = useRef<HomeAssistantSocket | null>(null);

  const [now, setNow] = useState<Date>(() => new Date());

  // Keep clock updated every 30s for live elapsed timers & TOU rate indicator
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  }, [theme]);

  // Persist app config & sessions
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(appConfig));
    } catch {
      // Storage quota ignored
    }
  }, [appConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
    } catch {
      // Storage quota ignored
    }
  }, [sessions]);

  // Refs for latest state inside WebSocket callback
  const configRef = useRef(appConfig);
  const entitiesRef = useRef(entities);
  const activeSessionsRef = useRef(activeSessions);
  useEffect(() => {
    configRef.current = appConfig;
  }, [appConfig]);
  useEffect(() => {
    entitiesRef.current = entities;
  }, [entities]);
  useEffect(() => {
    activeSessionsRef.current = activeSessions;
  }, [activeSessions]);

  /**
   * Core state-based charging lifecycle handler.
   * Starts a session when a vehicle's charging entity transitions into a trigger state
   * (default: "charging"), and closes it with tariff-split cost calculation when it leaves.
   * Never reads power/energy draw sensors.
   */
  const processChargingStateTransition = useCallback(
    (
      entityId: string,
      fromState: string,
      toState: string,
      nextEntitiesMap: Record<string, HAEntityState>,
      source: 'simulator' | 'home_assistant'
    ) => {
      const cfg = configRef.current;
      const matchingVehicles = cfg.vehicles.filter(
        (v) => v.enabled && v.chargingStateEntity === entityId
      );
      if (matchingVehicles.length === 0) return;

      const eventIso = new Date().toISOString();

      matchingVehicles.forEach((vehicle) => {
        const wasCharging = Boolean(activeSessionsRef.current[vehicle.id]);
        const isCharging = isVehicleChargingByState(vehicle, toState);
        const socRaw = parseFloat(nextEntitiesMap[vehicle.batterySocEntity]?.state ?? '0');
        const currentSoc = Number.isNaN(socRaw) ? 0 : Math.round(socRaw);

        if (isCharging && !wasCharging) {
          const homeCheck = evaluateVehicleHomeStatus(vehicle, cfg.homeZone, nextEntitiesMap);
          if (!homeCheck.atHome && !cfg.homeZone.trackAwaySessions) return;

          setActiveSessions((prev) => ({
            ...prev,
            [vehicle.id]: {
              vehicleId: vehicle.id,
              sessionId: `sess-${Date.now()}`,
              startTime: eventIso,
              startSoc: currentSoc,
              atHome: homeCheck.atHome,
              homeDistanceMeters: homeCheck.distanceMeters,
              triggerState: toState,
              events: [
                {
                  timestamp: eventIso,
                  entityId,
                  fromState,
                  toState,
                  note: `State matched "${toState}" (power draw ignored)`,
                },
              ],
            },
          }));
        } else if (!isCharging && wasCharging) {
          const active = activeSessionsRef.current[vehicle.id];
          if (!active) return;

          const endSoc = currentSoc >= active.startSoc ? currentSoc : active.startSoc;
          const kwhAdded = estimateKwhFromSoc(
            active.startSoc,
            endSoc,
            vehicle.batteryCapacityKwh,
            vehicle.chargingEfficiencyPct
          );

          const { slices, totalCost, avgPricePerKwh, durationMinutes } = buildSessionTariffSlices(
            active.startTime,
            eventIso,
            kwhAdded,
            cfg.tariffs,
            nextEntitiesMap,
            active.atHome,
            cfg.homeZone.awayPricePerKwh
          );

          const completed: ChargingSession = {
            id: active.sessionId,
            vehicleId: vehicle.id,
            vehicleName: vehicle.name,
            startTime: active.startTime,
            endTime: eventIso,
            startSoc: active.startSoc,
            endSoc,
            kwhAdded,
            totalCost,
            avgPricePerKwh,
            durationMinutes,
            atHome: active.atHome,
            homeDistanceMeters: active.homeDistanceMeters,
            triggerState: active.triggerState,
            endReason: `Status changed to "${toState}"`,
            slices,
            events: [
              ...active.events,
              {
                timestamp: eventIso,
                entityId,
                fromState,
                toState,
                note: `Session stopped on state "${toState}"`,
              },
            ],
            source,
          };

          setSessions((prev) => [completed, ...prev]);
          setActiveSessions((prev) => {
            const copy = { ...prev };
            delete copy[vehicle.id];
            return copy;
          });
          setSelectedSessionId(completed.id);
        }
      });
    },
    []
  );

  // Live HA connection handlers
  const handleDisconnect = useCallback(() => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setConnectionStatus('disconnected');
    setConnectionError(null);
    setEntities(INITIAL_DEMO_ENTITIES);
  }, []);

  const handleConnect = useCallback(
    async (cfg: HAConnectionConfig) => {
      socketRef.current?.disconnect();
      setConnectionConfig(cfg);
      setConnectionStatus('connecting');
      setConnectionError(null);

      if (cfg.rememberToken) {
        localStorage.setItem(STORAGE_HA_CONN_KEY, JSON.stringify(cfg));
      } else {
        localStorage.removeItem(STORAGE_HA_CONN_KEY);
      }

      try {
        const fetched = await fetchHomeAssistantStates(cfg.url, cfg.token);
        setEntities(fetched);

        const socket = new HomeAssistantSocket(cfg.url, cfg.token, {
          onAuthenticated: () => {
            setConnectionStatus('connected');
            setConnectionError(null);
          },
          onStateChanged: (entityId, newState, oldState) => {
            if (!newState) return;
            setEntities((prev) => {
              const updated = { ...prev, [entityId]: newState };
              processChargingStateTransition(
                entityId,
                oldState?.state ?? 'unknown',
                newState.state,
                updated,
                'home_assistant'
              );
              return updated;
            });
          },
          onError: (msg) => {
            setConnectionStatus('error');
            setConnectionError(msg);
          },
          onClose: () => {
            setConnectionStatus((cur) => (cur === 'connected' ? 'disconnected' : cur));
          },
        });
        socketRef.current = socket;
        socket.connect();
      } catch (err) {
        setConnectionStatus('error');
        setConnectionError(
          err instanceof Error ? err.message : 'Unable to reach Home Assistant.'
        );
      }
    },
    [processChargingStateTransition]
  );

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  // Simulator controls (only active when not connected to live HA)
  const handleSimulateVehicleState = (vehicleId: string, nextState: string) => {
    const vehicle = appConfig.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return;
    const entityId = vehicle.chargingStateEntity;
    const existing = entitiesRef.current[entityId];
    const fromState = existing?.state ?? 'unknown';
    if (fromState.toLowerCase() === nextState.toLowerCase()) return;

    const updatedEntity: HAEntityState = {
      entity_id: entityId,
      state: nextState,
      attributes: existing?.attributes ?? { friendly_name: `${vehicle.name} Charging State` },
      last_changed: new Date().toISOString(),
    };

    const nextMap = { ...entitiesRef.current, [entityId]: updatedEntity };
    setEntities(nextMap);
    processChargingStateTransition(entityId, fromState, nextState, nextMap, 'simulator');
  };

  const handleSimulateVehicleLocation = (vehicleId: string, atHome: boolean) => {
    const vehicle = appConfig.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return;
    const entityId = vehicle.deviceTrackerEntity;
    const existing = entitiesRef.current[entityId];

    const updatedEntity: HAEntityState = {
      entity_id: entityId,
      state: atHome ? 'home' : 'not_home',
      attributes: {
        ...(existing?.attributes ?? { friendly_name: `${vehicle.name} Location` }),
        latitude: atHome
          ? appConfig.homeZone.latitude + 0.00015
          : appConfig.homeZone.latitude + 0.0038,
        longitude: atHome
          ? appConfig.homeZone.longitude - 0.00018
          : appConfig.homeZone.longitude + 0.0032,
      },
      last_changed: new Date().toISOString(),
    };

    setEntities((prev) => ({ ...prev, [entityId]: updatedEntity }));
  };

  const handleSimulateSocStep = (vehicleId: string, deltaPct: number) => {
    const vehicle = appConfig.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return;
    const entityId = vehicle.batterySocEntity;
    const existing = entitiesRef.current[entityId];
    const current = parseFloat(existing?.state ?? '50');
    const nextSoc = Math.min(100, Math.round((Number.isNaN(current) ? 50 : current) + deltaPct));
    setEntities((prev) => ({
      ...prev,
      [entityId]: {
        entity_id: entityId,
        state: String(nextSoc),
        attributes: existing?.attributes ?? {
          friendly_name: `${vehicle.name} Battery`,
          unit_of_measurement: '%',
        },
        last_changed: new Date().toISOString(),
      },
    }));
  };

  // Config mutators
  const updateVehicle = (id: string, patch: Partial<VehicleProfile>) => {
    setAppConfig((prev) => ({
      ...prev,
      vehicles: prev.vehicles.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }));
  };

  const addVehicle = () => {
    const idx = appConfig.vehicles.length + 1;
    const newVeh: VehicleProfile = {
      id: `veh-${Date.now()}`,
      name: `EV Vehicle ${idx}`,
      enabled: true,
      imageUrl: idx % 2 === 0 ? SUV_IMAGE : SEDAN_IMAGE,
      bodyStyle: idx % 2 === 0 ? 'suv' : 'sedan',
      batteryCapacityKwh: 77,
      chargingEfficiencyPct: 90,
      chargingStateEntity: 'sensor.ioniq_5_charging_status',
      chargingTriggerStates: 'charging',
      batterySocEntity: 'sensor.ioniq_5_battery',
      rangeEntity: '',
      deviceTrackerEntity: 'device_tracker.ioniq_5_location',
      odometerEntity: '',
    };
    setAppConfig((prev) => ({ ...prev, vehicles: [...prev.vehicles, newVeh] }));
  };

  const removeVehicle = (id: string) => {
    setAppConfig((prev) => ({
      ...prev,
      vehicles: prev.vehicles.filter((v) => v.id !== id),
    }));
  };

  const updateHomeZone = (patch: Partial<HomeZoneConfig>) => {
    setAppConfig((prev) => ({ ...prev, homeZone: { ...prev.homeZone, ...patch } }));
  };

  const updateTariffs = (patch: Partial<TariffConfig>) => {
    setAppConfig((prev) => ({ ...prev, tariffs: { ...prev.tariffs, ...patch } }));
  };

  const addTariffWindow = () => {
    const newWin: TariffWindow = {
      id: `tar-${Date.now()}`,
      name: 'New Rate Band',
      tier: 'off_peak',
      startTime: '00:00',
      endTime: '04:00',
      pricePerKwh: 0.14,
      dayPattern: 'all',
      customDays: [],
    };
    setAppConfig((prev) => ({
      ...prev,
      tariffs: { ...prev.tariffs, windows: [...prev.tariffs.windows, newWin] },
    }));
  };

  const updateTariffWindow = (id: string, patch: Partial<TariffWindow>) => {
    setAppConfig((prev) => ({
      ...prev,
      tariffs: {
        ...prev.tariffs,
        windows: prev.tariffs.windows.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      },
    }));
  };

  const deleteTariffWindow = (id: string) => {
    setAppConfig((prev) => ({
      ...prev,
      tariffs: {
        ...prev.tariffs,
        windows: prev.tariffs.windows.filter((w) => w.id !== id),
      },
    }));
  };

  const activeChargingCount = useMemo(
    () =>
      appConfig.vehicles.filter(
        (v) =>
          v.enabled &&
          isVehicleChargingByState(v, entities[v.chargingStateEntity]?.state)
      ).length,
    [appConfig.vehicles, entities]
  );

  const isLiveHA = connectionStatus === 'connected';
  const meta = TAB_TITLES[activeTab];

  return (
    <div className="min-h-screen flex bg-[#F4F6F8] dark:bg-[#0E131B] text-[#0F172A] dark:text-[#F1F5F9]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        connectionStatus={connectionStatus}
        panelTitle={appConfig.panelTitle}
        activeChargingCount={activeChargingCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-[#243041] bg-[#F4F6F8]/90 dark:bg-[#0E131B]/90 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open side panel"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
                Home Assistant
              </span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {meta.breadcrumb}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => downloadIntegrationZip(appConfig)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-500 hover:bg-slate-800 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download Component</span>
            <span className="sm:hidden">Export</span>
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === 'overview' && (
            <OverviewView
              vehicles={appConfig.vehicles}
              entities={entities}
              homeZone={appConfig.homeZone}
              tariffs={appConfig.tariffs}
              sessions={sessions}
              activeSessions={activeSessions}
              now={now}
              isLiveHA={isLiveHA}
              onSimulateVehicleState={handleSimulateVehicleState}
              onSimulateVehicleLocation={handleSimulateVehicleLocation}
              onSimulateSocStep={handleSimulateSocStep}
              onNavigate={setActiveTab}
              onSelectSession={setSelectedSessionId}
            />
          )}

          {activeTab === 'sessions' && (
            <SessionsView
              sessions={sessions}
              vehicles={appConfig.vehicles}
              homeZone={appConfig.homeZone}
              tariffs={appConfig.tariffs}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
              onDeleteSession={(id) =>
                setSessions((prev) => prev.filter((s) => s.id !== id))
              }
            />
          )}

          {activeTab === 'vehicles' && (
            <VehiclesView
              vehicles={appConfig.vehicles}
              entities={entities}
              homeZone={appConfig.homeZone}
              onUpdateVehicle={updateVehicle}
              onAddVehicle={addVehicle}
              onRemoveVehicle={removeVehicle}
            />
          )}

          {activeTab === 'home' && (
            <HomeZoneView
              homeZone={appConfig.homeZone}
              vehicles={appConfig.vehicles}
              entities={entities}
              tariffs={appConfig.tariffs}
              helperPrefix={appConfig.helperPrefix}
              onUpdateHomeZone={updateHomeZone}
              onSimulateVehicleLocation={handleSimulateVehicleLocation}
              isLiveHA={isLiveHA}
            />
          )}

          {activeTab === 'tariffs' && (
            <TariffsView
              tariffs={appConfig.tariffs}
              entities={entities}
              onUpdateTariffs={updateTariffs}
              onAddWindow={addTariffWindow}
              onUpdateWindow={updateTariffWindow}
              onDeleteWindow={deleteTariffWindow}
            />
          )}

          {activeTab === 'integration' && (
            <IntegrationView
              appConfig={appConfig}
              onUpdatePanelSettings={(patch) =>
                setAppConfig((prev) => ({ ...prev, ...patch }))
              }
              connectionConfig={connectionConfig}
              connectionStatus={connectionStatus}
              connectionError={connectionError}
              entities={entities}
              onConnect={handleConnect}
              onDisconnect={handleDisconnect}
            />
          )}
        </main>
      </div>
    </div>
  );
}
