import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import http from '@/api/http';
import { ServerContext } from '@/state/server';
import { getActiveTheme, subscribeThemeChange } from '@/lib/theme';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'error';
    text: string;
    timestamp: string;
    discordUrl?: string;
}

const createSessionId = (serverId: string) =>
    `panel-${serverId}-${Math.random().toString(36).slice(2, 10)}`;

export default () => {
    const server = ServerContext.useStoreState((state) => state.server.data);
    const serverId = server?.id || '';
    const serverName = server?.name || 'Server';

    const [open, setOpen] = useState(false);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [activeTheme, setActiveTheme] = useState(() => getActiveTheme());

    useEffect(() => subscribeThemeChange(setActiveTheme), []);

    const isGta6 = activeTheme === 'gta6';
    const p = isGta6
        ? {
              surface: 'rgba(25, 19, 37, 0.94)',
              pillBg: 'rgba(25, 19, 37, 0.95)',
              well: 'rgba(15, 11, 23, 0.9)',
              inputBg: 'rgba(15, 11, 23, 0.92)',
              shadow: '10px 10px 26px #0c0813, -8px -8px 22px rgba(40, 31, 60, 0.55)',
              btnShadow: '4px 4px 8px #0c0813, -3px -3px 7px #281f3c',
              pillShadow: '6px 6px 14px #0c0813, -4px -4px 11px rgba(40, 31, 60, 0.75)',
              insetShadow: 'inset 5px 5px 12px #0c0813, inset -4px -4px 10px rgba(40, 31, 60, 0.45)',
              inputInset: 'inset 4px 4px 8px #0c0813, inset -3px -3px 7px rgba(40, 31, 60, 0.4)',
              border: 'border-[#2d2342]/70',
              divider: 'border-[#2d2342]/60',
              bubble: 'bg-[#1e172d] border border-[#2d2342] text-[#ede9f8]',
              bubbleMuted: 'bg-[#1e172d] border border-[#2d2342] text-[#a89fc0]',
              muted: 'text-[#a89fc0]',
              dim: 'text-[#7f7699]',
          }
        : {
              surface: 'rgba(20, 20, 23, 0.96)',
              pillBg: 'rgba(20, 20, 23, 0.96)',
              well: 'rgba(12, 12, 14, 0.94)',
              inputBg: 'rgba(12, 12, 14, 0.95)',
              shadow: '10px 10px 26px #050506, -8px -8px 22px rgba(42, 42, 48, 0.5)',
              btnShadow: '4px 4px 8px #050506, -3px -3px 7px #26262b',
              pillShadow: '6px 6px 14px #050506, -4px -4px 11px rgba(42, 42, 48, 0.6)',
              insetShadow: 'inset 5px 5px 12px #040405, inset -4px -4px 10px rgba(42, 42, 48, 0.4)',
              inputInset: 'inset 4px 4px 8px #040405, inset -3px -3px 7px rgba(42, 42, 48, 0.35)',
              border: 'border-white/10',
              divider: 'border-white/[0.07]',
              bubble: 'bg-[#1c1c20] border border-white/10 text-[#f4f4f5]',
              bubbleMuted: 'bg-[#1c1c20] border border-white/10 text-[#a1a1aa]',
              muted: 'text-[#a1a1aa]',
              dim: 'text-[#71717a]',
          };
    const scrollRef = useRef<HTMLDivElement | null>(null);

    const sessionId = useMemo(() => createSessionId(serverId || 'global'), [serverId]);

    useEffect(() => {
        setMessages([
            {
                id: 'welcome',
                role: 'assistant',
                text: `Hi! I'm Marionette AI. Ask me about ${serverName} (${serverId}) — crashes, console errors, startup flags, or performance.`,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
        ]);
    }, [serverId, serverName]);

    useEffect(() => {
        if (open && scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, open]);

    const sendMessage = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const trimmed = input.trim();
        if (!trimmed || sending) return;

        const userMsg: ChatMessage = {
            id: `u-${Date.now()}`,
            role: 'user',
            text: trimmed,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, userMsg]);
        setInput('');
        setSending(true);

        try {
            const { data } = await http.post('/api/client/marionette/chat', {
                message: trimmed,
                serverId,
                sessionId,
            });

            const replyText =
                data?.reply ||
                data?.response ||
                data?.message ||
                data?.answer ||
                data?.content ||
                (data?.ok === false && data?.error ? data.error : 'No response received from Marionette.');

            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: data?.ok === false ? 'error' : 'assistant',
                    text: String(replyText),
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    discordUrl: typeof data?.discordUrl === 'string' ? data.discordUrl : undefined,
                },
            ]);
        } catch (err: any) {
            const errMsg =
                err?.response?.data?.error ||
                err?.response?.data?.message ||
                'Unable to reach Marionette AI right now. You can escalate to Discord Support below.';
            setMessages((prev) => [
                ...prev,
                {
                    id: `e-${Date.now()}`,
                    role: 'error',
                    text: String(errMsg),
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
            ]);
        } finally {
            setSending(false);
        }
    };

    if (!serverId) {
        return null;
    }

    return (
        <div className="hidden sm:flex fixed bottom-5 right-5 z-50 flex-col items-end font-sans">
            {open && (
                <div
                    className={`mb-3.5 w-[340px] sm:w-[390px] max-w-[calc(100vw-2rem)] rounded-[24px] overflow-hidden flex flex-col backdrop-blur-xl border ${p.border}`}
                    style={{
                        background: p.surface,
                        boxShadow: p.shadow,
                    }}
                >
                    {/* Header */}
                    <div className={`flex items-center justify-between px-4 py-3.5 border-b ${p.divider}`}>
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.75)] shrink-0" />
                            <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-[#f4f4f5] tracking-tight truncate">
                                    Marionette AI
                                </div>
                                <div className={`text-[10px] font-mono ${p.muted} truncate`}>
                                    ID {serverId}
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${p.muted} hover:text-white transition-colors cursor-pointer`}
                            style={{
                                background: p.pillBg,
                                boxShadow: p.btnShadow,
                            }}
                            aria-label="Close Marionette chat"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    {/* Messages */}
                    <div
                        ref={scrollRef}
                        className="p-3.5 space-y-2.5 h-[300px] overflow-y-auto text-xs"
                        style={{
                            background: p.well,
                            boxShadow: p.insetShadow,
                        }}
                    >
                        {messages.map((m) => (
                            <div
                                key={m.id}
                                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                            >
                                <div
                                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 whitespace-pre-wrap leading-relaxed ${
                                        m.role === 'user'
                                            ? 'bg-[#10B981]/15 border border-[#10B981]/35 text-[#ECFDF5]'
                                            : m.role === 'error'
                                            ? 'bg-[#7F1D1D]/25 border border-[#EF4444]/35 text-[#FCA5A5]'
                                            : p.bubble
                                    }`}
                                >
                                    {m.text}
                                </div>
                                <span className={`text-[9px] ${p.dim} mt-1 font-mono`}>{m.timestamp}</span>
                            </div>
                        ))}
                        {sending && (
                            <div className="flex items-start">
                                <div className={`rounded-2xl px-3.5 py-2 ${p.bubbleMuted} font-mono text-[11px]`}>
                                    Inspecting server diagnostics...
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Escalate bar */}
                    <div className={`px-4 py-2.5 border-t ${p.divider} flex items-center justify-between gap-2`}>
                        <span className={`text-[11px] ${p.muted}`}>Need human help?</span>
                        <Link
                            to="/support"
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[#e4e4e7] hover:text-white text-[11px] font-semibold transition-all"
                            style={{
                                background: isGta6 ? 'rgba(88, 101, 242, 0.22)' : 'rgba(255, 255, 255, 0.08)',
                                border: isGta6 ? '1px solid rgba(88, 101, 242, 0.42)' : '1px solid rgba(255, 255, 255, 0.14)',
                            }}
                        >
                            <span>Discord Support</span>
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                            </svg>
                        </Link>
                    </div>

                    {/* Input */}
                    <form onSubmit={sendMessage} className={`p-3 border-t ${p.divider} flex items-center gap-2`}>
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask Marionette about this server..."
                            maxLength={2000}
                            disabled={sending}
                            className={`flex-1 rounded-full px-3.5 py-2 text-xs text-[#f4f4f5] placeholder-[#71717a] outline-none border ${p.border} focus:border-[#10B981]/60`}
                            style={{
                                background: p.inputBg,
                                boxShadow: p.inputInset,
                            }}
                        />
                        <button
                            type="submit"
                            disabled={sending || !input.trim()}
                            className="px-4 py-2 rounded-full bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 text-[#05100c] font-semibold text-xs transition-all cursor-pointer shrink-0"
                        >
                            Send
                        </button>
                    </form>
                </div>
            )}

            {/* Floating Toggle Pill matching active theme */}
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full text-[#f4f4f5] hover:text-white text-[11px] sm:text-[12px] font-semibold tracking-tight transition-all cursor-pointer select-none backdrop-blur-md border ${p.border} hover:border-[#10B981]/50`}
                style={{
                    background: p.pillBg,
                    boxShadow: p.pillShadow,
                }}
                title="Ask Marionette AI"
            >
                <span className="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
                <span>Ask Marionette</span>
            </button>
        </div>
    );
};
