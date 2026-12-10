import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card } from '../components/common/Card';
import { Search, FileText } from 'lucide-react';
import { cn } from '../utils/cn';
import { api } from '../services/api';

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
  const [entities, setEntities] = useState<Entity[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');

  useEffect(() => {
    fetchEntities();
  }, [id]);

  const normalizeEntityType = (rawType: string): Entity['type'] => {
    const t = (rawType || '').toLowerCase();
    if (t.includes('person') || t === 'name') return 'person';
    if (t.includes('device') || t.includes('ip')) return 'device';
    if (t.includes('location') || t.includes('gps')) return 'location';
    if (t.includes('org')) return 'organization';
    return 'account';
  };

  const fetchEntities = async () => {
    setLoading(true);
    try {
      if (!id) return;

      // 1. Try FastAPI backend first
      try {
        const backendData = await api.getEntities(id);
        if (backendData?.entities && Array.isArray(backendData.entities) && backendData.entities.length > 0) {
          const mappedBackend: Entity[] = backendData.entities.map((e: any, i: number) => {
            const props: Record<string, string> = {};
            if (e.properties && typeof e.properties === 'object') {
              for (const [k, v] of Object.entries(e.properties)) {
                if (k !== 'source_file' && v !== undefined && v !== null) {
                  props[k] = String(v);
                }
              }
            }
            return {
              id: String(e.id ?? i),
              name: String(e.name ?? 'Unknown'),
              type: normalizeEntityType(String(e.type ?? 'person')),
              role: (['suspect', 'victim', 'witness', 'neutral'].includes(String(e.properties?.role).toLowerCase())
                ? String(e.properties.role).toLowerCase()
                : 'neutral') as Entity['role'],
              source_file: String(e.source_file || e.properties?.source_file || 'evidence_bundle'),
              attributes: props,
            };
          });
          setEntities(mappedBackend);
          return;
        }
      } catch {
        // Backend offline — fall through to local ForensicsContext storage
      }

      // 2. Offline: load from ForensicsContext via localStorage
      const stored = localStorage.getItem('vt_forensic_results');
      const results = stored ? JSON.parse(stored) : {};
      const r = results[id];
      if (r && r.entities && r.entities.length > 0) {
        const mapped: Entity[] = r.entities.map((e: any, i: number) => ({
          id: String(i),
          name: e.value,
          type: normalizeEntityType(e.type),
          role: 'neutral' as Entity['role'],
          source_file: e.sourceFile || r.fileName || 'uploaded_evidence',
          attributes: { type: e.type, occurrences: String(e.occurrences), confidence: e.confidence },
        }));
        setEntities(mapped);
        return;
      }

      // 3. Fall back to demo data if no parsed results
      setEntities([
        {
          id: '1',
          name: 'John Suspect',
          type: 'person',
          role: 'suspect',
          source_file: 'chat_logs.txt',
          attributes: {
            age: '34',
            occupation: 'Software Engineer',
            phone: '+1-555-0123',
          },
        },
        {
          id: '2',
          name: 'Jane Victim',
          type: 'person',
          role: 'victim',
          source_file: 'victim_statement.docx',
          attributes: {
            age: '28',
            occupation: 'Financial Analyst',
            phone: '+1-555-0456',
          },
        },
        {
          id: '3',
          name: 'iPhone 12 Pro',
          type: 'device',
          role: 'neutral',
          source_file: 'device_extraction.json',
          attributes: {
            imei: '123456789012345',
            os: 'iOS 17.2',
            owner: 'John Suspect',
          },
        },
        {
          id: '4',
          name: 'ABC Corporation',
          type: 'organization',
          role: 'neutral',
          source_file: 'corporate_registry.xlsx',
          attributes: {
            industry: 'Technology',
            location: 'New York, NY',
            employees: '500+',
          },
        },
        {
          id: '5',
          name: 'Bank Account #1234',
          type: 'account',
          role: 'neutral',
          source_file: 'wire_ledger.xlsx',
          attributes: {
            bank: 'First National Bank',
            balance: '$150,000',
            owner: 'John Suspect',
          },
        },
      ]);
    } finally {
      setLoading(false);
    }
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
          <p className="text-[var(--text-secondary)] text-center py-8">No entities found</p>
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
