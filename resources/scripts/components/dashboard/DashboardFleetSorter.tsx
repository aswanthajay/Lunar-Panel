import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Server } from '@/api/server/getServer';
import getServers, { FleetStats } from '@/api/getServers';
import { bytesToString, mbToBytes } from '@/lib/formatters';
import { useUserRole } from '@/plugins/useUserRole';

type SortField = 'disk' | 'memory' | 'cpu' | 'expiry' | 'node' | 'name' | 'status';
type SortDir = 'asc' | 'desc';
type StatusFilter = 'all' | 'running' | 'offline' | 'suspended' | 'expiring';

interface Props {
    initialServers?: Server[];
    fleetStats?: FleetStats;
    compactHeader?: boolean;
}

const DEFAULT_DIR: Record<SortField, SortDir> = {
    disk: 'desc',
    memory: 'desc',
    cpu: 'desc',
    expiry: 'asc',
    node: 'asc',
    name: 'asc',
    status: 'asc',
};

const getEffectiveStatus = (srv: Server, fleetStats?: FleetStats): 'running' | 'starting' | 'offline' | 'suspended' | 'installing' => {
    if (srv.status === 'suspended' || srv.isNodeUnderMaintenance) return 'suspended';
    if (srv.status === 'installing' || srv.status === 'restoring_backup') return 'installing';
    const res = fleetStats?.resources?.[srv.uuid];
    const raw = (res?.status || fleetStats?.statuses?.[srv.uuid] || srv.status || 'offline').toLowerCase();
    if (raw === 'running' || (raw === 'starting' && (res?.memory_bytes ?? 0) > 0)) return 'running';
    if (raw === 'starting') return 'starting';
    return 'offline';
};

const getExpiryInfo = (srv: Server) => {
    if (!srv.expiresAt) {
        return { ts: Number.MAX_SAFE_INTEGER, label: 'No Expiry', badge: 'Never', tone: 'muted' as const, daysLeft: null as number | null };
    }
    const ts = new Date(srv.expiresAt).getTime();
    if (Number.isNaN(ts)) {
        return { ts: Number.MAX_SAFE_INTEGER, label: srv.expiresAt, badge: 'Invalid', tone: 'muted' as const, daysLeft: null as number | null };
    }
    const diffMs = ts - Date.now();
    const daysLeft = Math.ceil(diffMs / 86400000);
    const dateStr = new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    if (srv.isExpired || diffMs <= 0) {
        return { ts, label: dateStr, badge: 'Expired', tone: 'danger' as const, daysLeft };
    }
    if (daysLeft <= 7) {
        return { ts, label: dateStr, badge: `${daysLeft}d left`, tone: 'warn' as const, daysLeft };
    }
    return { ts, label: dateStr, badge: `${daysLeft}d left`, tone: 'ok' as const, daysLeft };
};

export const DashboardFleetSorter: React.FC<Props> = ({ initialServers = [], fleetStats, compactHeader = false }) => {
    const { isAdmin } = useUserRole();
    const [allServers, setAllServers] = useState<Server[]>(initialServers);
    const [loadingAll, setLoadingAll] = useState<boolean>(true);

    const [sortField, setSortField] = useState<SortField>('disk');
    const [sortDir, setSortDir] = useState<SortDir>('desc');
    const [selectedNode, setSelectedNode] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [groupByNode, setGroupByNode] = useState<boolean>(false);
    const [query, setQuery] = useState<string>('');

    useEffect(() => {
        let cancelled = false;
        const loadAll = async () => {
            setLoadingAll(true);
            try {
                const first = await getServers({ page: 1, perPage: 100, type: isAdmin ? 'admin-all' : undefined });
                let combined = [...first.items];
                const totalPages = Math.min(first.pagination?.totalPages || 1, 10);
                if (totalPages > 1) {
                    const rest = await Promise.all(
                        Array.from({ length: totalPages - 1 }, (_, i) =>
                            getServers({ page: i + 2, perPage: 100, type: isAdmin ? 'admin-all' : undefined })
                        )
                    );
                    rest.forEach((r) => {
                        combined = combined.concat(r.items);
                    });
                }
                if (!cancelled && combined.length > 0) {
                    setAllServers(combined);
                }
            } catch {
                if (!cancelled && initialServers.length > 0) {
                    setAllServers(initialServers);
                }
            } finally {
                if (!cancelled) setLoadingAll(false);
            }
        };
        loadAll();
        return () => {
            cancelled = true;
        };
    }, [isAdmin]);

    useEffect(() => {
        if (allServers.length === 0 && initialServers.length > 0) {
            setAllServers(initialServers);
        }
    }, [initialServers]);

    const nodeCounts = useMemo(() => {
        const map = new Map<string, number>();
        allServers.forEach((srv) => {
            const node = srv.node || 'Unknown Node';
            map.set(node, (map.get(node) || 0) + 1);
        });
        return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [allServers]);

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
        } else {
            setSortField(field);
            setSortDir(DEFAULT_DIR[field]);
        }
    };

    const getSortMetrics = (srv: Server) => {
        const res = fleetStats?.resources?.[srv.uuid];
        const diskUsed = res?.disk_bytes ?? 0;
        const diskLimit = srv.limits.disk > 0 ? mbToBytes(srv.limits.disk) : 0;
        const memUsed = res?.memory_bytes ?? 0;
        const memLimit = srv.limits.memory > 0 ? mbToBytes(srv.limits.memory) : 0;
        const cpuUsed = res?.cpu_absolute ?? 0;
        const status = getEffectiveStatus(srv, fleetStats);
        const expiry = getExpiryInfo(srv);
        return { diskUsed, diskLimit, memUsed, memLimit, cpuUsed, status, expiry };
    };

    const filteredAndSorted = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = allServers.filter((srv) => {
            if (selectedNode !== 'all' && (srv.node || 'Unknown Node') !== selectedNode) return false;
            const st = getEffectiveStatus(srv, fleetStats);
            if (statusFilter === 'running' && st !== 'running') return false;
            if (statusFilter === 'offline' && st !== 'offline') return false;
            if (statusFilter === 'suspended' && st !== 'suspended') return false;
            if (statusFilter === 'expiring') {
                const exp = getExpiryInfo(srv);
                if (exp.daysLeft === null || exp.daysLeft > 7) return false;
            }
            if (q) {
                const alloc = srv.allocations?.[0];
                const addr = alloc ? `${alloc.alias || alloc.ip}:${alloc.port}` : '';
                const hay = `${srv.name} ${srv.id} ${srv.node} ${addr}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const statusRank: Record<string, number> = {
            running: 0,
            starting: 1,
            installing: 2,
            offline: 3,
            suspended: 4,
        };

        list.sort((a, b) => {
            const ma = getSortMetrics(a);
            const mb = getSortMetrics(b);
            let cmp = 0;

            if (sortField === 'disk') {
                const va = ma.diskUsed > 0 ? ma.diskUsed : ma.diskLimit;
                const vb = mb.diskUsed > 0 ? mb.diskUsed : mb.diskLimit;
                cmp = va - vb || ma.diskLimit - mb.diskLimit;
            } else if (sortField === 'memory') {
                const va = ma.memUsed > 0 ? ma.memUsed : ma.memLimit;
                const vb = mb.memUsed > 0 ? mb.memUsed : mb.memLimit;
                cmp = va - vb || ma.memLimit - mb.memLimit;
            } else if (sortField === 'cpu') {
                cmp = ma.cpuUsed - mb.cpuUsed || a.limits.cpu - b.limits.cpu;
            } else if (sortField === 'expiry') {
                cmp = ma.expiry.ts - mb.expiry.ts;
            } else if (sortField === 'node') {
                cmp = (a.node || '').localeCompare(b.node || '') || a.name.localeCompare(b.name);
            } else if (sortField === 'status') {
                cmp = (statusRank[ma.status] ?? 9) - (statusRank[mb.status] ?? 9) || a.name.localeCompare(b.name);
            } else {
                cmp = a.name.localeCompare(b.name);
            }

            return sortDir === 'asc' ? cmp : -cmp;
        });

        return list;
    }, [allServers, fleetStats, selectedNode, statusFilter, query, sortField, sortDir]);

    const groupedByNode = useMemo(() => {
        const groups = new Map<string, Server[]>();
        filteredAndSorted.forEach((srv) => {
            const node = srv.node || 'Unknown Node';
            if (!groups.has(node)) groups.set(node, []);
            groups.get(node)!.push(srv);
        });
        return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [filteredAndSorted]);

    const renderSortArrow = (field: SortField) => {
        if (sortField !== field) return <span className="opacity-35 ml-1">↕</span>;
        return <span className="text-[#4ade80] ml-1">{sortDir === 'desc' ? '↓' : '↑'}</span>;
    };

    const renderRows = (rows: Server[]) =>
        rows.map((srv) => {
            const m = getSortMetrics(srv);
            const alloc = srv.allocations?.[0];
            const addr = alloc ? `${alloc.alias || alloc.ip}:${alloc.port}` : 'No allocation';
            const diskPct = m.diskLimit > 0 ? Math.min(100, Math.round((m.diskUsed / m.diskLimit) * 100)) : 0;
            const memPct = m.memLimit > 0 ? Math.min(100, Math.round((m.memUsed / m.memLimit) * 100)) : 0;

            const dotClass =
                m.status === 'running'
                    ? 'bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.65)]'
                    : m.status === 'starting'
                    ? 'bg-[#F59E0B]'
                    : m.status === 'suspended'
                    ? 'bg-[#EF4444]'
                    : 'bg-[#52525B]';

            const expiryToneClass =
                m.expiry.tone === 'danger'
                    ? 'text-[#F87171] bg-[#EF4444]/15'
                    : m.expiry.tone === 'warn'
                    ? 'text-[#FBBF24] bg-[#F59E0B]/15'
                    : m.expiry.tone === 'ok'
                    ? 'text-[#34D399] bg-[#10B981]/15'
                    : 'text-[#8e84a8] bg-white/[0.04]';

            return (
                <Link
                    key={srv.uuid}
                    to={`/server/${srv.id}`}
                    className="gta-fleet-matrix-row grid grid-cols-1 md:grid-cols-12 items-center gap-3 px-4 py-3 rounded-2xl transition-colors no-underline group hover:bg-white/[0.04]"
                >
                    {/* Server */}
                    <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[13px] font-semibold text-[#f1eef8] group-hover:text-white truncate">
                                    {srv.name}
                                </span>
                                <span className="text-[10px] font-mono text-[#8e84a8] shrink-0">#{srv.id}</span>
                            </div>
                            <div className="text-[11px] font-mono text-[#7d7494] truncate">{addr}</div>
                        </div>
                    </div>

                    {/* Node */}
                    <div className="md:col-span-2 flex items-center">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium text-[#d6d0ea] bg-white/[0.05] truncate max-w-full">
                            {srv.node || 'Unknown'}
                        </span>
                    </div>

                    {/* Storage */}
                    <div className="md:col-span-2 min-w-0">
                        <div className="flex items-baseline justify-between gap-2 text-[11px] font-mono">
                            <span className="text-[#f1eef8] font-semibold tabular-nums">
                                {m.diskUsed > 0 ? bytesToString(m.diskUsed) : '0 B'}
                            </span>
                            <span className="text-[#8e84a8] tabular-nums">
                                / {m.diskLimit > 0 ? bytesToString(m.diskLimit) : '∞'}
                            </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/[0.07] mt-1 overflow-hidden">
                            <div
                                className={`h-full rounded-full ${
                                    diskPct > 90 ? 'bg-[#EF4444]' : diskPct > 75 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                                }`}
                                style={{ width: `${Math.max(diskPct, m.diskUsed > 0 ? 4 : 0)}%` }}
                            />
                        </div>
                    </div>

                    {/* RAM */}
                    <div className="md:col-span-1 min-w-0">
                        <div className="text-[11px] font-mono text-[#f1eef8] font-semibold tabular-nums">
                            {m.memUsed > 0 ? bytesToString(m.memUsed) : '0 B'}
                        </div>
                        <div className="text-[10px] font-mono text-[#8e84a8] tabular-nums">
                            / {m.memLimit > 0 ? bytesToString(m.memLimit) : '∞'} ({memPct}%)
                        </div>
                    </div>

                    {/* CPU */}
                    <div className="md:col-span-1 min-w-0">
                        <div className="text-[11px] font-mono text-[#f1eef8] font-semibold tabular-nums">
                            {m.cpuUsed.toFixed(1)}%
                        </div>
                        <div className="text-[10px] font-mono text-[#8e84a8] tabular-nums">
                            / {srv.limits.cpu > 0 ? `${srv.limits.cpu}%` : '∞'}
                        </div>
                    </div>

                    {/* Expiry */}
                    <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                        <div className="text-right">
                            <div className="text-[11px] font-mono text-[#d6d0ea]">{m.expiry.label}</div>
                            <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${expiryToneClass}`}>
                                {m.expiry.badge}
                            </span>
                        </div>
                        <span className="text-xs text-[#8e84a8] group-hover:text-white transition-colors hidden sm:inline">→</span>
                    </div>
                </Link>
            );
        });

    return (
        <div className="gta-fleet-matrix-card w-full space-y-4">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2.5">
                        <h2
                            className="text-base sm:text-lg font-bold tracking-wide uppercase text-[#f8f6fc] m-0"
                            style={{ fontFamily: compactHeader ? 'var(--font-sans)' : "'Oswald', 'Inter', sans-serif" }}
                        >
                            Fleet Resource &amp; Expiry Matrix
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono text-[#d6d0ea] bg-white/[0.06]">
                            {loadingAll ? 'Syncing…' : `${filteredAndSorted.length} / ${allServers.length}`}
                        </span>
                    </div>
                    <p className="text-xs text-[#8e84a8] mt-0.5 m-0">
                        Sort servers across nodes by storage (highest to lowest), RAM, CPU, expiry date, or status.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="gta-fleet-pill-tray inline-flex items-center p-1 rounded-full">
                        <button
                            type="button"
                            onClick={() => setGroupByNode(false)}
                            className={`gta-fleet-seg-btn px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                                !groupByNode ? 'is-active text-white' : 'text-[#9b93b8]'
                            }`}
                        >
                            All Servers
                        </button>
                        <button
                            type="button"
                            onClick={() => setGroupByNode(true)}
                            className={`gta-fleet-seg-btn px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                                groupByNode ? 'is-active text-white' : 'text-[#9b93b8]'
                            }`}
                        >
                            Group by Node
                        </button>
                    </div>

                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Filter name, ID, IP, node..."
                        className="gta-fleet-search px-4 py-1.5 rounded-full text-xs font-mono text-[#f1eef8] placeholder-[#8e84a8] outline-none w-52 sm:w-64"
                    />
                </div>
            </div>

            {/* Node Filter Pills */}
            {nodeCounts.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1">
                    <button
                        type="button"
                        onClick={() => setSelectedNode('all')}
                        className={`gta-fleet-pill px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                            selectedNode === 'all' ? 'is-active text-white' : 'text-[#a89fc0]'
                        }`}
                    >
                        All Nodes ({allServers.length})
                    </button>
                    {nodeCounts.map(([node, count]) => (
                        <button
                            key={node}
                            type="button"
                            onClick={() => setSelectedNode(node)}
                            className={`gta-fleet-pill px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                                selectedNode === node ? 'is-active text-white' : 'text-[#a89fc0]'
                            }`}
                        >
                            {node} ({count})
                        </button>
                    ))}
                </div>
            )}

            {/* Sort & Status Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-[#8e84a8] font-mono mr-1">Sort:</span>
                    {([
                        { id: 'disk' as const, label: 'Storage' },
                        { id: 'memory' as const, label: 'RAM' },
                        { id: 'cpu' as const, label: 'CPU' },
                        { id: 'expiry' as const, label: 'Expiry Date' },
                        { id: 'node' as const, label: 'Node' },
                        { id: 'status' as const, label: 'Status' },
                        { id: 'name' as const, label: 'Name' },
                    ]).map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSort(opt.id)}
                            className={`gta-fleet-pill px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                sortField === opt.id ? 'is-active text-white' : 'text-[#a89fc0]'
                            }`}
                        >
                            {opt.label}
                            {renderSortArrow(opt.id)}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {([
                        { id: 'all' as const, label: 'All' },
                        { id: 'running' as const, label: 'Running' },
                        { id: 'offline' as const, label: 'Offline' },
                        { id: 'suspended' as const, label: 'Suspended' },
                        { id: 'expiring' as const, label: 'Expiring ≤ 7d' },
                    ]).map((st) => (
                        <button
                            key={st.id}
                            type="button"
                            onClick={() => setStatusFilter(st.id)}
                            className={`gta-fleet-pill px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                statusFilter === st.id ? 'is-active text-white' : 'text-[#8e84a8]'
                            }`}
                        >
                            {st.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Table / Grouped Well */}
            <div className="gta-fleet-matrix-well">
                {/* Column Headers (Desktop) */}
                <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2.5 text-[10px] uppercase tracking-[0.1em] text-[#9b93b8] font-semibold border-b border-white/[0.05] select-none">
                    <button type="button" onClick={() => handleSort('name')} className="col-span-4 text-left bg-transparent border-0 text-inherit cursor-pointer p-0">
                        Server {renderSortArrow('name')}
                    </button>
                    <button type="button" onClick={() => handleSort('node')} className="col-span-2 text-left bg-transparent border-0 text-inherit cursor-pointer p-0">
                        Node {renderSortArrow('node')}
                    </button>
                    <button type="button" onClick={() => handleSort('disk')} className="col-span-2 text-left bg-transparent border-0 text-inherit cursor-pointer p-0">
                        Storage {renderSortArrow('disk')}
                    </button>
                    <button type="button" onClick={() => handleSort('memory')} className="col-span-1 text-left bg-transparent border-0 text-inherit cursor-pointer p-0">
                        RAM {renderSortArrow('memory')}
                    </button>
                    <button type="button" onClick={() => handleSort('cpu')} className="col-span-1 text-left bg-transparent border-0 text-inherit cursor-pointer p-0">
                        CPU {renderSortArrow('cpu')}
                    </button>
                    <button type="button" onClick={() => handleSort('expiry')} className="col-span-2 text-right bg-transparent border-0 text-inherit cursor-pointer p-0">
                        Expiry Date {renderSortArrow('expiry')}
                    </button>
                </div>

                {filteredAndSorted.length === 0 ? (
                    <div className="py-10 text-center text-xs font-mono text-[#8e84a8]">
                        {loadingAll ? 'Loading servers across nodes...' : 'No servers match the selected filters.'}
                    </div>
                ) : groupByNode ? (
                    <div className="space-y-4 p-2">
                        {groupedByNode.map(([node, rows]) => (
                            <div key={node} className="space-y-1">
                                <div className="flex items-center justify-between px-3 py-1.5 text-xs font-semibold text-[#d6d0ea] border-b border-white/[0.05]">
                                    <span>{node}</span>
                                    <span className="text-[11px] font-mono text-[#8e84a8]">{rows.length} servers</span>
                                </div>
                                <div className="divide-y divide-white/[0.03]">{renderRows(rows)}</div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="divide-y divide-white/[0.03] p-1">{renderRows(filteredAndSorted)}</div>
                )}
            </div>
        </div>
    );
};

export default DashboardFleetSorter;
