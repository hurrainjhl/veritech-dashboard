/**
 * GraphsHub — All three graph views on one page with tab navigation.
 * Accessible via /graphs or /cases/:id/graphs
 */
import { lazy, Suspense, useState } from 'react';
import { Network, Wifi, MapPin } from 'lucide-react';

const KnowledgeGraph = lazy(() =>
  import('./KnowledgeGraph').then((module) => ({ default: module.KnowledgeGraph })),
);
const NetworkGraph = lazy(() =>
  import('./NetworkGraph').then((module) => ({ default: module.NetworkGraph })),
);
const GPSMap = lazy(() =>
  import('./GPSMap').then((module) => ({ default: module.GPSMap })),
);

type Tab = 'knowledge' | 'network' | 'gps';

const TABS: { key: Tab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { key: 'knowledge', label: 'Knowledge Graph', icon: Network },
  { key: 'network',   label: 'Network Graph',   icon: Wifi    },
  { key: 'gps',       label: 'GPS Map',         icon: MapPin  },
];

export function GraphsHub() {
  const [active, setActive] = useState<Tab>('knowledge');

  return (
    <div className="space-y-5">
      {/* Tab bar */}
      <div
        className="flex items-center gap-1 p-1 rounded-xl"
        style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', width: 'fit-content' }}
      >
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActive(key)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all"
            style={{
              background: active === key ? 'var(--color-gold)' : 'transparent',
              color:      active === key ? '#111' : '#6b7280',
            }}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* Active view */}
      <Suspense
        fallback={
          <div className="flex min-h-64 items-center justify-center text-sm text-muted-foreground" role="status">
            Loading graph...
          </div>
        }
      >
        {active === 'knowledge' && <KnowledgeGraph />}
        {active === 'network' && <NetworkGraph />}
        {active === 'gps' && <GPSMap />}
      </Suspense>
    </div>
  );
}
