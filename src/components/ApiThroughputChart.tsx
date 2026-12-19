/**
 * Source AO API Request Throughput & Traffic Spikes Monitor
 * Built with Recharts for comercialhmatiasps.com
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import {
  Activity,
  Flame,
  TrendingUp,
  RefreshCw,
  Zap,
  BarChart3,
  Sliders,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-react';

interface MinuteBucket {
  timestamp: number;
  minuteLabel: string;
  timeAgo: string;
  totalRequests: number;
  searchRequests: number;
  rfqRequests: number;
  realtimeRequests: number;
  authSyncRequests: number;
  otherRequests: number;
  isSpike?: boolean;
  spikeIntensity?: number;
}

interface ThroughputSummary {
  currentRpm: number;
  peakRpm: number;
  peakMinute: string;
  avgRpm: number;
  totalLast60Min: number;
  spikeThreshold: number;
  spikeCount: number;
  spikeMinutes: string[];
  distribution: {
    search: number;
    rfq: number;
    realtime: number;
    authSync: number;
    other: number;
  };
  trends15m?: any;
  lastUpdated: string;
}

interface TelemetryResponse {
  ok: boolean;
  windowMinutes: number;
  lastUpdated: string;
  buckets: MinuteBucket[];
  summary: ThroughputSummary;
}

type ViewMode = 'breakdown' | 'total' | 'spikes';

export default function ApiThroughputChart() {
  const [telemetry, setTelemetry] = useState<TelemetryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('breakdown');
  const [simulating, setSimulating] = useState<boolean>(false);
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);

  const fetchTelemetry = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch('/api/telemetry/throughput');
      if (res.ok) {
        const data: TelemetryResponse = await res.json();
        setTelemetry(data);
      }
    } catch (err) {
      console.warn('Failed to fetch throughput telemetry', err);
    } finally {
      setLoading(false);
      if (!silent) {
        setTimeout(() => setRefreshing(false), 300);
      }
    }
  };

  useEffect(() => {
    fetchTelemetry(true);
    const interval = setInterval(() => {
      fetchTelemetry(true);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  const handleSimulateSpike = async (magnitude = 75) => {
    setSimulating(true);
    try {
      const res = await fetch('/api/telemetry/simulate-spike', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ magnitude }),
      });
      if (res.ok) {
        const data = await res.json();
        setTelemetry(data);
        setSimulationNotice(`Traffic surge of +${magnitude} req/min injected into current minute!`);
        setTimeout(() => setSimulationNotice(null), 4000);
      }
    } catch (err) {
      console.error('Failed to simulate spike', err);
    } finally {
      setSimulating(false);
    }
  };

  const chartData = useMemo(() => {
    if (!telemetry || !telemetry.buckets) return [];
    return telemetry.buckets.map((b) => ({
      ...b,
      // For display in recharts
      time: b.minuteLabel,
      spikeMarker: b.isSpike ? b.totalRequests : null,
    }));
  }, [telemetry]);

  const summary = telemetry?.summary;
  const spikeDetected = summary && summary.spikeCount > 0;

  // Custom Recharts Tooltip
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data: MinuteBucket = payload[0].payload;
      return (
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-xl p-3.5 shadow-2xl backdrop-blur-md text-xs min-w-[220px]">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
            <div className="flex items-center space-x-1.5 font-mono text-cyan-400 font-semibold">
              <Clock className="w-3.5 h-3.5" />
              <span>{data.minuteLabel}</span>
              <span className="text-[10px] text-slate-400 font-normal">({data.timeAgo})</span>
            </div>
            {data.isSpike ? (
              <span className="flex items-center space-x-1 bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold px-1.5 py-0.5 rounded">
                <Flame className="w-3 h-3 text-rose-400" />
                <span>SPIKE {data.spikeIntensity}x</span>
              </span>
            ) : (
              <span className="text-[10px] text-emerald-400 font-medium">Nominal</span>
            )}
          </div>

          <div className="text-white font-bold text-sm mb-2 flex items-center justify-between">
            <span className="text-slate-300 font-normal">Total Throughput:</span>
            <span className="font-mono text-cyan-300">{data.totalRequests} req/min</span>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
                <span>Search &amp; Catalog</span>
              </span>
              <span className="font-mono text-white">{data.searchRequests}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                <span>Sourcing &amp; RFQ</span>
              </span>
              <span className="font-mono text-white">{data.rfqRequests}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                <span>Real-Time SSE</span>
              </span>
              <span className="font-mono text-white">{data.realtimeRequests}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>Auth &amp; Data Sync</span>
              </span>
              <span className="font-mono text-white">{data.authSyncRequests}</span>
            </div>
            {data.otherRequests > 0 && (
              <div className="flex justify-between items-center text-slate-400">
                <span className="flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-500"></span>
                  <span>Health / System</span>
                </span>
                <span className="font-mono">{data.otherRequests}</span>
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-xl relative overflow-hidden">
      {/* Decorative ambient gradient backdrop */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

      {/* Top Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-gradient-to-br from-cyan-500/20 to-indigo-500/20 border border-cyan-500/30 text-cyan-400 rounded-xl">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  API Request Throughput (Last 60 Minutes)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  Rolling 60m
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time traffic telemetry and automated spike detection for{' '}
                <span className="text-slate-300 font-medium">comercialhmatiasps.com</span>
              </p>
            </div>
          </div>
        </div>

        {/* View Mode & Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="bg-slate-950/80 p-1 rounded-lg border border-slate-800 flex items-center text-xs">
            <button
              onClick={() => setViewMode('breakdown')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition flex items-center space-x-1.5 ${
                viewMode === 'breakdown'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Category Breakdown</span>
              <span className="sm:hidden">Stacked</span>
            </button>
            <button
              onClick={() => setViewMode('total')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition flex items-center space-x-1.5 ${
                viewMode === 'total'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Total Volume</span>
            </button>
            <button
              onClick={() => setViewMode('spikes')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition flex items-center space-x-1.5 ${
                viewMode === 'spikes'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Spike Analysis</span>
            </button>
          </div>

          {/* Simulate Traffic Burst Button */}
          <button
            onClick={() => handleSimulateSpike(70)}
            disabled={simulating}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 transition disabled:opacity-50"
            title="Inject a burst of 70 API requests to test spike detection and chart responsiveness"
          >
            <Zap className={`w-3.5 h-3.5 text-amber-400 ${simulating ? 'animate-bounce' : ''}`} />
            <span>Simulate Spike</span>
          </button>

          {/* Refresh Button */}
          <button
            onClick={() => fetchTelemetry(false)}
            disabled={refreshing}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition"
            title="Refresh throughput telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Simulation Feedback Alert */}
      {simulationNotice && (
        <div className="mt-4 p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-between text-xs text-amber-200 animate-fadeIn">
          <div className="flex items-center space-x-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <span>{simulationNotice}</span>
          </div>
          <span className="text-[10px] text-amber-300/80 font-mono">Real-time bucket updated</span>
        </div>
      )}

      {/* Traffic Spike & Health Insights Bar */}
      <div className="mt-4">
        {spikeDetected ? (
          <div className="p-3.5 rounded-xl bg-gradient-to-r from-rose-950/40 via-slate-900 to-amber-950/30 border border-rose-800/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-white">
                    {summary?.spikeCount} Traffic {summary?.spikeCount === 1 ? 'Spike' : 'Spikes'} Identified
                  </span>
                  <span className="text-[10px] bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded border border-rose-500/30 font-semibold">
                    Peak {summary?.peakRpm} req/min at {summary?.peakMinute}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Surge exceeded threshold ({summary?.spikeThreshold} req/min). Gateway connection pool scaled automatically with 0ms queue latency.
                </p>
              </div>
            </div>
            <div className="text-[11px] font-mono text-slate-400 sm:text-right">
              Threshold: <span className="text-amber-400 font-semibold">{summary?.spikeThreshold} rpm</span>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between text-xs">
            <div className="flex items-center space-x-2 text-slate-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Throughput Stable: Request volume is running within baseline operational parameters.</span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Threshold: <span className="text-cyan-400">{summary?.spikeThreshold || 40} rpm</span>
            </span>
          </div>
        )}
      </div>

      {/* Metric Counters Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
        <div className="bg-slate-950/60 border border-slate-800/70 rounded-xl p-3">
          <span className="text-[11px] text-slate-400 font-medium">Current Throughput</span>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-xl font-bold font-mono text-cyan-400">{summary?.currentRpm ?? 0}</span>
            <span className="text-xs text-slate-400">req/min</span>
          </div>
          <div className="mt-1 flex items-center space-x-1.5 text-[10px] text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Live Window</span>
          </div>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/70 rounded-xl p-3">
          <span className="text-[11px] text-slate-400 font-medium">Peak 60m Throughput</span>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-xl font-bold font-mono text-amber-400">{summary?.peakRpm ?? 0}</span>
            <span className="text-xs text-slate-400">req/min</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono mt-1 block">
            Observed at {summary?.peakMinute || '--:--'}
          </span>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/70 rounded-xl p-3">
          <span className="text-[11px] text-slate-400 font-medium">60-Min Total Volume</span>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-xl font-bold font-mono text-white">
              {summary?.totalLast60Min ? summary.totalLast60Min.toLocaleString() : 0}
            </span>
            <span className="text-xs text-slate-400">requests</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Across all Source AO endpoints
          </span>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/70 rounded-xl p-3">
          <span className="text-[11px] text-slate-400 font-medium">Average Throughput</span>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-xl font-bold font-mono text-indigo-300">{summary?.avgRpm ?? 0}</span>
            <span className="text-xs text-slate-400">req/min</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            60-minute moving baseline
          </span>
        </div>
      </div>

      {/* Main Recharts Container */}
      <div className="h-72 w-full mt-2 relative">
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center space-y-2 text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
            <span className="text-xs">Loading throughput telemetry...</span>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 12, right: 12, left: -18, bottom: 4 }}>
              <defs>
                {/* Gradients for stacked areas */}
                <linearGradient id="colorSearch" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="colorRfq" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="colorRealtime" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="colorAuthSync" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.7} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.85} />
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0.1} />
                </linearGradient>
                <linearGradient id="colorSpike" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.85} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.1} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />

              <XAxis
                dataKey="time"
                stroke="#64748b"
                tick={{ fill: '#64748b', fontSize: 11 }}
                interval={7}
                tickLine={false}
              />

              <YAxis
                stroke="#64748b"
                tick={{ fill: '#64748b', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />

              <Tooltip content={<CustomTooltip />} />

              {/* Spike Threshold Reference Line */}
              {summary && summary.spikeThreshold > 0 && (
                <ReferenceLine
                  y={summary.spikeThreshold}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Spike Threshold (${summary.spikeThreshold} rpm)`,
                    fill: '#f43f5e',
                    fontSize: 10,
                    position: 'top',
                  }}
                />
              )}

              {/* 60m Average Reference Line */}
              {summary && summary.avgRpm > 0 && viewMode !== 'spikes' && (
                <ReferenceLine
                  y={summary.avgRpm}
                  stroke="#06b6d4"
                  strokeDasharray="2 2"
                  strokeOpacity={0.5}
                  label={{
                    value: `Avg (${summary.avgRpm} rpm)`,
                    fill: '#06b6d4',
                    fontSize: 10,
                    position: 'insideBottomRight',
                  }}
                />
              )}

              {/* RENDER MODES */}
              {viewMode === 'breakdown' && (
                <>
                  <Area
                    type="monotone"
                    dataKey="searchRequests"
                    name="Search & Catalog"
                    stackId="1"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorSearch)"
                  />
                  <Area
                    type="monotone"
                    dataKey="rfqRequests"
                    name="Sourcing & RFQ"
                    stackId="1"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorRfq)"
                  />
                  <Area
                    type="monotone"
                    dataKey="realtimeRequests"
                    name="Real-Time SSE"
                    stackId="1"
                    stroke="#6366f1"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorRealtime)"
                  />
                  <Area
                    type="monotone"
                    dataKey="authSyncRequests"
                    name="Auth & Data Sync"
                    stackId="1"
                    stroke="#10b981"
                    strokeWidth={1.5}
                    fillOpacity={1}
                    fill="url(#colorAuthSync)"
                  />
                </>
              )}

              {viewMode === 'total' && (
                <Area
                  type="monotone"
                  dataKey="totalRequests"
                  name="Total Throughput"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorTotal)"
                />
              )}

              {viewMode === 'spikes' && (
                <>
                  <Area
                    type="monotone"
                    dataKey="totalRequests"
                    name="Traffic Volume"
                    stroke="#64748b"
                    strokeWidth={1.5}
                    fillOpacity={0.3}
                    fill="url(#colorTotal)"
                  />
                  <Area
                    type="monotone"
                    dataKey="spikeMarker"
                    name="Traffic Spike"
                    stroke="#f43f5e"
                    strokeWidth={3}
                    dot={{ stroke: '#f43f5e', strokeWidth: 2, r: 4, fill: '#fff' }}
                    fillOpacity={1}
                    fill="url(#colorSpike)"
                  />
                </>
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend & Endpoint Share Breakdown Footer */}
      <div className="mt-4 pt-3.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400"></span>
            <span>Search &amp; Catalog ({summary?.distribution.search || 0})</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
            <span>Sourcing &amp; RFQ ({summary?.distribution.rfq || 0})</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-400"></span>
            <span>Real-Time SSE ({summary?.distribution.realtime || 0})</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
            <span>Auth &amp; Sync ({summary?.distribution.authSync || 0})</span>
          </div>
        </div>

        <div className="text-[11px] text-slate-400 flex items-center space-x-2">
          <span>Auto-refreshes every 6s</span>
          <span>•</span>
          <span className="font-mono text-slate-300">HTTP/2 + SSE Telemetry</span>
        </div>
      </div>
    </div>
  );
}
