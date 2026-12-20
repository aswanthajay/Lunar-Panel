import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import http from '@/api/http';
import { ServerContext } from '@/state/server';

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
        <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end font-sans">
            {open && (
                <div className="mb-3 w-[340px] sm:w-[380px] max-w-[calc(100vw-2rem)] rounded-xl border border-[#262626] bg-[#070709]/95 backdrop-blur-xl shadow-2xl overflow-hidden flex flex-col">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 bg-[#0D0D10] border-b border-[#1F1F1F]">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                            <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">Marionette AI</div>
                                <div className="text-[10px] font-mono text-[#9CA3AF] truncate">
                                    Attached: {serverId}
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="text-[#9CA3AF] hover:text-white p-1 rounded hover:bg-[#1F1F1F] transition-colors cursor-pointer"
                            aria-label="Close Marionette chat"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    {/* Messages */}
                    <div
                        ref={scrollRef}
                        className="p-3.5 space-y-2.5 h-[300px] overflow-y-auto text-xs bg-[#050507]"
                    >
                        {messages.map((m) => (
                            <div
                                key={m.id}
                                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                            >
                                <div
                                    className={`max-w-[85%] rounded-lg px-3 py-2 whitespace-pre-wrap leading-relaxed ${
                                        m.role === 'user'
                                            ? 'bg-[#10B981]/15 border border-[#10B981]/30 text-[#ECFDF5]'
                                            : m.role === 'error'
                                            ? 'bg-[#7F1D1D]/25 border border-[#EF4444]/30 text-[#FCA5A5]'
                                            : 'bg-[#111115] border border-[#222228] text-[#E5E7EB]'
                                    }`}
                                >
                                    {m.text}
                                </div>
                                <span className="text-[9px] text-[#6B7280] mt-1 font-mono">{m.timestamp}</span>
                            </div>
                        ))}
                        {sending && (
                            <div className="flex items-start">
                                <div className="rounded-lg px-3 py-2 bg-[#111115] border border-[#222228] text-[#9CA3AF] font-mono text-[11px]">
                                    Inspecting server diagnostics...
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Escalate bar */}
                    <div className="px-3.5 py-2 bg-[#0A0A0D] border-t border-[#1A1A1F] flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#9CA3AF]">Need human or Discord help?</span>
                        <Link
                            to="/support"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#5865F2]/20 hover:bg-[#5865F2]/30 border border-[#5865F2]/40 text-[#C7D2FE] text-[10px] font-semibold transition-colors"
                        >
                            <span>Escalate to Discord Support</span>
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                            </svg>
                        </Link>
                    </div>

                    {/* Input */}
                    <form onSubmit={sendMessage} className="p-2.5 bg-[#0D0D10] border-t border-[#1F1F1F] flex items-center gap-2">
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask Marionette about this server..."
                            maxLength={2000}
                            disabled={sending}
                            className="flex-1 bg-[#050507] border border-[#262626] focus:border-[#10B981] rounded-lg px-3 py-2 text-xs text-white placeholder-[#6B7280] outline-none"
                        />
                        <button
                            type="submit"
                            disabled={sending || !input.trim()}
                            className="px-3 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 text-black font-semibold text-xs transition-colors cursor-pointer shrink-0"
                        >
                            Send
                        </button>
                    </form>
                </div>
            )}

            {/* Floating Toggle Bubble */}
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0D0D10] hover:bg-[#141418] border border-[#2A2A32] hover:border-[#10B981]/60 text-white text-xs font-semibold shadow-2xl transition-all cursor-pointer"
                title="Ask Marionette AI"
            >
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                <span>Ask Marionette</span>
            </button>
        </div>
    );
};
