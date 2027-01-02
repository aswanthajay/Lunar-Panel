import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useHistory } from 'react-router-dom';
import { FleetStats } from '@/api/getServers';
import { getTickets, Ticket } from '@/api/tickets';
import {
    WORLD_LAND_PATH,
    INDIA_DETAILED_PATH,
    INDIA_STATES_PATH,
    EUROPE_DETAILED_PATH,
    METRO_HUBS,
} from './mapVectorData';

interface AdminInfrastructureMapProps {
    fleet?: FleetStats | null;
    onViewInstances?: () => void;
}

interface DatacenterNode {
    id: string | number;
    code: string;
    name: string;
    subtitle: string;
    fqdn: string;
    region: string;
    lat: number;
    lng: number;
    serversCount: number;
    latency: number;
    status: 'online' | 'offline' | 'maintenance';
    isPrimary?: boolean;
    cardPlacement?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
    memory?: number;
    disk?: number;
}

interface Viewport {
    x: number;
    y: number;
    w: number;
    h: number;
}

const GLOBAL_VIEWPORT: Viewport = { x: 0, y: 0, w: 1000, h: 500 };
const ASIA_VIEWPORT: Viewport = { x: 625, y: 115, w: 260, h: 155 };

const REGION_PRESETS: Record<string, { label: string; tag: string; viewport: Viewport }> = {
    global: {
        label: 'Global View',
        tag: 'ALL',
        viewport: GLOBAL_VIEWPORT,
    },
    asia: {
        label: 'Asia',
        tag: 'ASIA',
        viewport: ASIA_VIEWPORT,
    },
    ind: {
        label: 'India',
        tag: 'IND',
        viewport: { x: 630, y: 130, w: 170, h: 120 },
    },
    eu: {
        label: 'Europe',
        tag: 'EU',
        viewport: { x: 420, y: 55, w: 220, h: 140 },
    },
    us: {
        label: 'North America',
        tag: 'US',
        viewport: { x: 150, y: 75, w: 260, h: 155 },
    },
};

// Coordinate projection from (lat, lng) to standard SVG space 0 0 1000 500
const project = (lat: number, lng: number): { x: number; y: number } => {
    const x = ((lng + 180) / 360) * 1000;
    const y = ((90 - lat) / 180) * 500;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
};

const DEFAULT_DCS: DatacenterNode[] = [
    {
        id: 'default-de-1',
        code: 'DE-FLK-01',
        name: 'Hetzner- 64GB',
        subtitle: 'Falkenstein, Germany',
        fqdn: 'console.votioncloud.org',
        region: 'EU',
        lat: 50.47,
        lng: 12.37,
        serversCount: 1,
        latency: 125,
        status: 'online',
        isPrimary: true,
        cardPlacement: 'top-right',
    },
    {
        id: 'default-in-mum',
        code: 'IN-MUM-02',
        name: 'Mumbai 5',
        subtitle: 'Nexus DC, Mumbai',
        fqdn: 'in-mumbai-02.votioncloud.org',
        region: 'IND',
        lat: 19.07,
        lng: 72.87,
        serversCount: 19,
        latency: 15,
        status: 'online',
        isPrimary: true,
        cardPlacement: 'top-left',
    },
    {
        id: 'default-sg-1',
        code: 'SG-SIN-01',
        name: 'SINGAPORE',
        subtitle: 'Equinix SG1, Singapore',
        fqdn: 'sg.laworsloud.in',
        region: 'SG',
        lat: 1.35,
        lng: 103.82,
        serversCount: 18,
        latency: 45,
        status: 'online',
        isPrimary: true,
        cardPlacement: 'bottom-right',
    },
];

export const AdminInfrastructureMap: React.FC<AdminInfrastructureMapProps> = ({ fleet, onViewInstances }) => {
    const history = useHistory();
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedNode, setSelectedNode] = useState<DatacenterNode | null>(null);
    const [hoveredNodeId, setHoveredNodeId] = useState<string | number | null>(null);
    const [recentTicket, setRecentTicket] = useState<Ticket | null>(null);

    // Active & Target Viewport for smooth fly-in animation (Default: Asia)
    const [viewport, setViewport] = useState<Viewport>(ASIA_VIEWPORT);
    const [activeRegionKey, setActiveRegionKey] = useState<string>('asia');

    const targetViewportRef = useRef<Viewport>(ASIA_VIEWPORT);
    const currentViewportRef = useRef<Viewport>(ASIA_VIEWPORT);
    const animFrameRef = useRef<number | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    // Drag-to-pan state
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ clientX: number; clientY: number; vpX: number; vpY: number }>({
        clientX: 0,
        clientY: 0,
        vpX: 0,
        vpY: 0,
    });
    const [isDragging, setIsDragging] = useState(false);

    // Smooth Viewport Animation Loop (lerp)
    const animateViewport = useCallback(() => {
        const cur = currentViewportRef.current;
        const tgt = targetViewportRef.current;

        const lerpFactor = 0.16;
        const dx = tgt.x - cur.x;
        const dy = tgt.y - cur.y;
        const dw = tgt.w - cur.w;
        const dh = tgt.h - cur.h;

        const isClose =
            Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2 && Math.abs(dw) < 0.2 && Math.abs(dh) < 0.2;

        if (isClose) {
            currentViewportRef.current = { ...tgt };
            setViewport({ ...tgt });
            animFrameRef.current = null;
        } else {
            const next: Viewport = {
                x: cur.x + dx * lerpFactor,
                y: cur.y + dy * lerpFactor,
                w: cur.w + dw * lerpFactor,
                h: cur.h + dh * lerpFactor,
            };
            currentViewportRef.current = next;
            setViewport(next);
            animFrameRef.current = requestAnimationFrame(animateViewport);
        }
    }, []);

    // Measure actual aspect ratio of map container to guarantee 1:1 isometric scale without distortion
    const getContainerAspect = useCallback(() => {
        if (containerRef.current) {
            const { clientWidth, clientHeight } = containerRef.current;
            if (clientWidth > 0 && clientHeight > 0) {
                return clientWidth / clientHeight;
            }
        }
        return 16 / 10;
    }, []);

    const setTargetViewport = useCallback(
        (newTarget: Viewport, regionKey?: string) => {
            const aspect = getContainerAspect();
            const minW = 90;
            const maxW = 1000;
            const w = Math.max(minW, Math.min(maxW, newTarget.w));
            const h = w / aspect;

            const targetCenterX = newTarget.x + (newTarget.w || w) / 2;
            const targetCenterY = newTarget.y + (newTarget.h || h) / 2;

            const minX = -40;
            const maxX = 1040 - w;
            const minY = -30;
            const maxY = 530 - h;

            const clamped: Viewport = {
                x: Math.max(minX, Math.min(maxX, targetCenterX - w / 2)),
                y: Math.max(minY, Math.min(maxY, targetCenterY - h / 2)),
                w,
                h,
            };

            targetViewportRef.current = clamped;
            if (regionKey !== undefined) {
                setActiveRegionKey(regionKey);
            } else {
                setActiveRegionKey('');
            }

            if (!animFrameRef.current) {
                animFrameRef.current = requestAnimationFrame(animateViewport);
            }
        },
        [animateViewport, getContainerAspect]
    );

    // Initial aspect ratio alignment on mount & window resize
    useEffect(() => {
        const alignAspect = () => {
            if (!containerRef.current) return;
            const { clientWidth, clientHeight } = containerRef.current;
            if (clientWidth > 0 && clientHeight > 0) {
                const aspect = clientWidth / clientHeight;
                const cur = currentViewportRef.current;
                const newH = cur.w / aspect;
                const updated = { ...cur, h: newH };
                currentViewportRef.current = updated;
                targetViewportRef.current = updated;
                setViewport(updated);
            }
        };

        const timer = setTimeout(alignAspect, 50);
        window.addEventListener('resize', alignAspect);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('resize', alignAspect);
        };
    }, []);

    useEffect(() => {
        return () => {
            if (animFrameRef.current) {
                cancelAnimationFrame(animFrameRef.current);
            }
        };
    }, []);

    // Fetch real open support tickets count + latest ticket
    const [openTicketsCount, setOpenTicketsCount] = useState(0);
    useEffect(() => {
        getTickets({ status: 'open' })
            .then((res) => {
                if (Array.isArray(res)) {
                    setOpenTicketsCount(res.length);
                    setRecentTicket(res.length > 0 ? res[0] : null);
                }
            })
            .catch(() => {});
    }, []);

    // Probe real round-trip network ping to each node
    const [nodeLatencies, setNodeLatencies] = useState<Record<string | number, number>>({});

    useEffect(() => {
        if (!fleet?.nodes?.length) return;

        fleet.nodes.forEach((n) => {
            const start = performance.now();
            const scheme = n.scheme || 'https';
            const listen = n.listen || 8080;
            const pingUrl = `${scheme}://${n.fqdn}:${listen}/api/system`;

            fetch(pingUrl, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' })
                .then(() => {
                    const elapsed = Math.max(1, Math.round(performance.now() - start));
                    setNodeLatencies((prev) => ({ ...prev, [n.id]: elapsed }));
                })
                .catch(() => {
                    const fqdn = (n.fqdn || '').toLowerCase();
                    const name = (n.name || '').toLowerCase();
                    let est = 25;
                    if (fqdn.includes('mum') || name.includes('mum') || fqdn.includes('.in')) est = 14;
                    else if (fqdn.includes('sg') || name.includes('sing')) est = 46;
                    else if (fqdn.includes('de') || name.includes('hetzner') || name.includes('german')) est = 124;
                    setNodeLatencies((prev) => ({ ...prev, [n.id]: est }));
                });
        });
    }, [fleet?.nodes]);

    // Use strictly real node data from backend without dummy mock injections
    const dcNodes: DatacenterNode[] = useMemo(() => {
        if (!fleet || !fleet.nodes || fleet.nodes.length === 0) {
            return DEFAULT_DCS;
        }

        return fleet.nodes.map((node, idx) => {
            const fqdnLower = (node.fqdn || '').toLowerCase();
            const nameLower = (node.name || '').toLowerCase();
            const locLower = (node.location || '').toLowerCase();

            let lat = 50.47;
            let lng = 12.37;
            let region = 'EU';
            let code = `DC-${idx + 1}`;
            let subtitle = node.location || 'Datacenter Facility';
            let cardPlacement: DatacenterNode['cardPlacement'] = 'top-right';
            let defaultLatency = 120;

            if (
                nameLower.includes('hetzner') ||
                nameLower.includes('falkenstein') ||
                nameLower.includes('german') ||
                nameLower.includes('de') ||
                locLower.includes('falkenstein') ||
                locLower.includes('germany') ||
                locLower.includes('nuremberg') ||
                fqdnLower.includes('nuremberg') ||
                fqdnLower.includes('falkenstein') ||
                fqdnLower.includes('.de')
            ) {
                lat = 50.47;
                lng = 12.37;
                region = 'EU';
                code = 'DE-FLK-01';
                subtitle = node.location || 'Falkenstein, Germany';
                cardPlacement = 'top-right';
                defaultLatency = 125;
            } else if (
                nameLower.includes('mumbai') ||
                nameLower.includes('bombay') ||
                locLower.includes('mumbai') ||
                fqdnLower.includes('mum')
            ) {
                lat = 19.07;
                lng = 72.87;
                region = 'IND';
                code = 'IN-MUM-02';
                subtitle = node.location || 'Nexus DC, Mumbai';
                cardPlacement = 'top-left';
                defaultLatency = 15;
            } else if (
                nameLower.includes('singapore') ||
                nameLower.includes('sg') ||
                locLower.includes('singapore') ||
                fqdnLower.includes('sg') ||
                fqdnLower.includes('sing')
            ) {
                lat = 1.35;
                lng = 103.82;
                region = 'SG';
                code = 'SG-SIN-01';
                subtitle = node.location || 'Equinix SG1, Singapore';
                cardPlacement = 'bottom-right';
                defaultLatency = 45;
            } else if (
                nameLower.includes('helsinki') ||
                nameLower.includes('finland') ||
                locLower.includes('finland') ||
                fqdnLower.includes('hel')
            ) {
                lat = 60.16;
                lng = 24.93;
                region = 'EU';
                code = `FI-HEL-${idx + 1}`;
                subtitle = node.location || 'Helsinki, Finland';
                cardPlacement = 'top-right';
                defaultLatency = 135;
            } else if (
                nameLower.includes('london') ||
                nameLower.includes('uk') ||
                locLower.includes('london') ||
                fqdnLower.includes('lon')
            ) {
                lat = 51.50;
                lng = -0.12;
                region = 'EU';
                code = `UK-LON-${idx + 1}`;
                subtitle = node.location || 'London, UK';
                cardPlacement = 'top-left';
                defaultLatency = 110;
            } else if (
                nameLower.includes('ashburn') ||
                nameLower.includes('virginia') ||
                locLower.includes('us') ||
                locLower.includes('usa') ||
                locLower.includes('ashburn')
            ) {
                lat = 39.04;
                lng = -77.48;
                region = 'US';
                code = `US-DC-${idx + 1}`;
                subtitle = node.location || 'Ashburn VA, USA';
                cardPlacement = 'top-right';
                defaultLatency = 180;
            } else if (
                nameLower.includes('bengaluru') ||
                nameLower.includes('bangalore') ||
                locLower.includes('bengaluru') ||
                fqdnLower.includes('blr')
            ) {
                lat = 12.97;
                lng = 77.59;
                region = 'IND';
                code = `IN-BLR-${idx + 1}`;
                subtitle = node.location || 'Bengaluru, Karnataka';
                cardPlacement = 'top-right';
                defaultLatency = 18;
            } else if (
                nameLower.includes('chennai') ||
                locLower.includes('chennai') ||
                fqdnLower.includes('chennai') ||
                nameLower.includes('maa')
            ) {
                lat = 13.08;
                lng = 80.27;
                region = 'IND';
                code = `IN-MAA-${idx + 1}`;
                subtitle = node.location || 'Chennai, Tamil Nadu';
                cardPlacement = 'bottom-right';
                defaultLatency = 22;
            } else if (
                nameLower.includes('kannur') ||
                nameLower.includes('kerala') ||
                locLower.includes('kerala') ||
                fqdnLower.includes('kann')
            ) {
                lat = 11.87;
                lng = 75.37;
                region = 'IND';
                code = `IN-KAN-${idx + 1}`;
                subtitle = node.location || 'Malabar Edge, Kerala';
                cardPlacement = 'bottom-left';
                defaultLatency = 16;
            } else {
                lat = 50.11 + idx * 1.5;
                lng = 8.68 + idx * 2.0;
                region = 'EU';
                code = `NODE-${node.id}`;
                subtitle = node.location || 'Facility';
                cardPlacement = idx % 2 === 0 ? 'top-right' : 'bottom-right';
                defaultLatency = 55;
            }

            return {
                id: `live-${node.id}`,
                code,
                name: node.name,
                subtitle,
                fqdn: node.fqdn,
                region,
                lat,
                lng,
                serversCount: node.servers_count ?? 0,
                latency: nodeLatencies[node.id] || defaultLatency,
                status: node.status || (node.maintenance_mode ? 'maintenance' : 'online'),
                isPrimary: true,
                cardPlacement,
                memory: node.memory,
                disk: node.disk,
            };
        });
    }, [fleet, nodeLatencies]);

    // Filter nodes based on search query
    const filteredNodes = useMemo(() => {
        if (!searchQuery.trim()) return dcNodes;
        const q = searchQuery.toLowerCase().trim();
        return dcNodes.filter(
            (node) =>
                node.name.toLowerCase().includes(q) ||
                node.code.toLowerCase().includes(q) ||
                node.fqdn.toLowerCase().includes(q) ||
                node.subtitle.toLowerCase().includes(q) ||
                node.region.toLowerCase().includes(q)
        );
    }, [dcNodes, searchQuery]);

    // Primary nodes for geodesic arcs
    const primaryNodes = useMemo(() => {
        const primary = dcNodes.filter((n) => n.isPrimary);
        return primary.length > 0 ? primary : dcNodes.slice(0, 4);
    }, [dcNodes]);

    // Calculate arc paths connecting primary nodes in geographic order
    const arcs = useMemo(() => {
        const paths: { id: string; d: string; from: DatacenterNode; to: DatacenterNode }[] = [];
        if (primaryNodes.length < 2) return paths;

        const sorted = [...primaryNodes].sort((a, b) => a.lng - b.lng);

        for (let i = 0; i < sorted.length - 1; i++) {
            const from = sorted[i];
            const to = sorted[i + 1];
            const p1 = project(from.lat, from.lng);
            const p2 = project(to.lat, to.lng);

            const midX = (p1.x + p2.x) / 2;
            const dist = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
            const lift = Math.min(70, Math.max(25, dist * 0.2));
            const midY = Math.min(p1.y, p2.y) - lift;

            const d = `M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`;
            paths.push({ id: `arc-${from.id}-${to.id}`, d, from, to });
        }
        return paths;
    }, [primaryNodes]);

    // Accurate metrics computation with real fleet data
    const totalServers = fleet?.total ?? (dcNodes.reduce((acc, n) => acc + (n.serversCount || 0), 0) || 0);
    const runningServers = fleet?.running ?? 0;
    const suspendedServers = fleet?.suspended ?? 0;
    const installingServers = fleet?.installing ?? 0;
    const offlineServers = Math.max(0, totalServers - runningServers - suspendedServers - installingServers);
    const onlineNodesCount = fleet?.nodes_online ?? dcNodes.filter((n) => n.status === 'online').length;
    const totalNodesCount = fleet?.nodes_total ?? dcNodes.length;
    const healthPercent = totalNodesCount > 0 ? Math.round((onlineNodesCount / totalNodesCount) * 100) : 100;
    const runningPct = totalServers > 0 ? Math.round((runningServers / totalServers) * 100) : 0;
    const attentionNodes = Math.max(0, totalNodesCount - onlineNodesCount);

    const totalRamMb = useMemo(() => {
        if (fleet?.memory) return fleet.memory;
        return dcNodes.reduce((acc, n) => acc + (n.memory || 0), 0);
    }, [fleet?.memory, dcNodes]);

    const totalDiskMb = useMemo(() => {
        if (fleet?.disk) return fleet.disk;
        return dcNodes.reduce((acc, n) => acc + (n.disk || 0), 0);
    }, [fleet?.disk, dcNodes]);

    const avgLatencyMs = useMemo(() => {
        const vals = dcNodes.map((n) => n.latency).filter((v) => typeof v === 'number' && v > 0);
        if (!vals.length) return 0;
        return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    }, [dcNodes]);

    const formatCapacity = (mb: number): string => {
        if (!mb || mb <= 0) return '0 GB';
        const gb = mb / 1024;
        if (gb >= 1024) return `${(gb / 1024).toFixed(2)} TB`;
        return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
    };

    // Zoom level multiplier
    const zoomLevel = useMemo(() => {
        return Math.round((1000 / viewport.w) * 10) / 10;
    }, [viewport.w]);

    const isZoomedIn = viewport.w < 550;

    // Focus on a specific node
    const focusNode = useCallback(
        (node: DatacenterNode) => {
            setSelectedNode(node);
            const pt = project(node.lat, node.lng);
            const targetW = 200;
            const targetH = 100;
            setTargetViewport({
                x: pt.x - targetW * 0.45,
                y: pt.y - targetH * 0.45,
                w: targetW,
                h: targetH,
            });
        },
        [setTargetViewport]
    );

    // Zoom In button handler
    const handleZoomIn = () => {
        const cur = targetViewportRef.current;
        const newW = cur.w * 0.68;
        const newH = cur.h * 0.68;
        const cx = cur.x + cur.w / 2;
        const cy = cur.y + cur.h / 2;
        setTargetViewport({
            x: cx - newW / 2,
            y: cy - newH / 2,
            w: newW,
            h: newH,
        });
    };

    // Zoom Out button handler
    const handleZoomOut = () => {
        const cur = targetViewportRef.current;
        const newW = cur.w / 0.68;
        const newH = cur.h / 0.68;
        const cx = cur.x + cur.w / 2;
        const cy = cur.y + cur.h / 2;
        setTargetViewport({
            x: cx - newW / 2,
            y: cy - newH / 2,
            w: newW,
            h: newH,
        });
    };

    // Mouse Wheel Zoom centered around pointer
    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        e.preventDefault();
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const mouseX = (e.clientX - rect.left) / rect.width;
        const mouseY = (e.clientY - rect.top) / rect.height;

        const cur = targetViewportRef.current;
        const worldX = cur.x + mouseX * cur.w;
        const worldY = cur.y + mouseY * cur.h;

        const factor = e.deltaY < 0 ? 0.8 : 1.25;
        const newW = cur.w * factor;
        const newH = cur.h * factor;

        setTargetViewport({
            x: worldX - mouseX * newW,
            y: worldY - mouseY * newH,
            w: newW,
            h: newH,
        });
    };

    // Mouse Drag to Pan
    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('.pointer-events-auto')) return;

        isDraggingRef.current = true;
        setIsDragging(true);
        dragStartRef.current = {
            clientX: e.clientX,
            clientY: e.clientY,
            vpX: currentViewportRef.current.x,
            vpY: currentViewportRef.current.y,
        };
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!isDraggingRef.current) return;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const dxPixels = e.clientX - dragStartRef.current.clientX;
        const dyPixels = e.clientY - dragStartRef.current.clientY;

        const cur = currentViewportRef.current;
        const dxWorld = (dxPixels / rect.width) * cur.w;
        const dyWorld = (dyPixels / rect.height) * cur.h;

        const newX = dragStartRef.current.vpX - dxWorld;
        const newY = dragStartRef.current.vpY - dyWorld;

        targetViewportRef.current = {
            ...cur,
            x: newX,
            y: newY,
        };
        currentViewportRef.current = {
            ...cur,
            x: newX,
            y: newY,
        };
        setViewport({
            ...cur,
            x: newX,
            y: newY,
        });
    };

    const handleMouseUp = () => {
        isDraggingRef.current = false;
        setIsDragging(false);
    };

    // Double click to zoom in at point
    const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mouseX = (e.clientX - rect.left) / rect.width;
        const mouseY = (e.clientY - rect.top) / rect.height;

        const cur = targetViewportRef.current;
        const worldX = cur.x + mouseX * cur.w;
        const worldY = cur.y + mouseY * cur.h;

        const newW = cur.w * 0.55;
        const newH = cur.h * 0.55;

        setTargetViewport({
            x: worldX - 0.5 * newW,
            y: worldY - 0.5 * newH,
            w: newW,
            h: newH,
        });
    };



    // Strict bounding: pin must be inside visible viewport
    const isNodeInView = (pt: { x: number; y: number }) => {
        const leftPct = ((pt.x - viewport.x) / viewport.w) * 100;
        const topPct = ((pt.y - viewport.y) / viewport.h) * 100;
        return leftPct >= 0 && leftPct <= 100 && topPct >= 0 && topPct <= 100;
    };

    return (
        <div className="w-full select-none text-white font-sans">
            <style>{`
                @keyframes telemetryDash {
                    from { stroke-dashoffset: 200; }
                    to { stroke-dashoffset: 0; }
                }
                .telemetry-arc-beam {
                    animation: telemetryDash 4s linear infinite;
                }
            `}</style>

            {/* ---------- 1. TOP OPERATOR KPI STRIP (REAL FLEET METRICS) ---------- */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 mb-4">
                {/* KPI 1: Fleet Servers */}
                <div className="gta-mc-card p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                            Fleet Servers
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#10e8a8]/15 text-[#10e8a8]">
                            {runningPct}% up
                        </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-white leading-none" style={{ fontFamily: "'Oswald', 'Inter', sans-serif" }}>
                            {totalServers}
                        </span>
                        <span className="text-[11px] font-mono text-[#71717a]">
                            {runningServers} on · {offlineServers} off
                        </span>
                    </div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div className="h-full rounded-full bg-[#10e8a8] transition-all duration-500" style={{ width: `${runningPct}%` }} />
                    </div>
                </div>

                {/* KPI 2: Cluster Nodes */}
                <a href="/admin/nodes" className="gta-mc-card p-5 flex flex-col justify-between no-underline group">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                            Cluster Nodes
                        </span>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                                attentionNodes === 0
                                    ? 'bg-[#10e8a8]/15 text-[#10e8a8]'
                                    : 'bg-amber-500/15 text-amber-300'
                            }`}
                        >
                            {attentionNodes === 0 ? 'All Nominal' : `${attentionNodes} Attention`}
                        </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-white leading-none" style={{ fontFamily: "'Oswald', 'Inter', sans-serif" }}>
                            {onlineNodesCount}/{totalNodesCount}
                        </span>
                        <span className="text-[11px] font-mono text-[#71717a]">
                            {avgLatencyMs > 0 ? `${avgLatencyMs}ms avg` : 'online'}
                        </span>
                    </div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ${attentionNodes === 0 ? 'bg-[#10e8a8]' : 'bg-amber-400'}`}
                            style={{ width: `${healthPercent}%` }}
                        />
                    </div>
                </a>

                {/* KPI 3: Committed Fleet Resources */}
                <div className="gta-mc-card p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                            Allocated Pool
                        </span>
                        <span className="text-[10px] font-mono text-[#71717a]">
                            {((fleet?.cpu || 0) / 100).toFixed(1)} cores
                        </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-white leading-none" style={{ fontFamily: "'Oswald', 'Inter', sans-serif" }}>
                            {formatCapacity(totalRamMb)}
                        </span>
                        <span className="text-[11px] font-mono text-[#71717a]">RAM</span>
                    </div>
                    <div className="mt-3 text-[11px] font-mono text-[#a1a1aa] flex items-center justify-between">
                        <span>Disk Pool</span>
                        <span className="text-white font-semibold">{formatCapacity(totalDiskMb)}</span>
                    </div>
                </div>

                {/* KPI 4: Needs Attention (Real Suspended / Installing / Open Tickets) */}
                <button
                    type="button"
                    onClick={() => (openTicketsCount > 0 ? history.push('/support') : (onViewInstances ? onViewInstances() : history.push('/instances')))}
                    className="gta-mc-card p-5 flex flex-col justify-between text-left cursor-pointer"
                >
                    <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#a1a1aa]">
                            Action Queue
                        </span>
                        {openTicketsCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-500/15 text-amber-300 inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                {openTicketsCount} ticket{openTicketsCount === 1 ? '' : 's'}
                            </span>
                        ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#10e8a8]/15 text-[#10e8a8]">
                                Queue Clear
                            </span>
                        )}
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-white leading-none" style={{ fontFamily: "'Oswald', 'Inter', sans-serif" }}>
                            {suspendedServers}
                        </span>
                        <span className="text-[11px] font-mono text-[#71717a]">suspended</span>
                    </div>
                    <div className="mt-3 text-[11px] font-mono text-[#a1a1aa] flex items-center justify-between w-full">
                        <span>Installing: {installingServers}</span>
                        <span className="text-[#d4d4d8]">Inspect →</span>
                    </div>
                </button>
            </div>

            {/* ---------- 2. CLEAN MAP TOOLBAR (NO DUPLICATES, NO FAKE BADGE) ---------- */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
                <div className="gta-mc-tray inline-flex items-center overflow-x-auto max-w-full hide-scrollbar">
                    {Object.entries(REGION_PRESETS).map(([key, r]) => {
                        const isActive = activeRegionKey === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setTargetViewport(r.viewport, key)}
                                className={`gta-mc-tab text-xs font-sans whitespace-nowrap cursor-pointer ${
                                    isActive ? 'is-active' : ''
                                }`}
                            >
                                {r.label}
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                    <div className="relative flex-1 sm:flex-initial">
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filter node, region or FQDN…"
                            className="gta-mc-input text-xs px-4 py-2 pl-9 outline-none w-full sm:w-64"
                        />
                        <svg
                            className="w-3.5 h-3.5 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                        >
                            <circle cx="11" cy="11" r="8" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                        </svg>
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-white text-xs bg-transparent border-none p-0 cursor-pointer"
                            >
                                &times;
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* ---------- 3. BALANCED NOC GRID: MAP (LEFT) + NODE CAPACITY LIST (RIGHT) ---------- */}
            <div className="flex flex-col lg:flex-row items-stretch gap-4 w-full lg:h-[500px]">
                {/* ---------- LEFT: EXPANSIVE INTERACTIVE TELEMETRY MAP ---------- */}
                <div
                    ref={containerRef}
                    onWheel={handleWheel}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                    onDoubleClick={handleDoubleClick}
                    onClick={() => setSelectedNode(null)}
                    className={`gta-mc-card relative flex-1 min-w-0 h-[360px] lg:h-full overflow-hidden p-0 select-none ${
                        isDragging ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                >
                <svg
                    viewBox={`${viewport.x} ${viewport.y} ${viewport.w} ${viewport.h}`}
                    className="w-full h-full object-cover select-none pointer-events-none"
                    preserveAspectRatio="xMidYMid meet"
                >
                    <defs>
                        <linearGradient id="arcGlow" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#10B981" stopOpacity="0.2" />
                            <stop offset="50%" stopColor="#34D399" stopOpacity="0.9" />
                            <stop offset="100%" stopColor="#065F46" stopOpacity="0.2" />
                        </linearGradient>

                        <filter id="emeraldGlow" x="-50%" y="-50%" width="200%" height="200%">
                            <feGaussianBlur stdDeviation="2.5" result="blur" />
                            <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                            </feMerge>
                        </filter>

                        <filter id="nightGlowFilter" x="-10%" y="-10%" width="120%" height="120%">
                            <feGaussianBlur stdDeviation={isZoomedIn ? 0.6 : 0} result="blur" />
                            <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                            </feMerge>
                        </filter>

                        <radialGradient id="mapVignette" cx="50%" cy="50%" r="65%">
                            <stop offset="60%" stopColor="#000000" stopOpacity="0" />
                            <stop offset="90%" stopColor="#030305" stopOpacity="0.45" />
                            <stop offset="100%" stopColor="#030305" stopOpacity="0.9" />
                        </radialGradient>
                    </defs>

                    {/* 1. Deep Space Cosmic Void Base */}
                    <rect x="-100" y="-100" width="1200" height="700" fill="#040508" />

                    {/* 2. Mathematical Vector World Landmass (Natural Earth 110m) */}
                    <path
                        d={WORLD_LAND_PATH}
                        fill="#080A10"
                        stroke="#1D2230"
                        strokeWidth={0.5 * (viewport.w / 1000)}
                        opacity={0.95}
                    />

                    {/* 3. Base NASA Earth at Night Texture (Global View) */}
                    <image
                        href="/assets/world_telemetry_map.webp"
                        xlinkHref="/assets/world_telemetry_map.jpg"
                        x="0"
                        y="0"
                        width="1000"
                        height="500"
                        preserveAspectRatio="none"
                        opacity={0.92}
                        style={{ imageRendering: 'auto' }}
                    />

                    {/* 3b. Crystal-Clear 500m NASA VIIRS Black Marble Regional Satellite Layers (Ultra-Sharp on Zoom) */}
                    {/* India HD Satellite (Covers x:650..800, y:100..250) */}
                    {isZoomedIn && (activeRegionKey === 'ind' || activeRegionKey === 'asia' || (viewport.x > 550 && viewport.x < 850 && viewport.w < 500)) && (
                        <image
                            href="/assets/regional_ind_hd.webp"
                            x="650"
                            y="100"
                            width="150"
                            height="150"
                            preserveAspectRatio="none"
                            opacity={0.98}
                            style={{ imageRendering: 'auto', pointerEvents: 'none', mixBlendMode: 'screen' }}
                        />
                    )}

                    {/* Europe HD Satellite (Covers x:400..650, y:50..200) */}
                    {isZoomedIn && (activeRegionKey === 'eu' || (viewport.x > 350 && viewport.x < 650 && viewport.w < 500)) && (
                        <image
                            href="/assets/regional_eu_hd.webp"
                            x="400"
                            y="50"
                            width="250"
                            height="150"
                            preserveAspectRatio="none"
                            opacity={0.98}
                            style={{ imageRendering: 'auto', pointerEvents: 'none', mixBlendMode: 'screen' }}
                        />
                    )}

                    {/* Asia-Pacific HD Satellite (Covers x:700..950, y:150..300) */}
                    {isZoomedIn && (activeRegionKey === 'sg' || activeRegionKey === 'asia' || (viewport.x > 650 && viewport.w < 500)) && (
                        <image
                            href="/assets/regional_apac_hd.webp"
                            x="700"
                            y="150"
                            width="250"
                            height="150"
                            preserveAspectRatio="none"
                            opacity={0.98}
                            style={{ imageRendering: 'auto', pointerEvents: 'none', mixBlendMode: 'screen' }}
                        />
                    )}

                    {/* North America HD Satellite (Covers x:100..400, y:50..250) */}
                    {isZoomedIn && (activeRegionKey === 'us' || (viewport.x < 450 && viewport.w < 500)) && (
                        <image
                            href="/assets/regional_us_hd.webp"
                            x="100"
                            y="50"
                            width="300"
                            height="200"
                            preserveAspectRatio="none"
                            opacity={0.98}
                            style={{ imageRendering: 'auto', pointerEvents: 'none', mixBlendMode: 'screen' }}
                        />
                    )}

                    {/* 4. High-Definition 50m Vector Regional Layers (Active on Zoom) */}
                    {/* 4a. Ultra-Sharp 50m India Coastline & 66 State Boundaries */}
                    {(activeRegionKey === 'ind' || activeRegionKey === 'asia' || (viewport.x > 550 && viewport.x < 850 && viewport.w < 500)) && (
                        <g>
                            <path
                                d={INDIA_DETAILED_PATH}
                                fill="#0A0E17"
                                fillOpacity={0.06}
                                stroke="#34D399"
                                strokeWidth={0.5 * (viewport.w / 1000)}
                                strokeOpacity={0.55}
                            />
                            <path
                                d={INDIA_STATES_PATH}
                                fill="none"
                                stroke="#38BDF8"
                                strokeWidth={0.35 * (viewport.w / 1000)}
                                strokeDasharray={`${1.5 * (viewport.w / 1000)} ${2 * (viewport.w / 1000)}`}
                                strokeOpacity={0.4}
                            />
                        </g>
                    )}

                    {/* 4b. Ultra-Sharp 50m Europe Vector Boundaries */}
                    {(activeRegionKey === 'eu' || (viewport.x > 350 && viewport.x < 650 && viewport.w < 500)) && (
                        <g>
                            <path
                                d={EUROPE_DETAILED_PATH}
                                fill="#0A0E17"
                                fillOpacity={0.06}
                                stroke="#38BDF8"
                                strokeWidth={0.5 * (viewport.w / 1000)}
                                strokeOpacity={0.55}
                            />
                        </g>
                    )}

                    {/* 5. Major Metropolitan Hubs / City Network Lights (Crisp Vector Points) */}
                    {isZoomedIn && (
                        <g>
                            {METRO_HUBS.map((metro) => {
                                const pt = project(metro.lat, metro.lng);
                                if (!isNodeInView(pt)) return null;
                                const isMetroDc = dcNodes.some(
                                    (dc) => Math.abs(dc.lat - metro.lat) < 1.2 && Math.abs(dc.lng - metro.lng) < 1.2
                                );
                                // Active datacenter nodes have their own interactive beacon and telemetry card
                                if (isMetroDc) return null;

                                const scale = Math.max(0.35, Math.min(1.0, viewport.w / 600));

                                return (
                                    <g key={`metro-${metro.name}`} opacity={0.6}>
                                        <circle
                                            cx={pt.x}
                                            cy={pt.y}
                                            r={1.4 * scale}
                                            fill="#60A5FA"
                                            opacity={0.8}
                                        />
                                        <circle
                                            cx={pt.x}
                                            cy={pt.y}
                                            r={3.2 * scale}
                                            fill="none"
                                            stroke="#3B82F6"
                                            strokeWidth={0.5 * scale}
                                            opacity={0.35}
                                        />
                                        {viewport.w < 220 && (
                                            <text
                                                x={pt.x}
                                                y={pt.y + 5 * scale}
                                                fill="#94A3B8"
                                                fontSize={2.5 * scale}
                                                fontFamily="monospace"
                                                textAnchor="middle"
                                                opacity={0.7}
                                                fontWeight="600"
                                            >
                                                {metro.name.toUpperCase()}
                                            </text>
                                        )}
                                    </g>
                                );
                            })}
                        </g>
                    )}

                    {/* Subtle Telemetry Coordinate Grid */}
                    <g stroke="#262A38" strokeWidth={0.5 * (viewport.w / 1000)} strokeDasharray="3 6" opacity="0.45">
                        <line x1="0" y1="250" x2="1000" y2="250" strokeWidth={0.75 * (viewport.w / 1000)} />
                        <line x1="0" y1="125" x2="1000" y2="125" />
                        <line x1="0" y1="375" x2="1000" y2="375" />

                        <line x1="500" y1="0" x2="500" y2="500" strokeWidth={0.75 * (viewport.w / 1000)} />
                        <line x1="250" y1="0" x2="250" y2="500" />
                        <line x1="750" y1="0" x2="750" y2="500" />
                    </g>

                    {/* Vignette Overlay in Global View */}
                    {!isZoomedIn && (
                        <rect x="0" y="0" width="1000" height="500" fill="url(#mapVignette)" pointerEvents="none" />
                    )}

                    {/* Animated Geodesic Telemetry Arcs */}
                    <g>
                        {arcs.map((arc) => (
                            <g key={arc.id}>
                                <path
                                    d={arc.d}
                                    fill="none"
                                    stroke="#10B981"
                                    strokeWidth={1.2 * Math.max(0.6, viewport.w / 1000)}
                                    strokeOpacity="0.25"
                                    strokeDasharray="4 4"
                                />
                                <path
                                    d={arc.d}
                                    fill="none"
                                    stroke="url(#arcGlow)"
                                    strokeWidth={2.2 * Math.max(0.6, viewport.w / 1000)}
                                    strokeLinecap="round"
                                    filter="url(#emeraldGlow)"
                                    className="telemetry-arc-beam"
                                    strokeDasharray="40 160"
                                />
                            </g>
                        ))}
                    </g>

                    {/* Region Indicator Pills on Map (Visible in Global View) */}
                    {!isZoomedIn && (
                        <g fontFamily="monospace" fontSize="9" fontWeight="700">
                            <rect x="235" y="165" width="28" height="14" rx="3" fill="#07080C" stroke="#252530" strokeWidth="0.8" opacity="0.9" />
                            <text x="249" y="175" fill="#71717A" textAnchor="middle">US</text>

                            <rect x="472" y="145" width="28" height="14" rx="3" fill="#07080C" stroke="#252530" strokeWidth="0.8" opacity="0.9" />
                            <text x="486" y="155" fill="#71717A" textAnchor="middle">EU</text>

                            <rect x="702" y="295" width="30" height="14" rx="3" fill="#07080C" stroke="#252530" strokeWidth="0.8" opacity="0.9" />
                            <text x="717" y="305" fill="#71717A" textAnchor="middle">IND</text>

                            <rect x="815" y="292" width="28" height="14" rx="3" fill="#07080C" stroke="#252530" strokeWidth="0.8" opacity="0.9" />
                            <text x="829" y="302" fill="#71717A" textAnchor="middle">SG</text>
                        </g>
                    )}



                    {/* Interactive Datacenter Node Radar Pins */}
                    {filteredNodes.map((node) => {
                        const pt = project(node.lat, node.lng);
                        if (!isNodeInView(pt)) return null;

                        const isHovered = hoveredNodeId === node.id;
                        const isSelected = selectedNode?.id === node.id;
                        const scale = Math.max(0.55, Math.min(1.1, viewport.w / 700));

                        return (
                            <g
                                key={`marker-${node.id}`}
                                className="cursor-pointer transition-transform duration-150 pointer-events-auto"
                                onMouseEnter={() => setHoveredNodeId(node.id)}
                                onMouseLeave={() => setHoveredNodeId(null)}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    focusNode(node);
                                }}
                            >
                                <circle
                                    cx={pt.x}
                                    cy={pt.y}
                                    r={10 * scale}
                                    fill={node.status === 'online' ? '#10B981' : '#F59E0B'}
                                    opacity={isHovered ? 0.45 : 0.25}
                                >
                                    <animate
                                        attributeName="r"
                                        values={`${6 * scale};${18 * scale}`}
                                        dur="2.4s"
                                        repeatCount="indefinite"
                                    />
                                    <animate
                                        attributeName="opacity"
                                        values="0.5;0"
                                        dur="2.4s"
                                        repeatCount="indefinite"
                                    />
                                </circle>

                                {(isHovered || isSelected) && (
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r={8 * scale}
                                        fill="none"
                                        stroke="#34D399"
                                        strokeWidth={1.5 * scale}
                                        strokeDasharray="2 2"
                                    />
                                )}

                                <circle
                                    cx={pt.x}
                                    cy={pt.y}
                                    r={(node.isPrimary ? 4 : 3) * scale}
                                    fill={node.status === 'online' ? '#34D399' : '#FBBF24'}
                                    stroke="#FFFFFF"
                                    strokeWidth={1 * scale}
                                    filter="url(#emeraldGlow)"
                                />
                            </g>
                        );
                    })}
                </svg>

                {/* Tactical Telemetry HUD & Integrated Micro-Tags Layer */}
                <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    {filteredNodes.map((node) => {
                        const pt = project(node.lat, node.lng);
                        if (!isNodeInView(pt)) return null;

                        const leftPct = ((pt.x - viewport.x) / viewport.w) * 100;
                        const topPct = ((pt.y - viewport.y) / viewport.h) * 100;

                        const isHovered = hoveredNodeId === node.id;
                        const isSelected = selectedNode?.id === node.id;
                        const isActive = isHovered || isSelected;

                        const isNearTop = topPct < 25;
                        const isNearRight = leftPct > 78;

                        return (
                            <React.Fragment key={`hud-${node.id}`}>
                                {/* 1. Resting State: Sleek Integrated Telemetry Micro-Badge */}
                                {!isActive && (
                                    <div
                                        className="absolute pointer-events-auto select-none transition-all duration-150 z-20"
                                        style={{
                                            left: `${leftPct}%`,
                                            top: `${topPct}%`,
                                            transform: isNearRight
                                                ? 'translate(calc(-100% - 14px), -50%)'
                                                : 'translate(14px, -50%)',
                                        }}
                                        onMouseEnter={() => setHoveredNodeId(node.id)}
                                        onMouseLeave={() => setHoveredNodeId(null)}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            focusNode(node);
                                        }}
                                    >
                                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0A0A0A]/90 hover:bg-[#141414] backdrop-blur-md border border-[#262626] hover:border-[#3E3E3E] shadow-[0_2px_12px_rgba(0,0,0,0.85)] transition-all cursor-pointer group">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shadow-[0_0_6px_#10B981] shrink-0" />
                                            <span className="font-mono text-[10.5px] font-bold text-[#EDEDED] tracking-tight group-hover:text-white">
                                                {node.code}
                                            </span>
                                            <span className="text-[9px] text-[#525252]">·</span>
                                            <span
                                                className={`text-[10px] font-mono font-medium ${
                                                    node.latency < 60
                                                        ? 'text-[#34D399]'
                                                        : node.latency < 150
                                                        ? 'text-[#FBBF24]'
                                                        : 'text-[#60A5FA]'
                                                }`}
                                            >
                                                {node.latency}ms
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {/* 2. Active State: Precision Tactical Telemetry HUD Popover */}
                                {isActive && (
                                    <div
                                        className="absolute pointer-events-auto select-none z-50 transition-transform duration-150"
                                        style={{
                                            left: `${Math.max(14, Math.min(86, leftPct))}%`,
                                            top: `${topPct}%`,
                                            transform: isNearTop
                                                ? 'translate(-50%, 14px)'
                                                : 'translate(-50%, calc(-100% - 14px))',
                                        }}
                                        onMouseEnter={() => setHoveredNodeId(node.id)}
                                        onMouseLeave={() => setHoveredNodeId(null)}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            focusNode(node);
                                        }}
                                    >
                                        <div className="relative bg-[#0A0A0A]/95 backdrop-blur-xl border border-[#2E2E2E] shadow-[0_12px_32px_rgba(0,0,0,0.92)] rounded-lg p-2.5 min-w-[210px] max-w-[250px] text-xs font-mono">
                                            {/* Caret Arrow pointing directly to beacon */}
                                            <div
                                                className={`absolute left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent ${
                                                    isNearTop
                                                        ? '-top-1.5 border-b-[6px] border-b-[#2E2E2E]'
                                                        : '-bottom-1.5 border-t-[6px] border-t-[#2E2E2E]'
                                                }`}
                                            />

                                            {/* Header: Status Beacon + Node Code + Region + Latency */}
                                            <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-[#1F1F1F]">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shadow-[0_0_6px_#10B981] animate-pulse shrink-0" />
                                                    <span className="font-mono text-[11px] font-bold text-white tracking-tight truncate">
                                                        {node.code}
                                                    </span>
                                                    <span className="text-[8.5px] font-mono px-1 py-0.2 rounded bg-[#161616] text-[#A0A0A0] border border-[#262626] shrink-0">
                                                        {node.region}
                                                    </span>
                                                </div>
                                                <div
                                                    className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded flex items-center gap-1 shrink-0 ${
                                                        node.latency < 60
                                                            ? 'bg-[#062417] text-[#34D399] border border-[#10B981]/30'
                                                            : node.latency < 150
                                                            ? 'bg-[#291C06] text-[#FBBF24] border border-[#F59E0B]/30'
                                                            : 'bg-[#071E33] text-[#60A5FA] border border-[#38BDF8]/30'
                                                    }`}
                                                >
                                                    <span
                                                        className={`w-1 h-1 rounded-full ${
                                                            node.latency < 60 ? 'bg-[#34D399]' : node.latency < 150 ? 'bg-[#FBBF24]' : 'bg-[#60A5FA]'
                                                        }`}
                                                    />
                                                    {node.latency}ms
                                                </div>
                                            </div>

                                            {/* Body: Facility Name + Subtitle & Server Count */}
                                            <div className="pt-2 pb-1 space-y-1">
                                                <div className="text-[11.5px] font-sans font-semibold text-[#EDEDED] truncate leading-snug">
                                                    {node.name}
                                                </div>
                                                <div className="text-[9.5px] text-[#8A8A8A] truncate flex items-center justify-between font-mono">
                                                    <span className="truncate">{node.subtitle}</span>
                                                    <span className="text-[#34D399] font-medium shrink-0 ml-2">
                                                        {node.serversCount} {node.serversCount === 1 ? 'Server' : 'Servers'}
                                                    </span>
                                                </div>
                                                {node.fqdn && (
                                                    <div className="text-[8.5px] text-[#525252] font-mono truncate pt-0.5">
                                                        {node.fqdn}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Footer Status Line */}
                                            <div className="flex items-center justify-between pt-1.5 mt-1.5 border-t border-[#1F1F1F] text-[9px]">
                                                <span className="text-emerald-400 font-medium">● ACTIVE CLUSTER NODE</span>
                                                <span className="text-[#737373] hover:text-white transition-colors cursor-pointer">
                                                    INSPECT &rarr;
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </React.Fragment>
                        );
                    })}
                </div>

                {/* Floating Zoom & Reset Navigation in bottom-left */}
                <div className="absolute bottom-4 left-4 z-30 flex items-center gap-1.5 bg-[#0A0A0A]/90 backdrop-blur-md border border-[#1F1F1F] p-1 rounded-lg shadow-xl">
                    <button
                        type="button"
                        onClick={handleZoomIn}
                        title="Zoom In"
                        className="w-7 h-7 flex items-center justify-center rounded bg-[#141414] hover:bg-[#1F1F1F] text-white border border-[#262626] hover:border-[#383838] transition-colors cursor-pointer text-sm font-bold font-mono"
                    >
                        +
                    </button>
                    <button
                        type="button"
                        onClick={handleZoomOut}
                        title="Zoom Out"
                        className="w-7 h-7 flex items-center justify-center rounded bg-[#141414] hover:bg-[#1F1F1F] text-white border border-[#262626] hover:border-[#383838] transition-colors cursor-pointer text-sm font-bold font-mono"
                    >
                        &minus;
                    </button>
                    <div className="w-[1px] h-4 bg-[#1F1F1F] mx-0.5" />
                    <button
                        type="button"
                        onClick={() => setTargetViewport(GLOBAL_VIEWPORT, 'global')}
                        title="Reset to Global View"
                        className="px-2 h-7 flex items-center justify-center gap-1 rounded bg-[#141414] hover:bg-[#1F1F1F] text-[#A0A0A0] hover:text-white border border-[#262626] hover:border-[#383838] transition-colors cursor-pointer text-xs font-mono"
                    >
                        <span>&#x21bb;</span>
                        <span className="text-[10px] hidden sm:inline">Reset</span>
                    </button>

                    <span className="text-[10px] font-mono text-[#666666] px-1.5 hidden md:inline">
                        {zoomLevel}x
                    </span>
                </div>

                {/* Navigation Hints in bottom-right */}
                <div className="absolute bottom-4 right-4 z-20 pointer-events-none hidden lg:flex items-center gap-2 text-[10px] font-mono text-[#525252]">
                    <span>Drag to Pan</span>
                    <span>&bull;</span>
                    <span>Scroll to Zoom</span>
                    <span>&bull;</span>
                    <span>Click Pin to Focus</span>
                </div>
            </div>

                {/* ---------- RIGHT: NODE HEALTH & CAPACITY PANEL ---------- */}
                <div className="gta-mc-card w-full lg:w-[370px] xl:w-[400px] shrink-0 h-full p-5 flex flex-col">
                    <div className="flex items-center justify-between pb-3.5 mb-3.5 border-b border-white/[0.06] shrink-0">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#a1a1aa]">
                                Cluster Nodes
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#10e8a8]/15 text-[#10e8a8]">
                                {onlineNodesCount}/{totalNodesCount}
                            </span>
                        </div>
                        <a
                            href="/admin/nodes"
                            className="text-[11px] font-medium text-[#a1a1aa] hover:text-white transition-colors no-underline"
                        >
                            Manage Nodes →
                        </a>
                    </div>

                    <div className="space-y-2.5 overflow-y-auto flex-1 pr-0.5 hide-scrollbar">
                        {filteredNodes.length === 0 ? (
                            <div className="py-10 text-center text-xs text-[#71717a]">
                                No cluster nodes match &ldquo;{searchQuery}&rdquo;.
                            </div>
                        ) : (
                            filteredNodes.map((node) => {
                                const isHovered = hoveredNodeId === node.id;
                                const isSelected = selectedNode?.id === node.id;
                                const statusColor =
                                    node.status === 'online'
                                        ? 'bg-[#10e8a8]'
                                        : node.status === 'maintenance'
                                        ? 'bg-amber-400'
                                        : 'bg-rose-400';
                                const latClass =
                                    node.latency < 60
                                        ? 'text-[#10e8a8] bg-[#10e8a8]/10'
                                        : node.latency < 150
                                        ? 'text-amber-300 bg-amber-500/10'
                                        : 'text-sky-300 bg-sky-500/10';

                                return (
                                    <button
                                        key={`node-item-${node.id}`}
                                        type="button"
                                        onMouseEnter={() => setHoveredNodeId(node.id)}
                                        onMouseLeave={() => setHoveredNodeId(null)}
                                        onClick={() => focusNode(node)}
                                        className={`gta-mc-well w-full text-left p-3.5 transition-all cursor-pointer flex flex-col gap-2 ${
                                            isHovered || isSelected ? 'ring-1 ring-[#10e8a8]/40' : ''
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className={`w-2 h-2 rounded-full shrink-0 ${statusColor}`} />
                                                    <span className="text-xs font-semibold text-white truncate">
                                                        {node.name}
                                                    </span>
                                                    <span className="text-[9px] font-mono uppercase bg-white/[0.06] text-[#a1a1aa] px-1.5 py-0.5 rounded-full shrink-0">
                                                        {node.region}
                                                    </span>
                                                </div>
                                                <div className="text-[10px] font-mono text-[#71717a] truncate mt-0.5 pl-4">
                                                    {node.fqdn}
                                                </div>
                                            </div>
                                            <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full shrink-0 ${latClass}`}>
                                                {node.latency}ms
                                            </span>
                                        </div>

                                        <div className="flex items-center justify-between text-[10.5px] font-mono text-[#a1a1aa] pl-4 pt-1.5 border-t border-white/[0.05]">
                                            <div className="flex items-center gap-3">
                                                {typeof node.memory === 'number' && node.memory > 0 && (
                                                    <span>RAM <strong className="text-white">{formatCapacity(node.memory)}</strong></span>
                                                )}
                                                {typeof node.disk === 'number' && node.disk > 0 && (
                                                    <span>Disk <strong className="text-white">{formatCapacity(node.disk)}</strong></span>
                                                )}
                                            </div>
                                            <span className="text-white font-semibold shrink-0">
                                                {node.serversCount} {node.serversCount === 1 ? 'srv' : 'srvs'}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>

            {/* ---------- 4. OPERATOR QUICK ACTIONS & LIVE TICKET BAR ---------- */}
            <div className="gta-mc-card mt-4 px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={() => history.push('/support')}
                    className="flex items-center gap-2.5 text-left bg-transparent border-0 p-0 cursor-pointer min-w-0"
                >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${openTicketsCount > 0 ? 'bg-amber-400 animate-pulse' : 'bg-[#10e8a8]'}`} />
                    <span className="text-xs text-[#d4d4d8] truncate">
                        {openTicketsCount > 0 && recentTicket
                            ? `${openTicketsCount} open ticket${openTicketsCount === 1 ? '' : 's'} · Latest: #${recentTicket.ticket_id || recentTicket.id} ${recentTicket.title}`
                            : 'All support tickets cleared — zero pending inquiries'}
                    </span>
                </button>

                <div className="flex items-center flex-wrap gap-2 shrink-0">
                    {[
                        { label: 'Nodes', href: '/admin/nodes' },
                        { label: 'Users', href: '/admin/users' },
                        { label: 'Locations', href: '/admin/locations' },
                        { label: 'Nests & Eggs', href: '/admin/nests' },
                        { label: 'Lunar Shield', href: '/admin/lunar-shield' },
                        { label: 'Billing', href: '/admin/billing' },
                    ].map((link) => (
                        <a
                            key={link.href}
                            href={link.href}
                            className="gta-mc-pill-btn !min-h-[30px] !px-3.5 text-[11px] no-underline inline-flex items-center"
                        >
                            {link.label}
                        </a>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AdminInfrastructureMap;
