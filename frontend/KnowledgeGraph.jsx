import { Network } from 'lucide-react'

// Placeholder layout, just proves the graph renders after processing.
const NODES = [
  { id: 'a', x: 300, y: 135, r: 26, label: 'Node A' },
  { id: 'b', x: 130, y: 70, r: 20, label: 'Node B' },
  { id: 'c', x: 470, y: 205, r: 20, label: 'Node C' },
]
const EDGES = [
  ['a', 'b'],
  ['a', 'c'],
]

export default function KnowledgeGraph({ hasData }) {
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]))

  return (
    <section className="rounded-lg border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-sm font-semibold text-ink">Knowledge graph</h2>
        {hasData && <span className="text-xs text-mute">{NODES.length} nodes</span>}
      </div>

      <div className="p-5">
        {!hasData ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-line bg-sunken/50 text-center">
            <Network size={30} className="text-mute" />
            <p className="mt-3 text-sm font-medium text-ink">No graph data available.</p>
            <p className="mt-1 text-xs text-mute">Upload and process evidence.</p>
          </div>
        ) : (
          <div className="h-64 overflow-hidden rounded-lg border border-line bg-sunken/50">
            <svg viewBox="0 0 600 270" className="h-full w-full" role="img" aria-label="Knowledge graph">
              {EDGES.map(([from, to]) => (
                <line
                  key={`${from}-${to}`}
                  x1={byId[from].x}
                  y1={byId[from].y}
                  x2={byId[to].x}
                  y2={byId[to].y}
                  className="stroke-cyan"
                  strokeWidth="1.5"
                  strokeOpacity="0.7"
                />
              ))}
              {NODES.map((n) => (
                <g key={n.id}>
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r}
                    className={n.id === 'a' ? 'fill-accent/20 stroke-accent' : 'fill-panel stroke-cyan'}
                    strokeWidth="1.5"
                  />
                  <text
                    x={n.x}
                    y={n.y + n.r + 16}
                    textAnchor="middle"
                    className="fill-mute"
                    fontSize="12"
                  >
                    {n.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>
    </section>
  )
}
