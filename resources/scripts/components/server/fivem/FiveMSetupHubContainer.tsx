import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ServerContext } from '@/state/server';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import http from '@/api/http';

interface HealthCheck {
    id: string;
    title: string;
    ok: boolean;
    level: 'ok' | 'warn' | 'error' | 'info';
    detail: string;
    action_label: string;
    action_route: string;
    external_url?: string;
}

interface SetupPayload {
    score: number;
    passed: number;
    total: number;
    txadmin_url?: string | null;
    txadmin_port?: number | null;
    checks: HealthCheck[];
}

const BEGINNER_GUIDES = [
    {
        q: 'What is a FiveM Artifact?',
        a: 'Artifacts are the official FXServer engine updates released by Cfx.re. Think of them like updating your server software (similar to PaperMC for Minecraft). Beginners should always pick the Recommended build.',
    },
    {
        q: 'How do I install a new script or resource?',
        a: '1) Upload the extracted resource folder into /resources/[custom]/ (make sure it contains fxmanifest.lua right inside it). 2) Open Resources and click "Enable cfg". 3) Click "Console Refresh" and "Start"!',
    },
    {
        q: 'How do I get a free Cfx.re License Key?',
        a: 'Sign in at portal.cfx.re/assets/registration-keys, register a new server key using your server IP, copy the cfxk_... token, and paste it inside our server.cfg Editor.',
    },
    {
        q: 'QBCore vs ESX vs Standalone — which should I pick?',
        a: 'Standalone is easiest if you just want free-roam/racing/menus with no database. QBCore and ESX are full Roleplay frameworks (jobs, economy, inventory, police) that require a MySQL database.',
    },
    {
        q: 'What does "ensure" mean in server.cfg?',
        a: 'Putting "ensure my_script" tells FiveM to start that resource automatically on boot (or restart it if it is already running). Adding "#" in front (#ensure my_script) disables it safely without deleting files.',
    },
    {
        q: 'Why does my server say "Could not find resource"?',
        a: 'Common beginner mistake: double-nested folders like /resources/my_script/my_script/fxmanifest.lua! Move the inner folder up one level so fxmanifest.lua sits directly inside /resources/[custom]/my_script/.',
    },
];

const QUICK_COMMANDS = [
    { cmd: 'refresh', desc: 'Rescan /resources folder after uploading a new script' },
    { cmd: 'ensure <resource>', desc: 'Start or restart a single resource live' },
    { cmd: 'stop <resource>', desc: 'Stop a buggy resource without rebooting' },
    { cmd: 'status', desc: 'List connected players, pings & IDs' },
    { cmd: 'restart <resource>', desc: 'Reload Lua changes in a resource immediately' },
];

export default function FiveMSetupHubContainer() {
    const server = ServerContext.useStoreState((s) => s.server.data);
    const uuid = server?.id || '';
    const isFiveM = Boolean(server?.isFiveM);

    const [loading, setLoading] = useState(true);
    const [data, setData] = useState<SetupPayload | null>(null);
    const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

    const load = useCallback(async () => {
        if (!uuid || !isFiveM) return;
        setLoading(true);
        try {
            const res = await http.get(`/api/client/servers/${uuid}/fivem/setup`);
            setData(res.data);
        } finally {
            setLoading(false);
        }
    }, [uuid, isFiveM]);

    useEffect(() => {
        load();
    }, [load]);

    const copyCmd = async (cmd: string) => {
        await navigator.clipboard.writeText(cmd);
        setCopiedCmd(cmd);
        setTimeout(() => setCopiedCmd(null), 1500);
    };

    if (!isFiveM) {
        return (
            <ServerContentBlock title="FiveM Setup Guide">
                <div className="gta-mc-card p-8 text-center max-w-xl mx-auto my-8">
                    <h2 className="text-lg font-semibold text-white mb-2">FiveM Only Feature</h2>
                    <p className="text-xs text-[#a1a1aa] m-0">The FiveM Setup Hub is available only for FiveM / RedM servers.</p>
                </div>
            </ServerContentBlock>
        );
    }

    return (
        <ServerContentBlock title="FiveM Setup Guide & Health">
            <div className="max-w-7xl mx-auto space-y-6 pb-12">
                {/* Hero Card */}
                <div className="gta-mc-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center flex-wrap gap-3 mb-1.5">
                            <h1 className="text-2xl sm:text-3xl font-semibold text-white m-0 tracking-tight">
                                FiveM Setup Hub
                            </h1>
                            <span className="gta-mc-well px-3 py-1 rounded-full text-[10px] font-mono uppercase text-[#10e8a8]">
                                Beginner Friendly
                            </span>
                        </div>
                        <p className="text-xs text-[#a1a1aa] max-w-2xl leading-relaxed m-0">
                            New to FiveM hosting? Follow this live health checklist to launch your server with zero guesswork — plus quick shortcuts to artifacts, resources, <code className="text-[#d4d4d8]">server.cfg</code>, and txAdmin.
                        </p>
                    </div>
                    <div className="flex items-center flex-wrap gap-2.5 shrink-0">
                        <button type="button" onClick={load} className="gta-mc-pill-btn text-xs cursor-pointer">
                            ↻ Re-Check Server
                        </button>
                        {data?.txadmin_url && (
                            <a
                                href={data.txadmin_url}
                                target="_blank"
                                rel="noreferrer"
                                className="gta-mc-pill-btn is-primary text-xs no-underline inline-flex items-center"
                            >
                                Open txAdmin ↗
                            </a>
                        )}
                    </div>
                </div>

                {/* Live Health Checklist */}
                {loading && !data ? (
                    <div className="py-16 flex flex-col items-center justify-center">
                        <Spinner size="large" />
                        <p className="text-xs text-[#71717a] mt-3 font-mono">Scanning your FiveM server configuration…</p>
                    </div>
                ) : (
                    <div className="gta-mc-card p-6 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                            <div>
                                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a1a1aa] block">
                                    Live Server Readiness Checklist
                                </span>
                                <span className="text-xs text-[#71717a]">
                                    {data?.passed ?? 0} of {data?.total ?? 0} checks passed
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="w-36 h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-[#10e8a8] transition-all duration-300"
                                        style={{ width: `${data?.score ?? 0}%` }}
                                    />
                                </div>
                                <span className="text-sm font-mono font-bold text-[#10e8a8]">
                                    {data?.score ?? 0}%
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {(data?.checks || []).map((c) => (
                                <div key={c.id} className="gta-mc-well p-4 flex flex-col justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <span
                                            className={`mt-0.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                                                c.ok
                                                    ? 'bg-[#10e8a8]'
                                                    : c.level === 'error'
                                                    ? 'bg-rose-400'
                                                    : c.level === 'warn'
                                                    ? 'bg-amber-400'
                                                    : 'bg-sky-400'
                                            }`}
                                        />
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold text-white">{c.title}</div>
                                            <p className="text-xs text-[#8a8a93] mt-1 leading-relaxed m-0">{c.detail}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-end gap-2">
                                        {c.external_url && (
                                            <a
                                                href={c.external_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="gta-mc-pill-btn !min-h-[30px] !px-3 text-[11px] no-underline inline-flex items-center"
                                            >
                                                Portal ↗
                                            </a>
                                        )}
                                        <Link
                                            to={c.action_route}
                                            className={`gta-mc-pill-btn !min-h-[30px] !px-3.5 text-[11px] no-underline inline-flex items-center ${c.ok ? '' : 'is-primary'}`}
                                        >
                                            {c.action_label}
                                        </Link>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Console Command Cheat Sheet */}
                <div className="gta-mc-card p-6 space-y-4">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a1a1aa] block">
                        Essential Console Commands (Click to Copy)
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {QUICK_COMMANDS.map((item) => (
                            <button
                                key={item.cmd}
                                type="button"
                                onClick={() => copyCmd(item.cmd)}
                                className="gta-mc-well p-3.5 text-left cursor-pointer hover:border-white/15 transition-colors"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <code className="text-xs font-mono font-semibold text-[#10e8a8]">{item.cmd}</code>
                                    <span className="text-[10px] font-mono text-[#71717a]">
                                        {copiedCmd === item.cmd ? 'Copied!' : 'Copy'}
                                    </span>
                                </div>
                                <p className="text-[11px] text-[#8a8a93] mt-1 m-0">{item.desc}</p>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Beginner Q&A Guide */}
                <div className="gta-mc-card p-6 space-y-4">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a1a1aa] block">
                        FiveM Beginner&apos;s Guide
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {BEGINNER_GUIDES.map((g) => (
                            <div key={g.q} className="gta-mc-well p-4 space-y-1.5">
                                <h3 className="text-sm font-semibold text-white m-0">{g.q}</h3>
                                <p className="text-xs text-[#a1a1aa] leading-relaxed m-0">{g.a}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </ServerContentBlock>
    );
}
