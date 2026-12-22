import React, { useMemo, useState, useRef, useEffect } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { HAEntityState } from '../types/ha';

interface EntityPickerProps {
  label: string;
  value: string;
  entities: Record<string, HAEntityState>;
  domainFilter?: string[];
  placeholder?: string;
  helperText?: string;
  onChange: (entityId: string) => void;
}

export const EntityPicker: React.FC<EntityPickerProps> = ({
  label,
  value,
  entities,
  domainFilter,
  placeholder = 'Select entity...',
  helperText,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const options = useMemo(() => {
    const list = Object.values(entities).filter((e) => {
      if (domainFilter && domainFilter.length > 0) {
        const domain = e.entity_id.split('.')[0];
        if (!domainFilter.includes(domain)) return false;
      }
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return (
        e.entity_id.toLowerCase().includes(q) ||
        (e.attributes?.friendly_name || '').toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => a.entity_id.localeCompare(b.entity_id));
  }, [entities, domainFilter, query]);

  const currentEntity = entities[value];

  return (
    <div ref={wrapperRef} className="relative">
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-colors"
      >
        <div className="min-w-0">
          {value ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                {value}
              </span>
              {currentEntity && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {currentEntity.state}
                  {currentEntity.attributes?.unit_of_measurement
                    ? ` ${currentEntity.attributes.unit_of_measurement}`
                    : ''}
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs text-slate-400">{placeholder}</span>
          )}
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {helperText && (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{helperText}</p>
      )}

      {open && (
        <div className="absolute z-30 mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search entity ID or name..."
              className="w-full text-xs bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {options.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No matching entities.
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(query.trim());
                      setOpen(false);
                      setQuery('');
                    }}
                    className="block mx-auto mt-2 text-sky-600 dark:text-sky-400 font-medium hover:underline"
                  >
                    Use custom ID "{query.trim()}"
                  </button>
                )}
              </div>
            ) : (
              options.map((entity) => {
                const selected = entity.entity_id === value;
                return (
                  <button
                    key={entity.entity_id}
                    type="button"
                    onClick={() => {
                      onChange(entity.entity_id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                      selected ? 'bg-sky-50 dark:bg-sky-950/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {entity.attributes?.friendly_name || entity.entity_id}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {entity.state}
                        {entity.attributes?.unit_of_measurement
                          ? ` ${entity.attributes.unit_of_measurement}`
                          : ''}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {entity.entity_id}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
