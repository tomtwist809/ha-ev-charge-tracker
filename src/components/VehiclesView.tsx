import React from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { HAEntityState, HomeZoneConfig, VehicleProfile } from '../types/ha';
import {
  evaluateVehicleHomeStatus,
  isVehicleChargingByState,
} from '../utils/energyMath';
import { SEDAN_IMAGE, SUV_IMAGE } from '../data/defaults';
import { EntityPicker } from './EntityPicker';

interface VehiclesViewProps {
  vehicles: VehicleProfile[];
  entities: Record<string, HAEntityState>;
  homeZone: HomeZoneConfig;
  onUpdateVehicle: (id: string, patch: Partial<VehicleProfile>) => void;
  onAddVehicle: () => void;
  onRemoveVehicle: (id: string) => void;
}

export const VehiclesView: React.FC<VehiclesViewProps> = ({
  vehicles,
  entities,
  homeZone,
  onUpdateVehicle,
  onAddVehicle,
  onRemoveVehicle,
}) => {
  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Vehicle entities
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
            Map each car to its Home Assistant entities. Sessions start and stop strictly when the
            selected charging status entity matches your trigger state (default{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">"charging"</span>) —
            power draw sensors are never used.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddVehicle}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add vehicle
        </button>
      </div>

      {/* Vehicle Configuration Cards */}
      <div className="space-y-5">
        {vehicles.map((vehicle) => {
          const currentStatus = entities[vehicle.chargingStateEntity]?.state ?? 'unavailable';
          const isCharging = isVehicleChargingByState(vehicle, currentStatus);
          const homeCheck = evaluateVehicleHomeStatus(vehicle, homeZone, entities);
          const socVal = entities[vehicle.batterySocEntity]?.state ?? '--';

          return (
            <article
              key={vehicle.id}
              className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden"
            >
              {/* Top row */}
              <div className="px-6 py-4 border-b border-slate-100 dark:border-[#243041] flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onUpdateVehicle(vehicle.id, { enabled: !vehicle.enabled })}
                    aria-label={vehicle.enabled ? 'Disable vehicle tracking' : 'Enable vehicle tracking'}
                    className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                      vehicle.enabled
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-transparent'
                    }`}
                  >
                    {vehicle.enabled && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <input
                    type="text"
                    value={vehicle.name}
                    onChange={(e) => onUpdateVehicle(vehicle.id, { name: e.target.value })}
                    className="text-base font-semibold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 rounded px-1 -ml-1 min-w-0 flex-1 max-w-xs"
                  />
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                  <span
                    className={`font-medium ${
                      isCharging
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isCharging ? `Matched: "${currentStatus}"` : `Idle: "${currentStatus}"`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">SoC {socVal}%</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {homeCheck.atHome ? `At ${homeZone.label}` : 'Away'}
                  </span>
                  {vehicles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveVehicle(vehicle.id)}
                      aria-label={`Remove ${vehicle.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Entity mapping grid */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                <EntityPicker
                  label="Charging status entity (trigger)"
                  value={vehicle.chargingStateEntity}
                  entities={entities}
                  domainFilter={['sensor', 'binary_sensor']}
                  helperText="Only this entity's state determines charging on/off."
                  onChange={(entityId) =>
                    onUpdateVehicle(vehicle.id, { chargingStateEntity: entityId })
                  }
                />

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    State value(s) treated as charging
                  </label>
                  <input
                    type="text"
                    value={vehicle.chargingTriggerStates}
                    onChange={(e) =>
                      onUpdateVehicle(vehicle.id, { chargingTriggerStates: e.target.value })
                    }
                    placeholder="charging"
                    className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Case-insensitive, comma-separated (e.g. charging, on).
                  </p>
                </div>

                <EntityPicker
                  label="Location / device tracker entity"
                  value={vehicle.deviceTrackerEntity}
                  entities={entities}
                  domainFilter={['device_tracker', 'person']}
                  helperText="Used to verify whether the car is inside your Home zone."
                  onChange={(entityId) =>
                    onUpdateVehicle(vehicle.id, { deviceTrackerEntity: entityId })
                  }
                />

                <EntityPicker
                  label="Battery SoC entity (%)"
                  value={vehicle.batterySocEntity}
                  entities={entities}
                  domainFilter={['sensor']}
                  helperText="Calculates estimated kWh added without a wattage meter."
                  onChange={(entityId) =>
                    onUpdateVehicle(vehicle.id, { batterySocEntity: entityId })
                  }
                />

                <EntityPicker
                  label="Range entity (optional)"
                  value={vehicle.rangeEntity}
                  entities={entities}
                  domainFilter={['sensor']}
                  onChange={(entityId) => onUpdateVehicle(vehicle.id, { rangeEntity: entityId })}
                />

                <EntityPicker
                  label="Odometer entity (optional)"
                  value={vehicle.odometerEntity}
                  entities={entities}
                  domainFilter={['sensor']}
                  onChange={(entityId) =>
                    onUpdateVehicle(vehicle.id, { odometerEntity: entityId })
                  }
                />
              </div>

              {/* Battery capacity, efficiency, and body style */}
              <div className="px-6 py-4 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-100 dark:border-[#243041] grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Usable battery capacity (kWh)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={250}
                    step={0.5}
                    value={vehicle.batteryCapacityKwh}
                    onChange={(e) =>
                      onUpdateVehicle(vehicle.id, {
                        batteryCapacityKwh: Math.max(10, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    AC charging efficiency (%)
                  </label>
                  <input
                    type="number"
                    min={65}
                    max={100}
                    step={1}
                    value={vehicle.chargingEfficiencyPct}
                    onChange={(e) =>
                      onUpdateVehicle(vehicle.id, {
                        chargingEfficiencyPct: Math.min(100, Math.max(65, Number(e.target.value) || 90)),
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Wall-to-battery energy retained (loss is heat). Set 100% for battery % only.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Vehicle silhouette
                  </label>
                  <div className="inline-flex w-full p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                    {(['sedan', 'suv'] as const).map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() =>
                          onUpdateVehicle(vehicle.id, {
                            bodyStyle: style,
                            imageUrl: style === 'sedan' ? SEDAN_IMAGE : SUV_IMAGE,
                          })
                        }
                        className={`flex-1 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                          vehicle.bodyStyle === style
                            ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
