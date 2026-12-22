import React from 'react';
import {
  Activity,
  Car,
  Clock,
  Home,
  LayoutDashboard,
  Moon,
  PlugZap,
  Sun,
  X,
} from 'lucide-react';
import { HAConnectionStatus, NavTab } from '../types/ha';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  connectionStatus: HAConnectionStatus;
  panelTitle: string;
  activeChargingCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'sessions', label: 'Sessions', icon: Activity },
  { id: 'vehicles', label: 'Vehicles', icon: Car },
  { id: 'home', label: 'Home Zone', icon: Home },
  { id: 'tariffs', label: 'Energy Tariffs', icon: Clock },
  { id: 'integration', label: 'HA Integration', icon: PlugZap },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  connectionStatus,
  panelTitle,
  activeChargingCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const connectionLabel =
    connectionStatus === 'connected'
      ? 'Live HA connected'
      : connectionStatus === 'connecting'
        ? 'Connecting to HA'
        : connectionStatus === 'error'
          ? 'Connection error'
          : 'Demo entities active';

  const content = (
    <aside className="flex flex-col h-full w-60 bg-white dark:bg-[#151C27] border-r border-slate-200 dark:border-[#243041] select-none">
      {/* Brand / Side Panel Title */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-[#243041] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectTab('overview');
            onCloseMobile();
          }}
          className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {panelTitle || 'EV Charging'}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation links */}
      <nav aria-label="Side panel navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectTab(id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                active
                  ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              {id === 'overview' && activeChargingCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  {activeChargingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom real status & theme switcher */}
      <div className="px-4 py-4 border-t border-slate-200 dark:border-[#243041] space-y-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectTab('integration');
            onCloseMobile();
          }}
          className="w-full text-left flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                connectionStatus === 'connected'
                  ? 'bg-emerald-500'
                  : connectionStatus === 'error'
                    ? 'bg-rose-500'
                    : connectionStatus === 'connecting'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
              }`}
            />
            <span className="truncate">{connectionLabel}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
        >
          <span>{theme === 'dark' ? 'Dark theme' : 'Light theme'}</span>
          {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent side panel */}
      <div className="hidden lg:block h-screen sticky top-0 shrink-0">{content}</div>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
};
