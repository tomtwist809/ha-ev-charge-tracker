import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  PlugZap,
  Search,
  Unplug,
} from 'lucide-react';
import {
  AppConfig,
  HAConnectionConfig,
  HAConnectionStatus,
  HAEntityState,
} from '../types/ha';
import {
  buildNativeHelpersList,
  downloadIntegrationZip,
  generateIntegrationFiles,
  slugify,
} from '../utils/haPackageGenerator';

interface IntegrationViewProps {
  appConfig: AppConfig;
  onUpdatePanelSettings: (
    patch: Partial<Pick<AppConfig, 'panelTitle' | 'panelIcon' | 'helperPrefix' | 'useNativeHelpers'>>
  ) => void;
  connectionConfig: HAConnectionConfig;
  connectionStatus: HAConnectionStatus;
  connectionError: string | null;
  entities: Record<string, HAEntityState>;
  onConnect: (cfg: HAConnectionConfig) => void;
  onDisconnect: () => void;
}

export const IntegrationView: React.FC<IntegrationViewProps> = ({
  appConfig,
  onUpdatePanelSettings,
  connectionConfig,
  connectionStatus,
  connectionError,
  entities,
  onConnect,
  onDisconnect,
}) => {
  const [subTab, setSubTab] = useState<'component' | 'helpers' | 'connect'>('component');
  const [helperFilter, setHelperFilter] = useState<'all' | 'vehicle' | 'home' | 'tariff' | 'session'>('all');
  const [helperSearch, setHelperSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState(connectionConfig.url);
  const [draftToken, setDraftToken] = useState(connectionConfig.token);
  const [rememberToken, setRememberToken] = useState(connectionConfig.rememberToken);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [includePreviewVehicles, setIncludePreviewVehicles] = useState(false);

  const files = useMemo(
    () => generateIntegrationFiles(appConfig, { includePreviewVehicles }),
    [appConfig, includePreviewVehicles]
  );
  const [selectedPath, setSelectedPath] = useState(files[0].path);
  const activeFile = files.find((f) => f.path === selectedPath) || files[0];

  const allHelpers = useMemo(() => buildNativeHelpersList(appConfig), [appConfig]);

  const filteredHelpers = useMemo(() => {
    const q = helperSearch.trim().toLowerCase();
    return allHelpers.filter((h) => {
      if (helperFilter !== 'all' && h.category !== helperFilter) return false;
      if (!q) return true;
      return (
        h.entityId.toLowerCase().includes(q) ||
        h.name.toLowerCase().includes(q) ||
        h.domain.toLowerCase().includes(q) ||
        h.purpose.toLowerCase().includes(q)
      );
    });
  }, [allHelpers, helperFilter, helperSearch]);

  const entityCounts = useMemo(() => {
    const all = Object.keys(entities);
    return {
      total: all.length,
      sensors: all.filter((id) => id.startsWith('sensor.')).length,
      binary: all.filter((id) => id.startsWith('binary_sensor.')).length,
      helpers: all.filter((id) =>
        ['input_number.', 'input_boolean.', 'input_datetime.', 'input_select.', 'input_text.'].some((p) =>
          id.startsWith(p)
        )
      ).length,
      trackers: all.filter((id) => id.startsWith('device_tracker.') || id.startsWith('person.')).length,
      zones: all.filter((id) => id.startsWith('zone.')).length,
    };
  }, [entities]);

  const handleCopyText = async (text: string, key: string, mode: 'id' | 'file') => {
    try {
      await navigator.clipboard.writeText(text);
      if (mode === 'id') {
        setCopiedId(key);
        setTimeout(() => setCopiedId(null), 1500);
      } else {
        setCopiedPath(key);
        setTimeout(() => setCopiedPath(null), 1800);
      }
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      await downloadIntegrationZip(appConfig, { includePreviewVehicles });
    } finally {
      setDownloading(false);
    }
  };

  const handleSubmitConnect = (e: React.FormEvent) => {
    e.preventDefault();
    onConnect({
      url: draftUrl.trim(),
      token: draftToken.trim(),
      rememberToken,
      autoConnect: rememberToken,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Custom component &amp; sidebar panel
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
            Drop-in <span className="font-mono">custom_components/ev_charge_tracker/</span>{' '}
            integration with its own sidebar Web Component — no Lovelace YAML and no{' '}
            <span className="font-mono">configuration.yaml</span> edits required.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {([
            { id: 'component', label: 'Custom component' },
            { id: 'helpers', label: 'Optional helpers' },
            { id: 'connect', label: 'Live HA' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id
                  ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Shared Settings & Download Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Sidebar panel title
            </label>
            <input
              type="text"
              value={appConfig.panelTitle}
              onChange={(e) => onUpdatePanelSettings({ panelTitle: e.target.value })}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Sidebar icon
            </label>
            <input
              type="text"
              value={appConfig.panelIcon}
              onChange={(e) => onUpdatePanelSettings({ panelIcon: e.target.value })}
              className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Helper prefix (optional)
            </label>
            <input
              type="text"
              value={appConfig.helperPrefix}
              onChange={(e) =>
                onUpdatePanelSettings({ helperPrefix: slugify(e.target.value) || 'ev_charge' })
              }
              className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-40"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Packaging zip...' : 'Download component v1.1.0 (.zip)'}
        </button>

        <label className="w-full inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none pt-1 border-t border-slate-100 dark:border-[#243041]">
          <input
            type="checkbox"
            checked={includePreviewVehicles}
            onChange={(e) => setIncludePreviewVehicles(e.target.checked)}
            className="w-4 h-4 rounded accent-sky-600"
          />
          <span>
            Pre-seed vehicles from this preview (leave unchecked so Home Assistant prompts you for
            your own car names)
          </span>
        </label>
      </div>

      {/* TAB 1: Full Custom Component Files */}
      {subTab === 'component' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#243041] p-3 space-y-1 bg-slate-50/50 dark:bg-[#111722]">
            {files.map((file) => {
              const fileName = file.path.split('/').pop() || file.path;
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-xs font-medium truncate">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{fileName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-5 truncate">
                    {file.description}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 flex flex-col min-w-0">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#243041] flex items-center justify-between gap-3 shrink-0">
              <span className="font-mono text-xs text-slate-700 dark:text-slate-300 truncate">
                {activeFile.path}
              </span>
              <button
                type="button"
                onClick={() => handleCopyText(activeFile.content, activeFile.path, 'file')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy file
                  </>
                )}
              </button>
            </div>
            <pre className="flex-1 p-4 overflow-auto text-[12px] leading-relaxed font-mono bg-[#0E131B] text-slate-100 max-h-[560px]">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: Optional Native Helpers */}
      {subTab === 'helpers' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-[#243041] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Optional Home Assistant helper overrides
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                The component works standalone out of the box. If you create any of these helpers in
                Settings → Helpers, the coordinator picks up their live values automatically.
              </p>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 dark:border-[#243041] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={helperSearch}
                onChange={(e) => setHelperSearch(e.target.value)}
                placeholder="Filter entity ID or role..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {(['all', 'vehicle', 'home', 'tariff', 'session'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setHelperFilter(cat)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    helperFilter === cat
                      ? 'bg-white dark:bg-[#151C27] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#243041] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Entity ID</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Current Value</th>
                  <th className="py-3 px-4">How the component uses it</th>
                  <th className="py-3 px-5 text-right w-20">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {filteredHelpers.map((helper) => (
                  <tr
                    key={helper.entityId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-5 font-mono text-[11px] text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {helper.entityId}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {helper.domain}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {helper.currentValue}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {helper.purpose}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleCopyText(helper.entityId, helper.entityId, 'id')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {copiedId === helper.entityId ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            ID
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Live Home Assistant Connection */}
      {subTab === 'connect' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmitConnect}
            className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-5"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connect directly to your Home Assistant
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Connections run directly from your browser via Home Assistant&apos;s REST and
                WebSocket APIs to discover your real car entities, zones, and existing helpers.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Home Assistant URL
              </label>
              <input
                type="url"
                required
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="https://your-instance.ui.nabu.casa"
                className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Long-Lived Access Token
              </label>
              <input
                type="password"
                required
                value={draftToken}
                onChange={(e) => setDraftToken(e.target.value)}
                placeholder="Paste token from Profile -> Security -> Long-Lived Access Tokens"
                className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberToken}
                onChange={(e) => setRememberToken(e.target.checked)}
                className="w-4 h-4 rounded accent-sky-600"
              />
              Remember URL &amp; token in this browser only
            </label>

            {connectionError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                {connectionError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={connectionStatus === 'connecting'}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <PlugZap className="w-4 h-4" />
                {connectionStatus === 'connecting' ? 'Connecting...' : 'Connect & load entities'}
              </button>

              {connectionStatus !== 'disconnected' && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Unplug className="w-4 h-4" />
                  Disconnect (return to demo)
                </button>
              )}
            </div>
          </form>

          <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-[#243041] bg-white dark:bg-[#151C27] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Entity catalog
              </h3>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {connectionStatus === 'connected' ? 'Live HA' : 'Demo entities'}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs tabular-nums">
              {[
                { label: 'Total available entities', value: entityCounts.total },
                { label: 'Sensors (status, SoC, range, rate)', value: entityCounts.sensors },
                { label: 'Binary sensors (charging flags)', value: entityCounts.binary },
                { label: 'Native helpers (input_*)', value: entityCounts.helpers },
                { label: 'Device trackers / persons', value: entityCounts.trackers },
                { label: 'Zones', value: entityCounts.zones },
              ].map((row) => (
                <div key={row.label} className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
