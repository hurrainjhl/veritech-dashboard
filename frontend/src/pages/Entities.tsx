import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Card } from '../components/common/Card';
import { Search, FileText } from 'lucide-react';
import { cn } from '../utils/cn';
import { api } from '../services/api';
import { useForensics } from '../context/ForensicsContext';

interface Entity {
  id: string;
  name: string;
  type: 'person' | 'device' | 'location' | 'organization' | 'account';
  role: 'suspect' | 'victim' | 'witness' | 'neutral';
  source_file: string;
  attributes: Record<string, string>;
}

export function Entities() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { results } = useForensics();
  const localResult = id ? results[id] : undefined;
  const [entities, setEntities] = useState<Entity[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [dataSource, setDataSource] = useState<'backend' | 'local-fallback' | 'none'>('none');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadEntities = async () => {
      setLoading(true);
      setLoadError(null);
      setDataSource('none');

      if (!id) {
        setEntities([]);
        setLoading(false);
        return;
      }

      try {
        const backendData = await api.getEntities(id);
        if (!active) return;

        const rows = Array.isArray(backendData?.entities) ? backendData.entities : [];
        const mappedBackend: Entity[] = rows.map((raw, index) => {
          const entity = raw as Record<string, any>;
          const properties = entity.properties && typeof entity.properties === 'object'
            ? entity.properties as Record<string, unknown>
            : {};
          const attributes: Record<string, string> = {};
          for (const [key, value] of Object.entries(properties)) {
            if (key !== 'source_file' && value !== undefined && value !== null) {
              attributes[key] = String(value);
            }
          }
          const roleValue = String(properties.role ?? '').toLowerCase();
          return {
            id: String(entity.id ?? index),
            name: String(entity.name ?? 'Unknown'),
            type: normalizeEntityType(String(entity.type ?? 'person')),
            role: (['suspect', 'victim', 'witness', 'neutral'].includes(roleValue)
              ? roleValue
              : 'neutral') as Entity['role'],
            source_file: String(entity.source_file ?? properties.source_file ?? 'evidence_bundle'),
            attributes,
          };
        });

        // A successful empty response is authoritative; do not replace it with local findings.
        setEntities(mappedBackend);
        setDataSource('backend');
      } catch (error) {
        if (!active) return;
        // Preserve the browser-local workflow only as an explicit fallback when the API is unavailable.
        if (localResult?.entities?.length) {
          setEntities(localResult.entities.map((entity) => ({
            id: entity.id,
            name: entity.value,
            type: normalizeEntityType(entity.type),
            role: 'neutral',
            source_file: entity.sourceFile || localResult.fileName || 'local evidence',
            attributes: {
              type: entity.type,
              occurrences: String(entity.occurrences),
              confidence: entity.confidence,
            },
          })));
          setDataSource('local-fallback');
          setLoadError(error instanceof Error ? error.message : 'Backend unavailable; showing browser-local results.');
        } else {
          setEntities([]);
          setLoadError(error instanceof Error ? error.message : 'Unable to load entities from the backend.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadEntities();
    return () => { active = false; };
  }, [id, localResult]);

  useEffect(() => {
    setSearchTerm(searchParams.get('search') ?? '');
  }, [searchParams]);

  const normalizeEntityType = (rawType: string): Entity['type'] => {
    const t = (rawType || '').toLowerCase();
    if (t.includes('person') || t === 'name') return 'person';
    if (t.includes('device') || t.includes('ip')) return 'device';
    if (t.includes('location') || t.includes('gps')) return 'location';
    if (t.includes('org')) return 'organization';
    return 'account';
  };

  const filteredEntities = entities.filter((entity) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      entity.name.toLowerCase().includes(q) ||
      entity.source_file.toLowerCase().includes(q);
    const matchesType = filterType === 'all' || entity.type === filterType;
    return matchesSearch && matchesType;
  });

  const getRoleBadge = (role: Entity['role']) => {
    const badges: Record<string, { bg: string; text: string }> = {
      suspect: { bg: 'bg-red-500', text: 'text-white' },
      victim: { bg: 'bg-green-500', text: 'text-white' },
      witness: { bg: 'bg-blue-500', text: 'text-white' },
      neutral: { bg: 'bg-gray-500', text: 'text-white' },
    };
    return badges[role] || badges.neutral;
  };

  const getTypeBadge = (type: Entity['type']) => {
    const badges: Record<string, { bg: string; text: string }> = {
      person: { bg: 'bg-[var(--forensic-yellow)]', text: 'text-black' },
      device: { bg: 'bg-blue-500', text: 'text-white' },
      location: { bg: 'bg-green-500', text: 'text-white' },
      organization: { bg: 'bg-purple-500', text: 'text-white' },
      account: { bg: 'bg-orange-500', text: 'text-white' },
    };
    return badges[type] || badges.person;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-[var(--text-primary)]">Entities</h1>
        <p className="text-[var(--text-secondary)] mt-1">
          Extracted entities from Case #{id}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border px-2.5 py-1" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>
            {dataSource === 'backend' ? 'Source: backend-persisted records' : dataSource === 'local-fallback' ? 'Source: browser-local fallback' : 'Source: not loaded'}
          </span>
          {dataSource === 'local-fallback' && (
            <span style={{ color: 'var(--color-muted-foreground)' }}>These results are not confirmed as backend-persisted findings.</span>
          )}
        </div>
        {loadError && dataSource !== 'local-fallback' && (
          <p className="mt-2 text-xs" style={{ color: 'var(--color-danger, #ef4444)' }} role="status">{loadError}</p>
        )}
      </div>

      {/* Filters */}
      <Card>
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Search */}
          <div className="flex-1 relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
              size={18}
            />
            <input
              type="text"
              placeholder="Search entities..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={cn(
                'w-full pl-10 pr-4 py-2 rounded-md',
                'bg-[var(--bg-primary)] border border-[var(--border-color)]',
                'text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]',
                'focus:outline-none focus:ring-2 focus:ring-[var(--forensic-yellow)]'
              )}
            />
          </div>

          {/* Type Filter */}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className={cn(
              'px-4 py-2 rounded-md',
              'bg-[var(--bg-primary)] border border-[var(--border-color)]',
              'text-[var(--text-primary)]',
              'focus:outline-none focus:ring-2 focus:ring-[var(--forensic-yellow)]'
            )}
          >
            <option value="all">All Types</option>
            <option value="person">Person</option>
            <option value="device">Device</option>
            <option value="location">Location</option>
            <option value="organization">Organization</option>
            <option value="account">Account</option>
          </select>
        </div>
      </Card>

      {/* Entities Table */}
      <Card>
        {loading ? (
          <p className="text-[var(--text-secondary)] text-center py-8">Loading entities...</p>
        ) : filteredEntities.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-[var(--text-secondary)]">{dataSource === 'backend' ? 'No entities are currently persisted for this case.' : 'No entities found.'}</p>
            {dataSource === 'backend' && <p className="mt-1 text-xs text-muted-foreground">This is an empty backend result, not a browser-local estimate.</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[var(--border-color)]">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-[var(--text-primary)]">
                    Name
                  </th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-[var(--text-primary)]">
                    Type
                  </th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-[var(--text-primary)]">
                    Role
                  </th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-[var(--text-primary)]">
                    Attributes
                  </th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-[var(--text-primary)]">
                    Source File
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredEntities.map((entity) => {
                  const roleBadge = getRoleBadge(entity.role);
                  const typeBadge = getTypeBadge(entity.type);

                  return (
                    <tr
                      key={entity.id}
                      className="border-b border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] transition-all"
                    >
                      <td className="py-4 px-4">
                        <span className="font-medium text-[var(--text-primary)]">
                          {entity.name}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={cn(
                            'px-2 py-1 rounded text-xs font-medium capitalize',
                            typeBadge.bg,
                            typeBadge.text
                          )}
                        >
                          {entity.type}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={cn(
                            'px-2 py-1 rounded text-xs font-medium capitalize',
                            roleBadge.bg,
                            roleBadge.text
                          )}
                        >
                          {entity.role}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          {Object.entries(entity.attributes).map(([key, value]) => (
                            <p key={key} className="text-sm text-[var(--text-secondary)]">
                              <span className="font-medium">{key}:</span> {value}
                            </p>
                          ))}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded bg-[var(--color-surface-2)] text-[#F5B041] border border-[var(--border-color)]">
                          <FileText size={12} />
                          {entity.source_file || 'unknown'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
