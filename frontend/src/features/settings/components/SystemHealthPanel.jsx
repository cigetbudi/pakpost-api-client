import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle, RefreshCw, Server, Database, Monitor, Globe2 } from 'lucide-react';
import { inspectSystemHealth } from '../services/systemDiagnostics.js';
import { CLIENT_API_VERSION, COMPATIBILITY_LABELS } from '../services/systemCompatibility.js';
import { usePakpostVersion } from './PakpostVersion.jsx';
import './system-health-summary.css';

function HealthItem({ icon: Icon, label, state, detail }) {
  const healthy = state === 'healthy';
  const unavailable = state === 'unavailable';
  return <div className="pp-system-health-item">
    <div className="pp-system-health-label"><Icon size={18}/><span><strong>{label}</strong>{detail&&<small>{detail}</small>}</span></div>
    <span className={`pp-system-health-state ${healthy?'healthy':unavailable?'unavailable':'unknown'}`}>
      {healthy?<CheckCircle2 size={14}/>:unavailable?<AlertTriangle size={14}/>:<Activity size={14}/>}
      {healthy?'Healthy':unavailable?'Unavailable':state==='local'?'Not applicable':'Unknown'}
    </span>
  </div>;
}

const initial = { checking: true, api: 'unknown', database: 'unknown', compatibility: 'unknown', latencyMs: null };
export function SystemHealthPanel({ token = '' }) {
  const { desktop, version } = usePakpostVersion();
  const [health, setHealth] = useState(initial);
  const activeCheck = useRef(null);
  const refresh = useCallback(async () => {
    if (document.hidden || activeCheck.current) return;
    const controller = new AbortController();
    activeCheck.current = controller;
    const { signal } = controller;
    setHealth(previous => ({ ...previous, checking: true }));
    try {
      const result = await inspectSystemHealth(token, signal);
      if (!signal.aborted) setHealth({ ...initial, ...result, checking: false, checkedAt: new Date().toLocaleTimeString() });
    } catch {
      if (!signal.aborted) setHealth({ ...initial, checking: false, checkedAt: new Date().toLocaleTimeString() });
    } finally {
      if (activeCheck.current === controller) activeCheck.current = null;
    }
  }, [token]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', refresh); activeCheck.current?.abort(); activeCheck.current = null; };
  }, [refresh]);

  const ProfileIcon = desktop ? Monitor : Globe2;
  const local = health.compatibility === 'local';
  const mismatch = ['client-outdated', 'server-outdated'].includes(health.compatibility);
  return <div className="pp-system-health">
    <div className="pp-system-health-heading">
      <div><h2>System Health</h2><p>Versions, API compatibility and readiness for the selected PakPost connection.</p></div>
      <button type="button" className="pp-system-health-refresh" onClick={refresh} disabled={health.checking}>
        <RefreshCw size={14} className={health.checking?'pp-system-health-spinning':''}/> Refresh
      </button>
    </div>
    <div className="pp-system-health-items" role="status" aria-live="polite">
      <div className="pp-system-health-summary">
        <div className="pp-system-health-profile">
          <ProfileIcon size={20} aria-hidden="true"/>
          <div>
            <strong>{health.profile?.name || 'Connection'}</strong>
            <small>{health.profile?.url || (local ? 'Offline · SQLite' : '—')}</small>
          </div>
        </div>
        <dl className="pp-system-health-versions">
          <div>
            <dt>{desktop ? 'Desktop version' : 'Web version'}</dt>
            <dd>{version === null ? 'Unavailable' : version || '…'}</dd>
          </div>
          {!local && <div>
            <dt>Backend version</dt>
            <dd>{health.backendVersion || (health.checking ? '…' : 'Unknown')}</dd>
          </div>}
        </dl>
      </div>
      <HealthItem icon={Activity} label="API compatibility" state={local?'local':mismatch?'unavailable':health.compatibility==='compatible'?'healthy':'unknown'} detail={`${COMPATIBILITY_LABELS[health.compatibility]} · Client API ${CLIENT_API_VERSION}${health.apiVersion ? ` / Server API ${health.apiVersion}` : ''}`}/>
      <HealthItem icon={Server} label="Backend API" state={health.api} detail="/health/live"/>
      <HealthItem icon={Database} label="PostgreSQL" state={health.database} detail="/health/ready"/>
    </div>
    <div className="pp-system-health-foot">
      <span>Database latency: <strong>{local ? 'Not applicable' : health.latencyMs === null ? token ? 'Unavailable' : 'Sign in to view' : `${health.latencyMs} ms`}</strong></span>
      <span>{health.checking ? 'Checking…' : `Last checked ${health.checkedAt || '—'}`}</span>
    </div>
    <p className="pp-system-health-help">{local ? 'Local workspace uses SQLite. No remote checks are performed.' : 'Checks refresh every 30 seconds while this panel is visible. A degraded database does not necessarily mean the API process is down.'}</p>
  </div>;
}
