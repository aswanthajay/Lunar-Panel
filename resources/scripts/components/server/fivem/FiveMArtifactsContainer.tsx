import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ServerContext } from '@/state/server';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import http from '@/api/http';

interface ArtifactBuild {
    build: number;
    id: string;
    is_recommended?: boolean;
    is_optional?: boolean;
    download_url: string;
}

interface ArtifactCatalog {
    current_version: string;
    has_version_var: boolean;
    alpine_present: boolean;
    has_server_cfg: boolean;
    txadmin_port?: number | null;
    txadmin_url?: string | null;
    recommended: { build: string; id: string; download_url: string } | null;
    optional: { build: string; id: string; download_url: string } | null;
    latest: ArtifactBuild | { build: string; id: string; download_url: string } | null;
    builds: ArtifactBuild[];
    fetched_at: string;
    source: 'mirror' | 'fallback';
}

export default function FiveMArtifactsContainer() {
    const server = ServerContext.useStoreState((s) => s.server.data);
    const uuid = server?.id || '';
    const isFiveM = Boolean(server?.isFiveM);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [data, setData] = useState<ArtifactCatalog | null>(null);
    const [search, setSearch] = useState('');
    const [customVersion, setCustomVersion] = useState('');
    const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const load = useCallback(async () => {
        if (!uuid || !isFiveM) return;
        setLoading(true);
        try {
            const res = await http.get(`/api/client/servers/${uuid}/fivem/artifacts`);
            setData(res.data);
        } catch (err: any) {
            setNotice({
                type: 'error',
                text: err?.response?.data?.error || 'Could not load FiveM artifact catalog.',
            });
        } finally {
            setLoading(false);
        }
    }, [uuid, isFiveM]);

    useEffect(() => {
        load();
    }, [load]);

    const applyVersion = async (version: string) => {
        if (!uuid || !version.trim()) return;
        setSaving(version);
        setNotice(null);
        try {
            const res = await http.post(`/api/client/servers/${uuid}/fivem/artifacts/update`, { version: version.trim() });
            setNotice({ type: 'ok', text: res.data?.message || `Updated artifact version to ${version}.` });
            setCustomVersion('');
            await load();
        } catch (err: any) {
            setNotice({
                type: 'error',
                text: err?.response?.data?.error || err?.response?.data?.message || 'Failed to update FIVEM_VERSION.',
            });
        } finally {
            setSaving(null);
        }
    };

    const filteredBuilds = useMemo(() => {
        const list = data?.builds || [];
        const q = search.trim().toLowerCase();
        if (!q) return list;
        return list.filter((b) => String(b.build).includes(q) || b.id.toLowerCase().includes(q));
    }, [data, search]);

    if (!isFiveM) {
        return (
            <ServerContentBlock title="FiveM Artifacts">
                <div className="gta-mc-card p-8 text-center max-w-xl mx-auto my-8">
                    <h2 className="text-lg font-semibold text-white mb-2">FiveM Only Feature</h2>
                    <p className="text-xs text-[#a1a1aa] m-0">
                        The FXServer Artifact Manager is available only for FiveM / RedM (Cfx.re) servers.
                    </p>
                </div>
            </ServerContentBlock>
        );
    }

    return (
        <ServerContentBlock title="FiveM Artifacts Manager">
            <div className="max-w-7xl mx-auto space-y-6 pb-12">
                {/* Header */}
                <div className="gta-mc-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center flex-wrap gap-3 mb-1.5">
                            <span className="gta-mc-well inline-flex items-center justify-center w-9 h-9 rounded-full text-white shrink-0">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                                </svg>
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-semibold text-white m-0 tracking-tight">
                                FiveM Artifacts
                            </h1>
                            <span className="gta-mc-well px-3 py-1 rounded-full text-[10px] font-mono uppercase text-[#10e8a8]">
                                Cfx.re Linux Master
                            </span>
                        </div>
                        <p className="text-xs text-[#a1a1aa] max-w-2xl leading-relaxed m-0">
                            Artifacts are the core FXServer engine builds that power your FiveM server. Keep live servers on <strong className="text-white">Recommended</strong> for stability, or switch to a specific build when a script requires it.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={load}
                        className="gta-mc-pill-btn text-xs cursor-pointer shrink-0 inline-flex items-center gap-1.5"
                    >
                        ↻ Refresh Mirror
                    </button>
                </div>

                {notice && (
                    <div
                        className={`gta-mc-card px-5 py-3.5 text-xs flex items-center justify-between ${
                            notice.type === 'ok' ? 'text-[#10e8a8]' : 'text-rose-400'
                        }`}
                    >
                        <span>{notice.text}</span>
                        <button
                            type="button"
                            onClick={() => setNotice(null)}
                            className="bg-transparent border-0 text-inherit cursor-pointer font-mono ml-4"
                        >
                            ✕
                        </button>
                    </div>
                )}

                {loading && !data ? (
                    <div className="py-20 flex flex-col items-center justify-center">
                        <Spinner size="large" />
                        <p className="text-xs text-[#71717a] mt-3 font-mono">Fetching official Cfx.re artifacts…</p>
                    </div>
                ) : (
                    <>
                        {/* Current Status + Recommended / Optional Quick Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="gta-mc-card p-6 flex flex-col justify-between">
                                <div>
                                    <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa] block mb-2">
                                        Current Configured Build
                                    </span>
                                    <div className="text-2xl font-mono font-bold text-white break-all">
                                        {data?.current_version || 'recommended'}
                                    </div>
                                    <p className="text-xs text-[#8a8a93] mt-2 m-0">
                                        {data?.alpine_present
                                            ? 'FXServer runtime (/alpine) detected on disk.'
                                            : 'FXServer runtime will download on next boot/reinstall.'}
                                    </p>
                                </div>
                                <div className="pt-4 mt-4 border-t border-white/[0.06] flex items-center justify-between text-[11px]">
                                    <span className="text-[#71717a]">Startup variable</span>
                                    <span className={data?.has_version_var ? 'text-[#10e8a8] font-mono font-semibold' : 'text-amber-400 font-mono'}>
                                        {data?.has_version_var ? 'FIVEM_VERSION ready' : 'Manual / Custom Egg'}
                                    </span>
                                </div>
                            </div>

                            <div className="gta-mc-card p-6 flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                                            Recommended (Stable)
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#10e8a8]/15 text-[#10e8a8]">
                                            Best for Beginners
                                        </span>
                                    </div>
                                    <div className="text-2xl font-mono font-bold text-white">
                                        {data?.recommended ? `Build ${data.recommended.build}` : 'recommended'}
                                    </div>
                                    <p className="text-xs text-[#8a8a93] mt-2 m-0">
                                        Tested and verified by Cfx.re for production RP servers with QBCore, ESX, and custom scripts.
                                    </p>
                                </div>
                                <div className="pt-4 mt-4 border-t border-white/[0.06]">
                                    <button
                                        type="button"
                                        disabled={!data?.has_version_var || saving !== null}
                                        onClick={() => applyVersion(data?.recommended?.id || 'recommended')}
                                        className="gta-mc-pill-btn is-emerald w-full text-xs cursor-pointer disabled:opacity-40"
                                    >
                                        {saving === (data?.recommended?.id || 'recommended') ? 'Updating…' : 'Switch to Recommended'}
                                    </button>
                                </div>
                            </div>

                            <div className="gta-mc-card p-6 flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                                            Pin Custom Build
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.06] text-[#a1a1aa]">
                                            Manual
                                        </span>
                                    </div>
                                    <p className="text-xs text-[#8a8a93] mt-1 mb-3 m-0">
                                        Need a specific build number or keyword (<code className="text-[#d4d4d8]">recommended</code>, <code className="text-[#d4d4d8]">latest</code>)? Enter it below.
                                    </p>
                                    <input
                                        type="text"
                                        value={customVersion}
                                        onChange={(e) => setCustomVersion(e.target.value)}
                                        placeholder="e.g. recommended or 12913"
                                        className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                                    />
                                </div>
                                <div className="pt-4 mt-4 border-t border-white/[0.06]">
                                    <button
                                        type="button"
                                        disabled={!data?.has_version_var || !customVersion.trim() || saving !== null}
                                        onClick={() => applyVersion(customVersion)}
                                        className="gta-mc-pill-btn is-primary w-full text-xs cursor-pointer disabled:opacity-40"
                                    >
                                        {saving === customVersion && customVersion ? 'Applying…' : 'Apply Artifact Version'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {!data?.has_version_var && (
                            <div className="gta-mc-well px-5 py-4 text-xs text-amber-300">
                                <strong>Heads up:</strong> Your current FiveM egg doesn&apos;t define a <code className="font-mono">FIVEM_VERSION</code> startup variable. You can still browse and download official Cfx.re Linux artifact links below.
                            </div>
                        )}

                        {/* Builds Grid */}
                        <div className="gta-mc-card p-6 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a1a1aa]">
                                    Official Cfx.re Linux Builds ({filteredBuilds.length})
                                </span>
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Filter build number (e.g. 12913)…"
                                    className="gta-mc-input px-4 py-2 text-xs outline-none w-full sm:w-64"
                                />
                            </div>

                            {filteredBuilds.length === 0 ? (
                                <div className="py-10 text-center text-xs text-[#71717a]">
                                    {data?.source === 'fallback'
                                        ? 'Could not reach runtime.fivem.net right now. Try refreshing or visit https://runtime.fivem.net/artifacts/fivem/build_proot_linux/master/.'
                                        : 'No builds matched your search.'}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[520px] overflow-y-auto pr-1">
                                    {filteredBuilds.map((b) => {
                                        const isCurrent =
                                            data?.current_version === b.id ||
                                            data?.current_version === String(b.build);
                                        return (
                                            <div key={b.id} className="gta-mc-build-card p-4 flex items-center justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex items-center flex-wrap gap-1.5">
                                                        <span className="font-mono font-semibold text-sm text-white">
                                                            {b.build}
                                                        </span>
                                                        {b.is_recommended && (
                                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#10e8a8]/15 text-[#10e8a8]">
                                                                Recommended
                                                            </span>
                                                        )}
                                                        {b.is_optional && (
                                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300">
                                                                Optional
                                                            </span>
                                                        )}
                                                        {isCurrent && (
                                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/15 text-white">
                                                                Active
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[10px] font-mono text-[#71717a] truncate mt-1">
                                                        {b.id}
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <a
                                                        href={b.download_url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="gta-mc-pill-btn !min-h-[30px] !px-2.5 text-[11px] no-underline inline-flex items-center"
                                                        title="Download fx.tar.xz"
                                                    >
                                                        ↓
                                                    </a>
                                                    {data?.has_version_var && (
                                                        <button
                                                            type="button"
                                                            disabled={isCurrent || saving !== null}
                                                            onClick={() => applyVersion(b.id)}
                                                            className="gta-mc-pill-btn is-primary !min-h-[30px] !px-3.5 text-[11px] cursor-pointer disabled:opacity-40"
                                                        >
                                                            {saving === b.id ? '…' : isCurrent ? 'Set' : 'Use'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </ServerContentBlock>
    );
}
