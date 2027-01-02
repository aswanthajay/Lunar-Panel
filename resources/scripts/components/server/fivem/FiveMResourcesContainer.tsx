import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ServerContext } from '@/state/server';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import http from '@/api/http';

interface FiveMResource {
    name: string;
    category: string;
    path: string;
    manifest: string | null;
    status: 'enabled' | 'disabled' | 'unlisted';
    via_category: boolean;
}

interface ResourcesPayload {
    has_resources_dir: boolean;
    has_server_cfg: boolean;
    categories: string[];
    resources: FiveMResource[];
    summary: { total: number; enabled: number; disabled: number; unlisted: number };
}

export default function FiveMResourcesContainer() {
    const server = ServerContext.useStoreState((s) => s.server.data);
    const uuid = server?.id || '';
    const isFiveM = Boolean(server?.isFiveM);

    const [loading, setLoading] = useState(true);
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [data, setData] = useState<ResourcesPayload | null>(null);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled' | 'unlisted'>('all');
    const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    // Manifest preview modal
    const [manifestModal, setManifestModal] = useState<{ name: string; file: string; content: string } | null>(null);

    // Starter resource creator modal
    const [createOpen, setCreateOpen] = useState(false);
    const [newName, setNewName] = useState('');
    const [newCategory, setNewCategory] = useState('[custom]');
    const [newDesc, setNewDesc] = useState('');
    const [autoEnsure, setAutoEnsure] = useState(true);
    const [creating, setCreating] = useState(false);

    const load = useCallback(async () => {
        if (!uuid || !isFiveM) return;
        setLoading(true);
        try {
            const res = await http.get(`/api/client/servers/${uuid}/fivem/resources`);
            setData(res.data);
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Failed to scan /resources.' });
        } finally {
            setLoading(false);
        }
    }, [uuid, isFiveM]);

    useEffect(() => {
        load();
    }, [load]);

    const runAction = async (action: 'start' | 'stop' | 'restart' | 'refresh', name?: string) => {
        const key = `${action}:${name || 'all'}`;
        setBusyKey(key);
        setNotice(null);
        try {
            const res = await http.post(`/api/client/servers/${uuid}/fivem/resources/action`, { action, name });
            setNotice({ type: 'ok', text: res.data?.message || `Executed ${action}.` });
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Command failed (is the server online?).' });
        } finally {
            setBusyKey(null);
        }
    };

    const toggleCfg = async (res: FiveMResource) => {
        const key = `toggle:${res.name}`;
        setBusyKey(key);
        setNotice(null);
        try {
            const enable = res.status !== 'enabled';
            const resp = await http.post(`/api/client/servers/${uuid}/fivem/resources/toggle`, {
                name: res.name,
                enable,
            });
            setNotice({ type: 'ok', text: resp.data?.message || 'Updated server.cfg.' });
            await load();
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Failed to update server.cfg.' });
        } finally {
            setBusyKey(null);
        }
    };

    const openManifest = async (res: FiveMResource) => {
        setBusyKey(`manifest:${res.name}`);
        try {
            const resp = await http.post(`/api/client/servers/${uuid}/fivem/resources/manifest`, { path: res.path });
            setManifestModal({ name: res.name, file: resp.data.file, content: resp.data.content });
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'No fxmanifest.lua found.' });
        } finally {
            setBusyKey(null);
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newName.trim()) return;
        setCreating(true);
        setNotice(null);
        try {
            const resp = await http.post(`/api/client/servers/${uuid}/fivem/resources/create`, {
                name: newName.trim(),
                category: newCategory.trim() || '[custom]',
                description: newDesc.trim() || undefined,
                auto_ensure: autoEnsure,
            });
            setNotice({ type: 'ok', text: resp.data?.message || 'Resource created!' });
            setCreateOpen(false);
            setNewName('');
            setNewDesc('');
            await load();
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Failed to create starter resource.' });
        } finally {
            setCreating(false);
        }
    };

    const filtered = useMemo(() => {
        const list = data?.resources || [];
        const q = search.trim().toLowerCase();
        return list.filter((r) => {
            if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
            if (statusFilter !== 'all' && r.status !== statusFilter) return false;
            if (q && !r.name.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) return false;
            return true;
        });
    }, [data, search, categoryFilter, statusFilter]);

    if (!isFiveM) {
        return (
            <ServerContentBlock title="FiveM Resources">
                <div className="gta-mc-card p-8 text-center max-w-xl mx-auto my-8">
                    <h2 className="text-lg font-semibold text-white mb-2">FiveM Only Feature</h2>
                    <p className="text-xs text-[#a1a1aa] m-0">
                        The Resource Manager is available only for FiveM / RedM (Cfx.re) servers.
                    </p>
                </div>
            </ServerContentBlock>
        );
    }

    return (
        <ServerContentBlock title="FiveM Resources Manager">
            <div className="max-w-7xl mx-auto space-y-6 pb-12">
                {/* Header */}
                <div className="gta-mc-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center flex-wrap gap-3 mb-1.5">
                            <span className="gta-mc-well inline-flex items-center justify-center w-9 h-9 rounded-full text-white shrink-0">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                                </svg>
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-semibold text-white m-0 tracking-tight">
                                FiveM Resources
                            </h1>
                            <span className="gta-mc-well px-3 py-1 rounded-full text-[10px] font-mono uppercase text-[#10e8a8]">
                                /resources
                            </span>
                        </div>
                        <p className="text-xs text-[#a1a1aa] max-w-2xl leading-relaxed m-0">
                            Toggle scripts in <code className="text-[#d4d4d8]">server.cfg</code>, send live <code className="text-[#d4d4d8]">start / restart / stop / refresh</code> commands, inspect <code className="text-[#d4d4d8]">fxmanifest.lua</code>, or generate a starter resource in 1 click.
                        </p>
                    </div>
                    <div className="flex items-center flex-wrap gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => runAction('refresh')}
                            disabled={busyKey === 'refresh:all'}
                            className="gta-mc-pill-btn text-xs cursor-pointer"
                            title="Run 'refresh' on the live server console"
                        >
                            {busyKey === 'refresh:all' ? 'Refreshing…' : 'Console Refresh'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setCreateOpen(true)}
                            className="gta-mc-pill-btn is-primary text-xs cursor-pointer"
                        >
                            + New Starter Resource
                        </button>
                    </div>
                </div>

                {notice && (
                    <div className={`gta-mc-card px-5 py-3.5 text-xs flex items-center justify-between ${notice.type === 'ok' ? 'text-[#10e8a8]' : 'text-rose-400'}`}>
                        <span>{notice.text}</span>
                        <button type="button" onClick={() => setNotice(null)} className="bg-transparent border-0 text-inherit cursor-pointer font-mono ml-4">
                            ✕
                        </button>
                    </div>
                )}

                {/* Summary KPI Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {[
                        { label: 'Total Resources', value: data?.summary.total ?? 0, tone: 'text-white' },
                        { label: 'Enabled in cfg', value: data?.summary.enabled ?? 0, tone: 'text-[#10e8a8]' },
                        { label: 'Commented / Off', value: data?.summary.disabled ?? 0, tone: 'text-amber-300' },
                        { label: 'Not Listed in cfg', value: data?.summary.unlisted ?? 0, tone: 'text-[#a1a1aa]' },
                    ].map((s) => (
                        <div key={s.label} className="gta-mc-card p-5">
                            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa] block mb-1.5">
                                {s.label}
                            </span>
                            <div className={`text-3xl font-bold ${s.tone}`} style={{ fontFamily: "'Oswald', 'Inter', sans-serif" }}>
                                {s.value}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Filters + List */}
                <div className="gta-mc-card p-6 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                        <div className="gta-mc-tray inline-flex items-center overflow-x-auto max-w-full">
                            {(['all', 'enabled', 'disabled', 'unlisted'] as const).map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    className={`gta-mc-tab text-xs capitalize cursor-pointer whitespace-nowrap ${statusFilter === st ? 'is-active' : ''}`}
                                >
                                    {st}
                                </button>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <select
                                value={categoryFilter}
                                onChange={(e) => setCategoryFilter(e.target.value)}
                                className="gta-mc-input px-4 py-2 text-xs outline-none cursor-pointer"
                            >
                                <option value="all">All Folders</option>
                                <option value="root">/resources (root)</option>
                                {(data?.categories || []).map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search resource…"
                                className="gta-mc-input px-4 py-2 text-xs outline-none w-52"
                            />
                        </div>
                    </div>

                    {loading ? (
                        <div className="py-16 flex flex-col items-center justify-center">
                            <Spinner size="large" />
                            <p className="text-xs text-[#71717a] mt-3 font-mono">Scanning /resources & parsing server.cfg…</p>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="py-12 text-center text-xs text-[#71717a] space-y-3">
                            <p className="m-0">No resources matched your filter.</p>
                            {data && !data.has_resources_dir && (
                                <button
                                    type="button"
                                    onClick={() => setCreateOpen(true)}
                                    className="gta-mc-pill-btn is-emerald text-xs cursor-pointer"
                                >
                                    Create Your First Starter Resource
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {filtered.map((r) => (
                                <div key={r.path} className="gta-mc-well px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center flex-wrap gap-2">
                                            <span
                                                className={`w-2 h-2 rounded-full shrink-0 ${
                                                    r.status === 'enabled'
                                                        ? 'bg-[#10e8a8]'
                                                        : r.status === 'disabled'
                                                        ? 'bg-amber-400'
                                                        : 'bg-zinc-600'
                                                }`}
                                            />
                                            <span className="font-mono font-semibold text-sm text-white truncate">
                                                {r.name}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.06] text-[#a1a1aa]">
                                                {r.category}
                                            </span>
                                            {r.manifest ? (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#10e8a8]/12 text-[#10e8a8]">
                                                    {r.manifest}
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/12 text-amber-300">
                                                    no manifest
                                                </span>
                                            )}
                                            {r.via_category && (
                                                <span className="text-[10px] font-mono text-[#71717a]">
                                                    via {r.category}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-[11px] font-mono text-[#71717a] mt-1 truncate">
                                            {r.path}
                                        </div>
                                    </div>

                                    <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                                        {r.manifest && (
                                            <button
                                                type="button"
                                                onClick={() => openManifest(r)}
                                                className="gta-mc-pill-btn !min-h-[30px] !px-3 text-[11px] cursor-pointer"
                                            >
                                                Manifest
                                            </button>
                                        )}
                                        <Link
                                            to={`/server/${uuid}/files#${r.path}`}
                                            className="gta-mc-pill-btn !min-h-[30px] !px-3 text-[11px] no-underline inline-flex items-center"
                                        >
                                            Files
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() => runAction('restart', r.name)}
                                            disabled={busyKey === `restart:${r.name}`}
                                            className="gta-mc-pill-btn !min-h-[30px] !px-3 text-[11px] cursor-pointer"
                                        >
                                            Restart
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => runAction(r.status === 'enabled' ? 'stop' : 'start', r.name)}
                                            className="gta-mc-pill-btn !min-h-[30px] !px-3 text-[11px] cursor-pointer"
                                        >
                                            {r.status === 'enabled' ? 'Stop' : 'Start'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => toggleCfg(r)}
                                            disabled={!data?.has_server_cfg || busyKey === `toggle:${r.name}`}
                                            className={`gta-mc-pill-btn !min-h-[30px] !px-3.5 text-[11px] cursor-pointer disabled:opacity-40 ${
                                                r.status === 'enabled' ? '' : 'is-emerald'
                                            }`}
                                        >
                                            {r.status === 'enabled' ? 'Disable cfg' : 'Enable cfg'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Manifest Preview Modal */}
            {manifestModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setManifestModal(null)}>
                    <div className="gta-mc-card w-full max-w-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                            <div>
                                <h3 className="text-sm font-semibold text-white m-0">{manifestModal.name}</h3>
                                <span className="text-[11px] font-mono text-[#71717a]">{manifestModal.file}</span>
                            </div>
                            <button type="button" onClick={() => setManifestModal(null)} className="gta-mc-well w-8 h-8 rounded-full text-[#a1a1aa] hover:text-white cursor-pointer">
                                ✕
                            </button>
                        </div>
                        <pre className="gta-mc-well p-4 text-xs font-mono text-[#e4e4e7] overflow-auto max-h-96 whitespace-pre-wrap m-0">
                            {manifestModal.content}
                        </pre>
                    </div>
                </div>
            )}

            {/* Starter Resource Creator Modal */}
            {createOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => !creating && setCreateOpen(false)}>
                    <form onSubmit={handleCreate} className="gta-mc-card w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                            <div>
                                <h3 className="text-sm font-semibold text-white m-0">New Starter Resource</h3>
                                <span className="text-[11px] text-[#71717a]">Creates fxmanifest.lua, client.lua &amp; server.lua</span>
                            </div>
                            <button type="button" onClick={() => !creating && setCreateOpen(false)} className="gta-mc-well w-8 h-8 rounded-full text-[#a1a1aa] hover:text-white cursor-pointer">
                                ✕
                            </button>
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#a1a1aa] block mb-1.5">
                                Resource Name
                            </label>
                            <input
                                type="text"
                                required
                                value={newName}
                                onChange={(e) => setNewName(e.target.value)}
                                placeholder="my_first_script"
                                className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#a1a1aa] block mb-1.5">
                                Category Folder
                            </label>
                            <input
                                type="text"
                                value={newCategory}
                                onChange={(e) => setNewCategory(e.target.value)}
                                placeholder="[custom]"
                                className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#a1a1aa] block mb-1.5">
                                Description (Optional)
                            </label>
                            <input
                                type="text"
                                value={newDesc}
                                onChange={(e) => setNewDesc(e.target.value)}
                                placeholder="Custom RP script for our server"
                                className="gta-mc-input w-full px-4 py-2 text-xs outline-none"
                            />
                        </div>
                        <label className="flex items-center gap-2.5 text-xs text-[#d4d4d8] cursor-pointer">
                            <input
                                type="checkbox"
                                checked={autoEnsure}
                                onChange={(e) => setAutoEnsure(e.target.checked)}
                                className="rounded"
                            />
                            Automatically add <code className="font-mono text-[#10e8a8]">ensure</code> to server.cfg
                        </label>
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                            <button type="button" onClick={() => setCreateOpen(false)} className="gta-mc-pill-btn text-xs cursor-pointer">
                                Cancel
                            </button>
                            <button type="submit" disabled={creating || !newName.trim()} className="gta-mc-pill-btn is-emerald text-xs cursor-pointer disabled:opacity-40">
                                {creating ? 'Creating…' : 'Create Resource'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </ServerContentBlock>
    );
}
