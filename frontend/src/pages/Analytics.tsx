import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useCases } from '../context/CaseContext';
import { useForensics } from '../context/ForensicsContext';

const ENTITY_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4', '#6b7280', '#14b8a6'];
const RISK_LEVELS = ['Low', 'Medium', 'High', 'Critical'] as const;
const RISK_COLORS: Record<(typeof RISK_LEVELS)[number], string> = {
  Low: '#22c55e',
  Medium: '#f59e0b',
  High: '#ef4444',
  Critical: '#991b1b',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function Analytics() {
  const { cases, activeCase } = useCases();
  const { results, workspaces } = useForensics();

  const activeResult = activeCase ? results[activeCase.id] : undefined;
  const entityData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entity of activeResult?.entities ?? []) {
      counts.set(entity.type, (counts.get(entity.type) ?? 0) + 1);
    }
    return Array.from(counts, ([name, value]) => ({ name, value }));
  }, [activeResult]);

  const riskData = useMemo(() => {
    const counts = new Map<(typeof RISK_LEVELS)[number], number>(
      RISK_LEVELS.map((level) => [level, 0]),
    );
    for (const caseItem of cases) {
      const risk = results[caseItem.id]?.riskLevel;
      if (risk && counts.has(risk)) counts.set(risk, (counts.get(risk) ?? 0) + 1);
    }
    return RISK_LEVELS.map((level) => ({ level, cases: counts.get(level) ?? 0 }));
  }, [cases, results]);

  const processedBytes = cases.reduce((total, caseItem) => (
    total + (workspaces[caseItem.id]?.files ?? [])
      .filter((file) => file.status === 'Processed')
      .reduce((fileTotal, file) => fileTotal + file.size, 0)
  ), 0);

  return (
    <div className="space-y-6 animate-fadein">
      <header>
        <h1 className="text-3xl font-bold text-foreground tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Case-level entity counts and local processing totals.
        </p>
      </header>

      <section
        className="rounded-xl border p-5"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Total file size processed across cases
        </p>
        <p className="mt-2 text-3xl font-bold text-foreground">{formatBytes(processedBytes)}</p>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section
          className="rounded-xl border p-5"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <h2 className="text-sm font-semibold text-foreground">Entity Types</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {activeCase ? activeCase.case_name : 'Select a case'} · extracted entity count
          </p>
          {entityData.length === 0 ? (
            <p className="py-20 text-center text-sm text-muted-foreground">No entity data available.</p>
          ) : (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={entityData} dataKey="value" nameKey="name" outerRadius={95} label>
                    {entityData.map((entry, index) => (
                      <Cell key={entry.name} fill={ENTITY_COLORS[index % ENTITY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', color: 'var(--color-foreground)' }} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section
          className="rounded-xl border p-5"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <h2 className="text-sm font-semibold text-foreground">Risk Levels Across Cases</h2>
          <p className="mt-1 text-xs text-muted-foreground">Cases with saved local analysis results</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={riskData} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis dataKey="level" tick={{ fill: 'var(--color-muted-foreground)', fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--color-muted-foreground)', fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="cases" name="Cases">
                  {riskData.map((entry) => (
                    <Cell key={entry.level} fill={RISK_COLORS[entry.level as keyof typeof RISK_COLORS]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
