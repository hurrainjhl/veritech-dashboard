import { useEffect, useState } from 'react';
import { Card } from '../components/common/Card';
import { Activity, FolderOpen, AlertCircle, CheckCircle, TrendingUp, Clock } from 'lucide-react';
import { api } from '../services/api';
import { Case, Agent } from '../types';
import { cn } from '../utils/cn';

export function Dashboard() {
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);

  // Mock agent data
  const agents: Agent[] = [
    { id: '1', name: 'OSINT Agent', type: 'osint', status: 'running', progress: 75, lastRun: '2 min ago' },
    { id: '2', name: 'Data Extractor', type: 'data-extraction', status: 'idle', progress: 100, lastRun: '1 hour ago' },
    { id: '3', name: 'AI Analyzer', type: 'analysis', status: 'running', progress: 45, lastRun: '5 min ago' },
    { id: '4', name: 'Report Generator', type: 'report', status: 'idle', progress: 100, lastRun: '3 hours ago' },
  ];

  useEffect(() => {
    fetchCases();
  }, []);

  const fetchCases = async () => {
    try {
      const data = await api.getCases();
      setCases(data.slice(0, 5));
    } catch (error) {
      console.error('Error fetching cases:', error);
      // Mock data for offline development
      setCases([
        { id: '1', title: 'Financial Fraud Case #2024-001', status: 'in-progress', priority: 'high', createdAt: '2024-01-15', assignedTo: 'John Doe' },
        { id: '2', title: 'Cyber Attack Investigation', status: 'open', priority: 'critical', createdAt: '2024-01-14', assignedTo: 'Jane Smith' },
        { id: '3', title: 'Data Breach Analysis', status: 'in-progress', priority: 'medium', createdAt: '2024-01-13' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      open: 'bg-info',
      'in-progress': 'bg-accent',
      closed: 'bg-success',
    };
    return colors[status] || 'bg-muted';
  };

  const getPriorityColor = (priority: string) => {
    const colors: Record<string, string> = {
      low: 'text-success',
      medium: 'text-warning',
      high: 'text-orange-500',
      critical: 'text-destructive',
    };
    return colors[priority] || 'text-muted-foreground';
  };

  const stats = [
    { label: 'Active Cases', value: '12', icon: FolderOpen, color: 'text-accent', bgColor: 'bg-accent/10', change: '+3 this week' },
    { label: 'Evidence Files', value: '487', icon: Activity, color: 'text-info', bgColor: 'bg-info/10', change: '+24 today' },
    { label: 'Resolved Cases', value: '34', icon: CheckCircle, color: 'text-success', bgColor: 'bg-success/10', change: '94% success rate' },
    { label: 'Critical Alerts', value: '3', icon: AlertCircle, color: 'text-destructive', bgColor: 'bg-destructive/10', change: 'Requires attention' },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold text-foreground tracking-tight">
            Investigation Dashboard
          </h1>
          <p className="text-muted-foreground mt-2 flex items-center gap-2">
            <Clock size={16} />
            Real-time system overview and case monitoring
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
          All systems operational
        </div>
      </div>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.label}
              className={cn(
                'relative overflow-hidden group cursor-pointer',
                'hover:scale-105 transition-transform duration-200'
              )}
              style={{ animationDelay: `${index * 100}ms` }}
            >
              {/* Gradient Overlay */}
              <div className={cn('absolute inset-0 opacity-0 group-hover:opacity-5 transition-opacity', stat.bgColor)} />
              
              <div className="relative">
                <div className="flex items-start justify-between mb-4">
                  <div className={cn('p-3 rounded-lg', stat.bgColor)}>
                    <Icon className={stat.color} size={24} />
                  </div>
                  <TrendingUp className="text-success" size={16} />
                </div>
                
                <div>
                  <p className="text-sm text-muted-foreground font-medium mb-1">
                    {stat.label}
                  </p>
                  <p className="text-4xl font-bold text-foreground tracking-tight mb-2">
                    {stat.value}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {stat.change}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Agent Status - Takes 2 columns */}
        <Card title="AI Agent Status" subtitle="Real-time processing and analysis" className="lg:col-span-2">
          <div className="space-y-6">
            {agents.map((agent) => (
              <div key={agent.id} className="group">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div
                        className={cn(
                          'w-3 h-3 rounded-full transition-all',
                          agent.status === 'running'
                            ? 'bg-success shadow-lg shadow-success/50 animate-pulse'
                            : 'bg-muted'
                        )}
                      />
                      {agent.status === 'running' && (
                        <div className="absolute inset-0 w-3 h-3 rounded-full bg-success animate-ping" />
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-foreground group-hover:text-accent transition-colors">
                        {agent.name}
                      </span>
                      <span className="text-xs text-muted-foreground ml-3">
                        Last run: {agent.lastRun}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono text-accent">
                      {agent.progress}%
                    </span>
                  </div>
                </div>
                
                {/* Progress Bar */}
                <div className="relative h-2 bg-muted/30 rounded-full overflow-hidden">
                  <div
                    className={cn(
                      'absolute inset-y-0 left-0 rounded-full transition-all duration-500',
                      'bg-gradient-to-r from-accent to-accent/80',
                      agent.status === 'running' && 'shadow-lg shadow-accent/30'
                    )}
                    style={{ width: `${agent.progress}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* System Health */}
        <Card title="System Health" subtitle="Performance metrics">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">CPU Usage</span>
                <span className="text-sm font-semibold text-foreground">42%</span>
              </div>
              <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-info to-info/80 rounded-full" style={{ width: '42%' }} />
              </div>
            </div>
            
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">Memory</span>
                <span className="text-sm font-semibold text-foreground">68%</span>
              </div>
              <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-success to-success/80 rounded-full" style={{ width: '68%' }} />
              </div>
            </div>
            
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">Storage</span>
                <span className="text-sm font-semibold text-foreground">85%</span>
              </div>
              <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-warning to-warning/80 rounded-full" style={{ width: '85%' }} />
              </div>
            </div>
            
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">Network</span>
                <span className="text-sm font-semibold text-foreground">31%</span>
              </div>
              <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-accent to-accent/80 rounded-full" style={{ width: '31%' }} />
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Recent Cases */}
      <Card title="Recent Investigation Cases" subtitle="Latest case activity and updates">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-muted-foreground">Loading cases...</p>
            </div>
          </div>
        ) : cases.length === 0 ? (
          <div className="text-center py-12">
            <FolderOpen className="mx-auto text-muted-foreground mb-3" size={48} />
            <p className="text-muted-foreground">No cases found</p>
          </div>
        ) : (
          <div className="space-y-3">
            {cases.map((case_, index) => (
              <div
                key={case_.id}
                className="group p-4 rounded-lg bg-background border border-border hover:border-accent/50 hover:bg-card/50 transition-all cursor-pointer"
                style={{ animationDelay: `${index * 50}ms` }}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h4 className="font-semibold text-foreground group-hover:text-accent transition-colors mb-2">
                      {case_.title}
                    </h4>
                    <div className="flex items-center gap-4 text-sm">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Clock size={14} />
                        {case_.createdAt}
                      </span>
                      {case_.assignedTo && (
                        <span className="text-muted-foreground">
                          Assigned to: <span className="text-foreground">{case_.assignedTo}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={cn('text-xs font-bold uppercase tracking-wider', getPriorityColor(case_.priority))}>
                      {case_.priority}
                    </span>
                    <span
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-semibold',
                        'text-white shadow-sm',
                        getStatusColor(case_.status)
                      )}
                    >
                      {case_.status.replace('-', ' ')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
