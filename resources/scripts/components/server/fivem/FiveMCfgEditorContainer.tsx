import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ServerContext } from '@/state/server';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import http from '@/api/http';

const GAME_BUILDS = [
    { value: '', label: 'Default (Server Artifact)' },
    { value: '2372', label: '2372 — Los Santos Tuners' },
    { value: '2699', label: '2699 — Criminal Enterprises' },
    { value: '2802', label: '2802 — Drug Wars' },
    { value: '2944', label: '2944 — San Andreas Mercenaries' },
    { value: '3095', label: '3095 — The Chop Shop (Popular)' },
    { value: '3258', label: '3258 — Bottom Dollar Bounties' },
    { value: '3407', label: '3407 — Agents of Sabotage' },
];

const FIVEM_COLORS = [
    { code: '^0', color: '#FFFFFF', label: 'White' },
    { code: '^1', color: '#FF4444', label: 'Red' },
    { code: '^2', color: '#4ADE80', label: 'Green' },
    { code: '^3', color: '#FACC15', label: 'Yellow' },
    { code: '^4', color: '#60A5FA', label: 'Blue' },
    { code: '^5', color: '#22D3EE', label: 'Cyan' },
    { code: '^6', color: '#E879F9', label: 'Pink' },
    { code: '^8', color: '#FB7185', label: 'Rose' },
    { code: '^9', color: '#A1A1AA', label: 'Grey' },
];

function renderFiveMText(text: string): React.ReactNode {
    if (!text) return 'My FiveM Server';
    const colors: Record<string, string> = {
        '0': '#FFFFFF', '1': '#FF4444', '2': '#4ADE80', '3': '#FACC15',
        '4': '#60A5FA', '5': '#22D3EE', '6': '#E879F9', '7': '#FFFFFF',
        '8': '#FB7185', '9': '#A1A1AA',
    };
    const parts = text.split(/(\^[0-9])/g);
    let current = '#FFFFFF';
    return (
        <>
            {parts.map((p, i) => {
                if (/^\^[0-9]$/.test(p)) {
                    current = colors[p[1]] || '#FFFFFF';
                    return null;
                }
                return <span key={i} style={{ color: current }}>{p}</span>;
            })}
        </>
    );
}

export default function FiveMCfgEditorContainer() {
    const server = ServerContext.useStoreState((s) => s.server.data);
    const uuid = server?.id || '';
    const isFiveM = Boolean(server?.isFiveM);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [tab, setTab] = useState<'visual' | 'raw'>('visual');
    const [settings, setSettings] = useState<Record<string, string>>({});
    const [originalSettings, setOriginalSettings] = useState<Record<string, string>>({});
    const [raw, setRaw] = useState('');
    const [originalRaw, setOriginalRaw] = useState('');
    const [fileExists, setFileExists] = useState(true);
    const [showKeys, setShowKeys] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const load = useCallback(async () => {
        if (!uuid || !isFiveM) return;
        setLoading(true);
        try {
            const res = await http.get(`/api/client/servers/${uuid}/fivem/cfg`);
            setSettings(res.data.settings || {});
            setOriginalSettings(res.data.settings || {});
            setRaw(res.data.raw || '');
            setOriginalRaw(res.data.raw || '');
            setFileExists(Boolean(res.data.file_exists));
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Could not load /server.cfg.' });
        } finally {
            setLoading(false);
        }
    }, [uuid, isFiveM]);

    useEffect(() => {
        load();
    }, [load]);

    const setField = (k: string, v: string) => setSettings((p) => ({ ...p, [k]: v }));

    const hasChanges = useMemo(() => {
        if (tab === 'raw') return raw !== originalRaw;
        return JSON.stringify(settings) !== JSON.stringify(originalSettings);
    }, [tab, raw, originalRaw, settings, originalSettings]);

    const save = async (restart = false) => {
        setSaving(true);
        setNotice(null);
        try {
            if (tab === 'raw') {
                const res = await http.post(`/api/client/servers/${uuid}/fivem/cfg/raw`, {
                    content: raw,
                    restart_server: restart,
                });
                setOriginalRaw(raw);
                if (res.data.settings) {
                    setSettings(res.data.settings);
                    setOriginalSettings(res.data.settings);
                }
                setFileExists(true);
                setNotice({ type: 'ok', text: res.data.message || 'Saved raw /server.cfg.' });
            } else {
                const res = await http.post(`/api/client/servers/${uuid}/fivem/cfg`, {
                    settings,
                    restart_server: restart,
                });
                setOriginalSettings({ ...settings });
                if (res.data.raw) {
                    setRaw(res.data.raw);
                    setOriginalRaw(res.data.raw);
                }
                setFileExists(true);
                setNotice({ type: 'ok', text: res.data.message || 'Saved /server.cfg.' });
            }
        } catch (err: any) {
            setNotice({ type: 'error', text: err?.response?.data?.error || 'Failed to save /server.cfg.' });
        } finally {
            setSaving(false);
        }
    };

    if (!isFiveM) {
        return (
            <ServerContentBlock title="server.cfg Editor">
                <div className="gta-mc-card p-8 text-center max-w-xl mx-auto my-8">
                    <h2 className="text-lg font-semibold text-white mb-2">FiveM Only Feature</h2>
                    <p className="text-xs text-[#a1a1aa] m-0">The visual server.cfg editor is available only for FiveM / RedM servers.</p>
                </div>
            </ServerContentBlock>
        );
    }

    if (loading) {
        return (
            <ServerContentBlock title="server.cfg Editor">
                <div className="py-24 flex flex-col items-center justify-center">
                    <Spinner size="large" />
                    <p className="text-xs text-[#71717a] mt-4 font-mono">Reading /server.cfg…</p>
                </div>
            </ServerContentBlock>
        );
    }

    return (
        <ServerContentBlock title="FiveM server.cfg Editor">
            <div className="max-w-7xl mx-auto space-y-6 pb-28">
                {/* Header */}
                <div className="gta-mc-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center flex-wrap gap-3 mb-1.5">
                            <h1 className="text-2xl sm:text-3xl font-semibold text-white m-0 tracking-tight">
                                server.cfg Editor
                            </h1>
                            <span className="gta-mc-well px-3 py-1 rounded-full text-[10px] font-mono uppercase text-[#10e8a8]">
                                /server.cfg
                            </span>
                            {!fileExists && (
                                <span className="gta-mc-well px-3 py-1 rounded-full text-[10px] font-mono uppercase text-amber-300">
                                    New Template
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-[#a1a1aa] max-w-2xl leading-relaxed m-0">
                            Edit server name, license key, max slots, OneSync, DLC game build, and tags visually — comments and custom lines in <code className="text-[#d4d4d8]">server.cfg</code> are preserved automatically.
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                        <button type="button" onClick={load} className="gta-mc-pill-btn text-xs cursor-pointer">
                            ↻ Reload
                        </button>
                        <Link to={`/server/${uuid}/files`} className="gta-mc-pill-btn text-xs no-underline inline-flex items-center">
                            File Manager →
                        </Link>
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

                {/* Mode Tray */}
                <div className="gta-mc-tray inline-flex items-center">
                    <button type="button" onClick={() => setTab('visual')} className={`gta-mc-tab text-xs cursor-pointer ${tab === 'visual' ? 'is-active' : ''}`}>
                        Visual Editor
                    </button>
                    <button type="button" onClick={() => setTab('raw')} className={`gta-mc-tab text-xs cursor-pointer ${tab === 'raw' ? 'is-active' : ''}`}>
                        Raw server.cfg
                    </button>
                </div>

                {tab === 'visual' ? (
                    <div className="space-y-5">
                        {/* Hostname + Live Color Preview */}
                        <div className="gta-mc-card p-6 space-y-4">
                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                                <div className="flex-1 space-y-3">
                                    <label className="text-sm font-semibold text-white block">
                                        Server Hostname (sv_hostname)
                                    </label>
                                    <input
                                        type="text"
                                        value={settings.sv_hostname || ''}
                                        onChange={(e) => setField('sv_hostname', e.target.value)}
                                        placeholder="^2My RP Server ^7| Powered by Lunar Cloud"
                                        className="gta-mc-input w-full px-4 py-2.5 text-xs font-mono outline-none"
                                    />
                                    <div className="flex items-center flex-wrap gap-1.5">
                                        <span className="text-[10px] font-mono text-[#71717a] mr-1">Color:</span>
                                        {FIVEM_COLORS.map((c) => (
                                            <button
                                                key={c.code}
                                                type="button"
                                                onClick={() => setField('sv_hostname', (settings.sv_hostname || '') + c.code)}
                                                style={{ color: c.color }}
                                                className="gta-mc-chip text-[10px] font-mono font-semibold cursor-pointer"
                                                title={c.label}
                                            >
                                                {c.code}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="gta-mc-well w-full lg:w-[360px] p-4 shrink-0">
                                    <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#71717a] mb-2">
                                        Server Browser Preview
                                    </div>
                                    <div className="text-sm font-semibold leading-snug break-words">
                                        {renderFiveMText(settings.sv_hostname || server?.name || 'My FiveM Server')}
                                    </div>
                                    <div className="text-[11px] text-[#71717a] mt-1 font-mono">
                                        {settings.sv_maxclients || '48'} slots · {settings.locale || 'en-US'} · Build {settings.sv_enforceGameBuild || 'default'}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Core Settings */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="gta-mc-card p-5 space-y-2">
                                <label className="text-xs font-semibold text-white block">Max Players (sv_maxclients)</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="2048"
                                    value={settings.sv_maxclients || '48'}
                                    onChange={(e) => setField('sv_maxclients', e.target.value)}
                                    className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                                />
                                <p className="text-[11px] text-[#71717a] m-0">Use &le;48 for most free Cfx.re license tiers.</p>
                            </div>
                            <div className="gta-mc-card p-5 space-y-2">
                                <label className="text-xs font-semibold text-white block">OneSync Mode (onesync)</label>
                                <select
                                    value={settings.onesync || 'on'}
                                    onChange={(e) => setField('onesync', e.target.value)}
                                    className="gta-mc-input w-full px-4 py-2 text-xs outline-none cursor-pointer"
                                >
                                    <option value="on">on (Infinity — Recommended)</option>
                                    <option value="legacy">legacy</option>
                                    <option value="off">off</option>
                                </select>
                                <p className="text-[11px] text-[#71717a] m-0">Required for QBCore, ESX &amp; &gt;32 players.</p>
                            </div>
                            <div className="gta-mc-card p-5 space-y-2">
                                <label className="text-xs font-semibold text-white block">DLC Game Build (sv_enforceGameBuild)</label>
                                <select
                                    value={settings.sv_enforceGameBuild || ''}
                                    onChange={(e) => setField('sv_enforceGameBuild', e.target.value)}
                                    className="gta-mc-input w-full px-4 py-2 text-xs outline-none cursor-pointer"
                                >
                                    {GAME_BUILDS.map((b) => (
                                        <option key={b.value} value={b.value}>{b.label}</option>
                                    ))}
                                </select>
                                <p className="text-[11px] text-[#71717a] m-0">Unlocks newer GTA Online vehicles &amp; maps.</p>
                            </div>
                        </div>

                        {/* License Keys */}
                        <div className="gta-mc-card p-6 space-y-4">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <h3 className="text-sm font-semibold text-white m-0">Authentication &amp; License Keys</h3>
                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowKeys((v) => !v)}
                                        className="text-xs text-[#10e8a8] bg-transparent border-0 cursor-pointer"
                                    >
                                        {showKeys ? 'Hide Keys' : 'Show Keys'}
                                    </button>
                                    <a
                                        href="https://portal.cfx.re/assets/registration-keys"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-xs text-[#a1a1aa] hover:text-white no-underline"
                                    >
                                        Get Free Cfx.re Key ↗
                                    </a>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-xs text-[#d4d4d8] block mb-1.5">Cfx.re License Key (sv_licenseKey)</label>
                                    <input
                                        type={showKeys ? 'text' : 'password'}
                                        value={settings.sv_licenseKey || ''}
                                        onChange={(e) => setField('sv_licenseKey', e.target.value)}
                                        placeholder="cfxk_..."
                                        className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-[#d4d4d8] block mb-1.5">Steam Web API Key (steam_webApiKey)</label>
                                    <input
                                        type={showKeys ? 'text' : 'password'}
                                        value={settings.steam_webApiKey || ''}
                                        onChange={(e) => setField('steam_webApiKey', e.target.value)}
                                        placeholder="Optional — needed for Steam identifiers"
                                        className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Listing Metadata */}
                        <div className="gta-mc-card p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Project Name (sv_projectName)</label>
                                <input type="text" value={settings.sv_projectName || ''} onChange={(e) => setField('sv_projectName', e.target.value)} className="gta-mc-input w-full px-4 py-2 text-xs outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Project Description (sv_projectDesc)</label>
                                <input type="text" value={settings.sv_projectDesc || ''} onChange={(e) => setField('sv_projectDesc', e.target.value)} className="gta-mc-input w-full px-4 py-2 text-xs outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Tags (comma separated)</label>
                                <input type="text" value={settings.tags || ''} onChange={(e) => setField('tags', e.target.value)} placeholder="roleplay, qbcore, india" className="gta-mc-input w-full px-4 py-2 text-xs outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Locale (e.g. en-US, en-IN)</label>
                                <input type="text" value={settings.locale || ''} onChange={(e) => setField('locale', e.target.value)} placeholder="en-US" className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Banner Detail URL (1865x108)</label>
                                <input type="url" value={settings.banner_detail || ''} onChange={(e) => setField('banner_detail', e.target.value)} placeholder="https://..." className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none" />
                            </div>
                            <div>
                                <label className="text-xs text-[#d4d4d8] block mb-1.5">Banner Connecting URL</label>
                                <input type="url" value={settings.banner_connecting || ''} onChange={(e) => setField('banner_connecting', e.target.value)} placeholder="https://..." className="gta-mc-input w-full px-4 py-2 text-xs font-mono outline-none" />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="gta-mc-card p-6 space-y-4">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <span className="text-sm font-semibold text-white">Raw /server.cfg</span>
                            <button
                                type="button"
                                onClick={() => setRaw(originalRaw)}
                                disabled={raw === originalRaw}
                                className="gta-mc-pill-btn !min-h-[32px] text-xs cursor-pointer disabled:opacity-40"
                            >
                                Revert
                            </button>
                        </div>
                        <textarea
                            rows={24}
                            value={raw}
                            onChange={(e) => setRaw(e.target.value)}
                            spellCheck={false}
                            className="gta-mc-textarea w-full p-4 text-xs font-mono outline-none leading-relaxed resize-y"
                        />
                    </div>
                )}

                {/* Floating Pill Save Bar */}
                <div className="fixed bottom-5 left-0 right-0 z-40 max-w-4xl mx-auto px-4 pointer-events-none">
                    <div className="gta-mc-savebar px-5 py-3 flex items-center justify-between gap-4 pointer-events-auto">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${hasChanges ? 'bg-amber-400 animate-pulse' : 'bg-[#10e8a8]'}`} />
                            <span className="text-xs font-medium text-[#d4d4d8] truncate">
                                {hasChanges ? 'Unsaved changes in server.cfg' : 'server.cfg up to date'}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button type="button" onClick={() => save(false)} disabled={saving} className="gta-mc-pill-btn !min-h-[34px] text-xs cursor-pointer disabled:opacity-50">
                                {saving ? 'Saving…' : 'Save cfg'}
                            </button>
                            <button type="button" onClick={() => save(true)} disabled={saving} className="gta-mc-pill-btn is-emerald !min-h-[34px] text-xs cursor-pointer disabled:opacity-50">
                                {saving ? 'Applying…' : 'Save & Restart'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </ServerContentBlock>
    );
}
