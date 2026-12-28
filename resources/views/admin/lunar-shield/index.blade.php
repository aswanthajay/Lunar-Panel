@extends('layouts.admin')

@section('title')
    Lunar Shield XDP &amp; Deployment
@endsection

@section('content-header')
    <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding:4px 0 10px 0;">
        <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:38px; height:38px; border-radius:11px; display:flex; align-items:center; justify-content:center; background:rgba(139,92,246,0.16); border:1px solid rgba(139,92,246,0.35); color:#c4b5fd;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                </svg>
            </div>
            <div>
                <h1 style="margin:0; font-size:20px; font-weight:700; color:#f8fafc; letter-spacing:-0.01em;">Lunar Shield XDP &amp; Transfer Mesh</h1>
                <div style="font-size:12px; color:#64748b; margin-top:2px;">Dynamic eBPF/XDP telemetry, config profiles, mesh provisioner &amp; API-only deployment generator</div>
            </div>
        </div>

        <div style="display:inline-flex; align-items:center; gap:4px; padding:4px; border-radius:12px; background:rgba(18,17,28,0.9); border:1px solid rgba(255,255,255,0.08); flex-wrap:wrap;">
            <button type="button" class="ls-tab-pill active" data-ls-tab="telemetry">Live XDP Telemetry</button>
            <button type="button" class="ls-tab-pill" data-ls-tab="profiles">Config Profiles ({{ count($profiles) }})</button>
            <button type="button" class="ls-tab-pill" data-ls-tab="provision">Provision Mesh</button>
            <button type="button" class="ls-tab-pill" data-ls-tab="automation">Deployment Automation</button>
            <button type="button" class="ls-tab-pill" data-ls-tab="inventory">Eggs &amp; Proxies ({{ $servers->count() }})</button>
        </div>
    </div>
@endsection

@section('content')
<style>
    .ls-tab-pill {
        background: transparent; color: #94a3b8; border: 1px solid transparent;
        border-radius: 9px; padding: 7px 14px; font-size: 13px; font-weight: 600;
        cursor: pointer; transition: all 0.15s ease;
    }
    .ls-tab-pill:hover { color: #f8fafc; background: rgba(255,255,255,0.05); }
    .ls-tab-pill.active {
        background: rgba(139, 92, 246, 0.24); border-color: rgba(139, 92, 246, 0.45); color: #f5f3ff;
    }
    .ls-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .ls-card {
        background: rgba(18, 17, 28, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 14px;
        padding: 16px 18px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
    }
    .ls-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; margin-bottom: 6px; display: block; }
    .ls-value { font-size: 26px; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums; }
    .ls-sub { font-size: 12px; color: #64748b; margin-top: 4px; }
    .ls-badge {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
        border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05); color: #cbd5e1;
    }
    .ls-badge.ok { background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.35); color: #34d399; }
    .ls-badge.warn { background: rgba(245, 158, 11, 0.14); border-color: rgba(245, 158, 11, 0.35); color: #fbbf24; }
    .ls-badge.danger { background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.35); color: #f87171; }
    .ls-toolbar {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
        gap: 12px; margin-bottom: 16px;
    }
    .ls-btn {
        background: rgba(255, 255, 255, 0.07); color: #e2e8f0; border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 10px; padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer;
        transition: all 0.15s ease;
    }
    .ls-btn:hover { background: rgba(255, 255, 255, 0.13); color: #fff; }
    .ls-btn.primary { background: rgba(139, 92, 246, 0.24); border-color: rgba(139, 92, 246, 0.5); color: #ddd6fe; }
    .ls-btn.danger { background: rgba(239, 68, 68, 0.18); border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; }
    .ls-btn.success { background: rgba(16, 185, 129, 0.18); border-color: rgba(16, 185, 129, 0.45); color: #6ee7b7; }
    .ls-pre {
        background: #0b0a12; color: #e2e8f0; border: 1px solid rgba(255,255,255,0.08);
        border-radius: 10px; padding: 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px; line-height: 1.55; overflow-x: auto; white-space: pre; max-height: 380px;
    }
    .ls-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .ls-input {
        width: 100%; background: rgba(11, 10, 18, 0.9); color: #f8fafc;
        border: 1px solid rgba(255,255,255,0.12); border-radius: 9px; padding: 8px 11px; font-size: 13px;
    }
    .ls-tab-panel { display: none; }
    .ls-tab-panel.active { display: block; }
    .ls-subtabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .ls-subtab {
        padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer;
        background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); color: #94a3b8;
    }
    .ls-subtab.active { background: rgba(139, 92, 246, 0.25); border-color: rgba(139, 92, 246, 0.5); color: #fff; }
</style>

{{-- TAB 1: LIVE XDP TELEMETRY --}}
<div class="ls-tab-panel active" id="ls-panel-telemetry">
    <div class="ls-card" style="margin-bottom: 16px;">
        <div class="ls-toolbar" style="margin-bottom: 0;">
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                <select class="ls-input" id="ls-telemetry-profile" style="width:auto; min-width:210px;">
                    @foreach($profiles as $p)
                        <option value="{{ $p['id'] }}" {{ $p['id'] === $activeProfileId ? 'selected' : '' }}>
                            {{ $p['name'] }}
                        </option>
                    @endforeach
                </select>
                <span class="ls-badge" id="ls-status-badge">Checking XDP Agent...</span>
                <span class="ls-badge" id="ls-mode-badge">Mode: —</span>
                <span class="ls-badge" id="ls-attack-badge">Attack: —</span>
                <span style="font-size:12px; color:#64748b;" id="ls-last-updated">Last poll: —</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <button type="button" class="ls-btn" id="ls-refresh-btn">Refresh Now</button>
                <button type="button" class="ls-btn" id="ls-pause-btn">Pause Polling</button>
                <button type="button" class="ls-btn danger" id="ls-failopen-on-btn" title="Bypass XDP whitelist in emergency">Enable Fail-Open</button>
                <button type="button" class="ls-btn success" id="ls-failopen-off-btn" title="Restore strict login-first XDP filtering">Disable Fail-Open</button>
            </div>
        </div>
        <div id="ls-error-banner" style="display:none; margin-top:12px; padding:10px 14px; border-radius:10px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); color:#fcd34d; font-size:13px;"></div>
    </div>

    <div class="ls-grid">
        <div class="ls-card">
            <div class="ls-label">Drop Rate</div>
            <div class="ls-value" id="ls-drop-pps">0</div>
            <div class="ls-sub">packets / sec dropped at NIC</div>
        </div>
        <div class="ls-card">
            <div class="ls-label">Pass Rate</div>
            <div class="ls-value" id="ls-pass-pps">0</div>
            <div class="ls-sub">packets / sec forwarded</div>
        </div>
        <div class="ls-card">
            <div class="ls-label">Whitelisted IPs</div>
            <div class="ls-value" id="ls-active-ips">0</div>
            <div class="ls-sub">CGNAT-safe IPv4/IPv6 entries</div>
        </div>
        <div class="ls-card">
            <div class="ls-label">Active Sessions</div>
            <div class="ls-value" id="ls-active-sessions">0</div>
            <div class="ls-sub">Authenticated player leases</div>
        </div>
        <div id="ls-oneclick-box" style="display:none; margin-top:14px; padding:12px 14px; border-radius:10px; background:rgba(139,92,246,0.12); border:1px solid rgba(139,92,246,0.35);">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:12px; font-weight:700; color:#ddd6fe;" id="ls-oneclick-title">1-Click Mumbai / XDP Host Installer (Single-Use, 15 min TTL)</span>
                <button type="button" class="ls-btn" id="ls-oneclick-copy" style="padding:4px 10px; font-size:12px;">Copy Command</button>
            </div>
            <pre class="ls-pre" id="ls-oneclick-cmd" style="margin:0; padding:10px 12px;"></pre>
        </div>
    </div>

    <div class="ls-card">
        <div class="ls-label" style="margin-bottom: 12px;">Per-CPU XDP Cumulative Counters</div>
        <div class="ls-grid" style="margin-bottom: 0;">
            <div><div class="ls-label">Pass (Non-Game)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-pass-nongame">0</div></div>
            <div><div class="ls-label">Pass (Allowed)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-pass-allowed">0</div></div>
            <div><div class="ls-label">Drop (Not Allowed)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-notallowed">0</div></div>
            <div><div class="ls-label">Drop (Expired Lease)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-expired">0</div></div>
            <div><div class="ls-label">Drop (Rate Limit)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-ratelimit">0</div></div>
            <div><div class="ls-label">Drop (IP Frags)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-frag">0</div></div>
            <div><div class="ls-label">Drop (Bad TCP Flags)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-badtcp">0</div></div>
            <div><div class="ls-label">Drop (Global SYN Cap)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-globalsyn">0</div></div>
            <div><div class="ls-label">Drop (Malformed)</div><div class="ls-value" style="font-size:18px;" id="ls-tot-drop-malformed">0</div></div>
        </div>
    </div>
</div>

{{-- TAB 2: CONFIG PROFILES (ADD / EDIT / SWITCH) --}}
<div class="ls-tab-panel" id="ls-panel-profiles">
    <div class="ls-card" style="margin-bottom: 16px;">
        <div class="ls-toolbar">
            <div>
                <div class="ls-label" style="margin-bottom:2px;">Saved Lunar Shield Config Profiles</div>
                <div style="font-size:12px; color:#64748b;">Manage multiple XDP clusters, node mappings, agent credentials, and rate limits without touching <code>.env</code>.</div>
            </div>
            <button type="button" class="ls-btn primary" id="ls-new-profile-btn">+ Add New Config</button>
        </div>

        <table class="table table-hover" style="color:#e2e8f0; margin-bottom:0;">
            <thead>
                <tr>
                    <th>Profile</th>
                    <th>Agent URL</th>
                    <th>Protected IP : Port</th>
                    <th>Secret</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody id="ls-profiles-tbody">
                @foreach($profiles as $p)
                    <tr>
                        <td>
                            <strong>{{ $p['name'] }}</strong>
                            @if($p['id'] === $activeProfileId)
                                <span class="ls-badge ok" style="margin-left:6px; padding:2px 8px; font-size:11px;">Active</span>
                            @endif
                        </td>
                        <td><code>{{ $p['agent_url'] ?: 'Not set' }}</code></td>
                        <td><code>{{ $p['mumbai_public_ip'] ?: '—' }}:{{ $p['game_port'] ?? 25565 }}</code></td>
                        <td>
                            @if(!empty($p['has_secret']))
                                <span class="ls-badge ok" style="padding:2px 8px; font-size:11px;">Configured</span>
                            @else
                                <span class="ls-badge warn" style="padding:2px 8px; font-size:11px;">Missing</span>
                            @endif
                        </td>
                        <td style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" class="ls-btn primary ls-oneclick-install" data-id="{{ $p['id'] }}" style="padding:4px 10px; font-size:12px;">1-Click Install Cmd</button>
                            <button type="button" class="ls-btn ls-edit-profile" data-profile='@json($p)' style="padding:4px 10px; font-size:12px;">Edit</button>
                            @if($p['id'] !== $activeProfileId)
                                <button type="button" class="ls-btn success ls-activate-profile" data-id="{{ $p['id'] }}" style="padding:4px 10px; font-size:12px;">Set Active</button>
                            @endif
                            @if(count($profiles) > 1)
                                <button type="button" class="ls-btn danger ls-delete-profile" data-id="{{ $p['id'] }}" style="padding:4px 10px; font-size:12px;">Delete</button>
                            @endif
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>
        <div id="ls-oneclick-box" style="display:none; margin-top:14px; padding:12px 14px; border-radius:10px; background:rgba(139,92,246,0.12); border:1px solid rgba(139,92,246,0.35);">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:12px; font-weight:700; color:#ddd6fe;" id="ls-oneclick-title">1-Click Mumbai / XDP Host Installer (Single-Use, 15 min TTL)</span>
                <button type="button" class="ls-btn" id="ls-oneclick-copy" style="padding:4px 10px; font-size:12px;">Copy Command</button>
            </div>
            <pre class="ls-pre" id="ls-oneclick-cmd" style="margin:0; padding:10px 12px;"></pre>
        </div>
    </div>

    <div class="ls-card">
        <div class="ls-label" id="ls-profile-form-title" style="margin-bottom: 12px;">Edit Config Profile</div>
        <form id="ls-profile-form">
            <input type="hidden" name="id" id="ls-pf-id" value="{{ $activeProfile['id'] ?? 'default' }}">
            <div class="ls-form-grid">
                <div>
                    <label class="ls-label">Profile Name</label>
                    <input class="ls-input" name="name" id="ls-pf-name" value="{{ $activeProfile['name'] ?? 'Default Lunar Shield Cluster' }}" required>
                </div>
                <div>
                    <label class="ls-label">Edge Proxy Node</label>
                    <select class="ls-input" name="sg_node_id" id="ls-pf-sg-node">
                        <option value="">-- Select Edge Node --</option>
                        @foreach($nodes as $n)
                            @php $nodeIp = optional($n->allocations->first())->ip_alias ?: optional($n->allocations->first())->ip ?: $n->fqdn; @endphp
                            <option value="{{ $n->id }}" data-ip="{{ $nodeIp }}" {{ ($activeProfile['sg_node_id'] ?? null) == $n->id ? 'selected' : '' }}>
                                {{ $n->name }} ({{ $n->fqdn }})
                            </option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Protected XDP Node</label>
                    <select class="ls-input" name="mumbai_node_id" id="ls-pf-mumbai-node">
                        <option value="">-- Select XDP Node --</option>
                        @foreach($nodes as $n)
                            @php $nodeIp = optional($n->allocations->first())->ip_alias ?: optional($n->allocations->first())->ip ?: $n->fqdn; @endphp
                            <option value="{{ $n->id }}" data-ip="{{ $nodeIp }}" {{ ($activeProfile['mumbai_node_id'] ?? null) == $n->id ? 'selected' : '' }}>
                                {{ $n->name }} ({{ $n->fqdn }})
                            </option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Edge Public IP</label>
                    <input class="ls-input" name="sg_public_ip" id="ls-pf-sg-ip" value="{{ $activeProfile['sg_public_ip'] ?? '' }}" placeholder="e.g. 15.235.169.62">
                </div>
                <div>
                    <label class="ls-label">Protected Node Public IP</label>
                    <input class="ls-input" name="mumbai_public_ip" id="ls-pf-mumbai-ip" value="{{ $activeProfile['mumbai_public_ip'] ?? '' }}" placeholder="e.g. 148.113.5.98">
                </div>
                <div>
                    <label class="ls-label">Panel IP (Allowed on :9443)</label>
                    <input class="ls-input" name="panel_ip" id="ls-pf-panel-ip" value="{{ $activeProfile['panel_ip'] ?? '' }}" placeholder="e.g. 78.46.74.4">
                </div>
                <div>
                    <label class="ls-label">XDP Agent Control URL</label>
                    <input class="ls-input" name="agent_url" id="ls-pf-agent-url" value="{{ $activeProfile['agent_url'] ?? '' }}" placeholder="http://148.113.5.98:9443">
                </div>
                <div>
                    <label class="ls-label">HMAC Shared Secret (blank keeps existing)</label>
                    <div style="display:flex; gap:6px;">
                        <input class="ls-input" name="agent_secret" id="ls-pf-agent-secret" placeholder="{{ !empty($activeProfile['has_secret']) ? 'Configured (leave blank to keep)' : 'Paste or generate 64-char hex' }}">
                        <button type="button" class="ls-btn" id="ls-gen-secret-btn" title="Generate 32-byte hex secret" style="white-space:nowrap;">Gen</button>
                    </div>
                </div>
                <div>
                    <label class="ls-label">NIC Interface</label>
                    <input class="ls-input" name="interface" id="ls-pf-interface" value="{{ $activeProfile['interface'] ?? 'eth0' }}" required>
                </div>
                <div>
                    <label class="ls-label">Game Port</label>
                    <input class="ls-input" type="number" name="game_port" id="ls-pf-game-port" value="{{ $activeProfile['game_port'] ?? 25565 }}" required>
                </div>
                <div>
                    <label class="ls-label">Docker Bridge IP (pterodactyl0)</label>
                    <input class="ls-input" name="pterodactyl_bridge_ip" id="ls-pf-bridge-ip" value="{{ $activeProfile['pterodactyl_bridge_ip'] ?? '172.18.0.1' }}" required>
                </div>
                <div>
                    <label class="ls-label">XDP Attach Mode</label>
                    <select class="ls-input" name="attach_mode" id="ls-pf-attach-mode">
                        <option value="auto" {{ ($activeProfile['attach_mode'] ?? 'auto') === 'auto' ? 'selected' : '' }}>auto (drv with skb fallback)</option>
                        <option value="drv" {{ ($activeProfile['attach_mode'] ?? '') === 'drv' ? 'selected' : '' }}>drv (native driver only)</option>
                        <option value="skb" {{ ($activeProfile['attach_mode'] ?? '') === 'skb' ? 'selected' : '' }}>skb (generic)</option>
                    </select>
                </div>
                <div>
                    <label class="ls-label">Max SYN PPS / IP</label>
                    <input class="ls-input" type="number" name="max_syn_pps" id="ls-pf-max-syn" value="{{ $activeProfile['max_syn_pps'] ?? 40 }}" required>
                </div>
                <div>
                    <label class="ls-label">Max Packet PPS / IP</label>
                    <input class="ls-input" type="number" name="max_pkt_pps" id="ls-pf-max-pkt" value="{{ $activeProfile['max_pkt_pps'] ?? 2500 }}" required>
                </div>
                <div>
                    <label class="ls-label">Global SYN PPS Cap</label>
                    <input class="ls-input" type="number" name="global_syn_pps" id="ls-pf-global-syn" value="{{ $activeProfile['global_syn_pps'] ?? 2000 }}" required>
                </div>
                <div>
                    <label class="ls-label">Default Join TTL (sec)</label>
                    <input class="ls-input" type="number" name="default_join_ttl_sec" id="ls-pf-join-ttl" value="{{ $activeProfile['default_join_ttl_sec'] ?? 45 }}" required>
                </div>
                <div>
                    <label class="ls-label">Max Lease TTL (sec)</label>
                    <input class="ls-input" type="number" name="max_ttl_sec" id="ls-pf-max-ttl" value="{{ $activeProfile['max_ttl_sec'] ?? 300 }}" required>
                </div>
                <div>
                    <label class="ls-label">Attack Alert Drop PPS</label>
                    <input class="ls-input" type="number" name="attack_drop_pps_alert" id="ls-pf-attack-pps" value="{{ $activeProfile['attack_drop_pps_alert'] ?? 5000 }}" required>
                </div>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
                <div style="display:flex; gap:18px; flex-wrap:wrap; color:#cbd5e1; font-size:13px;">
                    <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" name="drop_ip_frags" id="ls-pf-drop-frags" value="1" {{ ($activeProfile['drop_ip_frags'] ?? true) ? 'checked' : '' }}>
                        Drop IP Fragments
                    </label>
                    <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" name="drop_udp_game" id="ls-pf-drop-udp" value="1" {{ ($activeProfile['drop_udp_game'] ?? false) ? 'checked' : '' }}>
                        Drop UDP on Game Port
                    </label>
                    <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" name="set_active" value="1" checked>
                        Set as Active Profile
                    </label>
                </div>
                <button type="submit" class="ls-btn primary">Save Config Profile</button>
            </div>
        </form>
        <div id="ls-profile-result" style="display:none; margin-top:12px; padding:10px 14px; border-radius:10px; font-size:13px;"></div>
    </div>
</div>

{{-- TAB 3: 1-CLICK MESH PROVISIONER --}}
<div class="ls-tab-panel" id="ls-panel-provision">
    <div class="ls-card" style="margin-bottom: 16px;">
        <div class="ls-label" style="margin-bottom: 10px;">1-Click 3-Server Mesh Provisioner (Edge Proxy + Auth Lobby + Protected Proxy)</div>
        <form id="ls-provision-form">
            <div class="ls-form-grid">
                <div>
                    <label class="ls-label">Config Profile</label>
                    <select class="ls-input" name="profile_id">
                        @foreach($profiles as $p)
                            <option value="{{ $p['id'] }}" {{ $p['id'] === $activeProfileId ? 'selected' : '' }}>{{ $p['name'] }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Project / Mesh Name</label>
                    <input class="ls-input" name="mesh_name" placeholder="e.g. Survival" required>
                </div>
                <div>
                    <label class="ls-label">Server Owner</label>
                    <select class="ls-input" name="owner_id" required>
                        @foreach($users as $u)
                            <option value="{{ $u->id }}">{{ $u->username }} ({{ $u->email }})</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Edge Node (Needs 2 Free Allocs)</label>
                    <select class="ls-input" name="sg_node_id" required>
                        @foreach($nodes as $n)
                            <option value="{{ $n->id }}" {{ ($activeProfile['sg_node_id'] ?? null) == $n->id ? 'selected' : '' }}>
                                {{ $n->name }} ({{ $n->free_allocations_count }} free)
                            </option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Protected XDP Node (Needs 1 Free Alloc)</label>
                    <select class="ls-input" name="mumbai_node_id" required>
                        @foreach($nodes as $n)
                            <option value="{{ $n->id }}" {{ ($activeProfile['mumbai_node_id'] ?? null) == $n->id ? 'selected' : '' }}>
                                {{ $n->name }} ({{ $n->free_allocations_count }} free)
                            </option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label class="ls-label">Auth Lobby Engine</label>
                    <select class="ls-input" name="auth_egg_type">
                        <option value="limbo" selected>NanoLimbo (~64MB, JPremium / LimboAuth)</option>
                        <option value="paper">Paper + AuthBridge (AuthMeReloaded)</option>
                    </select>
                </div>
                <div>
                    <label class="ls-label">Edge Proxy RAM (MB)</label>
                    <input class="ls-input" type="number" name="sg_memory" value="1024" min="256" required>
                </div>
                <div>
                    <label class="ls-label">Auth Lobby RAM (MB)</label>
                    <input class="ls-input" type="number" name="auth_memory" value="256" min="64" required>
                </div>
                <div>
                    <label class="ls-label">Protected Proxy RAM (MB)</label>
                    <input class="ls-input" type="number" name="mumbai_memory" value="1024" min="256" required>
                </div>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
                <span style="font-size:12px; color:#94a3b8;">Uses the selected profile's XDP agent URL, bridge IP &amp; secret (or generates a new secret) and tags all 3 servers with <code>[lunar-shield-mesh:*]</code>.</span>
                <button type="submit" class="ls-btn primary" id="ls-provision-submit">Provision 3-Server Mesh</button>
            </div>
        </form>
        <div id="ls-provision-result" style="display:none; margin-top:14px; padding:12px 14px; border-radius:10px; font-size:13px;"></div>
    </div>
</div>

{{-- TAB 4: DEPLOYMENT AUTOMATION --}}
<div class="ls-tab-panel" id="ls-panel-automation">
    <div class="ls-card" style="margin-bottom: 16px;">
        <div class="ls-label" style="margin-bottom: 10px;">Edge &rarr; Protected XDP Deployment Config &amp; Script Generator</div>
        <form id="ls-deploy-form">
            <input type="hidden" name="profile_id" value="{{ $activeProfileId }}">
            <div class="ls-form-grid">
                <div>
                    <label class="ls-label">XDP NIC Interface</label>
                    <input class="ls-input" name="interface" value="{{ $activeProfile['interface'] ?? 'eth0' }}" required>
                </div>
                <div>
                    <label class="ls-label">Game Port</label>
                    <input class="ls-input" type="number" name="game_port" value="{{ $activeProfile['game_port'] ?? 25565 }}" required>
                </div>
                <div>
                    <label class="ls-label">Protected Node Public IP</label>
                    <input class="ls-input" name="mumbai_public_ip" value="{{ $activeProfile['mumbai_public_ip'] ?? '' }}" required>
                </div>
                <div>
                    <label class="ls-label">Edge Node Public IP</label>
                    <input class="ls-input" name="sg_public_ip" value="{{ $activeProfile['sg_public_ip'] ?? '' }}" required>
                </div>
                <div>
                    <label class="ls-label">Panel IP (Allowed on :9443)</label>
                    <input class="ls-input" name="panel_ip" value="{{ $activeProfile['panel_ip'] ?? '' }}" required>
                </div>
                <div>
                    <label class="ls-label">Docker Bridge IP (pterodactyl0)</label>
                    <input class="ls-input" name="pterodactyl_bridge_ip" value="{{ $activeProfile['pterodactyl_bridge_ip'] ?? '172.18.0.1' }}" required>
                </div>
                <div>
                    <label class="ls-label">XDP Attach Mode</label>
                    <select class="ls-input" name="attach_mode">
                        <option value="auto" {{ ($activeProfile['attach_mode'] ?? 'auto') === 'auto' ? 'selected' : '' }}>auto (drv with skb fallback)</option>
                        <option value="drv" {{ ($activeProfile['attach_mode'] ?? '') === 'drv' ? 'selected' : '' }}>drv (native driver only)</option>
                        <option value="skb" {{ ($activeProfile['attach_mode'] ?? '') === 'skb' ? 'selected' : '' }}>skb (generic)</option>
                    </select>
                </div>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
                <label style="display:inline-flex; align-items:center; gap:8px; color:#cbd5e1; font-size:13px; cursor:pointer;">
                    <input type="checkbox" name="generate_secret" value="1">
                    Generate a brand-new 32-byte secret (uncheck to use saved profile secret)
                </label>
                <button type="submit" class="ls-btn primary">Generate Deployment Bundle</button>
            </div>
        </form>
    </div>

    <div class="ls-card" id="ls-bundle-output" style="display:none;">
        <div class="ls-toolbar">
            <div class="ls-subtabs" style="margin-bottom:0;">
                <button type="button" class="ls-subtab active" data-bundle-key="mumbai_install_sh">XDP Node Install &amp; Firewall</button>
                <button type="button" class="ls-subtab" data-bundle-key="agent_config_json">/etc/lunar-shield/config.json</button>
                <button type="button" class="ls-subtab" data-bundle-key="egg_sg_env">Edge Velocity Vars</button>
                <button type="button" class="ls-subtab" data-bundle-key="egg_mumbai_env">Protected Velocity Vars</button>
                <button type="button" class="ls-subtab" data-bundle-key="panel_env">Panel .env (Fallback)</button>
            </div>
            <button type="button" class="ls-btn" id="ls-copy-bundle-btn">Copy Active Snippet</button>
        </div>
        <pre class="ls-pre" id="ls-bundle-pre"></pre>
    </div>
</div>

{{-- TAB 5: EGGS & PROXIES INVENTORY --}}
<div class="ls-tab-panel" id="ls-panel-inventory">
    <div class="ls-card" style="margin-bottom: 16px;">
        <div class="ls-label" style="margin-bottom: 10px;">
            Lunar Shield Nest &amp; Seeded Eggs
            @if($nest)
                (Nest ID: {{ $nest->id }})
            @endif
        </div>
        @if($nest && $nest->eggs->count())
            <table class="table table-hover" style="color:#e2e8f0; margin-bottom:0;">
                <thead>
                    <tr>
                        <th>Egg ID</th>
                        <th>Name</th>
                        <th>Author</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($nest->eggs as $egg)
                        <tr>
                            <td><code>{{ $egg->id }}</code></td>
                            <td>{{ $egg->name }}</td>
                            <td>{{ $egg->author }}</td>
                            <td><a href="{{ route('admin.nests.egg.view', $egg->id) }}" class="btn btn-xs btn-default">Inspect Egg</a></td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        @else
            <p style="color:#94a3b8; margin:0;">Lunar Shield Nest not found yet. Run <code>php artisan db:seed --class=LunarShieldSeeder --force</code>.</p>
        @endif
        <div id="ls-oneclick-box" style="display:none; margin-top:14px; padding:12px 14px; border-radius:10px; background:rgba(139,92,246,0.12); border:1px solid rgba(139,92,246,0.35);">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:12px; font-weight:700; color:#ddd6fe;" id="ls-oneclick-title">1-Click Mumbai / XDP Host Installer (Single-Use, 15 min TTL)</span>
                <button type="button" class="ls-btn" id="ls-oneclick-copy" style="padding:4px 10px; font-size:12px;">Copy Command</button>
            </div>
            <pre class="ls-pre" id="ls-oneclick-cmd" style="margin:0; padding:10px 12px;"></pre>
        </div>
    </div>

    <div class="ls-card">
        <div class="ls-label" style="margin-bottom: 10px;">Deployed Lunar Shield Proxy / Auth Servers</div>
        @if($servers->count())
            <table class="table table-hover" style="color:#e2e8f0; margin-bottom:0;">
                <thead>
                    <tr>
                        <th>Server</th>
                        <th>Egg</th>
                        <th>Node</th>
                        <th>Allocation</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($servers as $srv)
                        <tr>
                            <td><a href="{{ route('admin.servers.view', $srv->id) }}">{{ $srv->name }}</a> (<code>{{ $srv->uuidShort }}</code>)</td>
                            <td>{{ $srv->egg->name ?? '—' }}</td>
                            <td>{{ $srv->node->name ?? '—' }}</td>
                            <td>{{ $srv->allocation ? ($srv->allocation->ip . ':' . $srv->allocation->port) : '—' }}</td>
                            <td>{{ $srv->status ?? 'active' }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        @else
            <p style="color:#94a3b8; margin:0;">No servers are currently using Lunar Shield eggs yet.</p>
        @endif
    </div>
</div>

<script>
(function () {
    const csrf = document.querySelector('meta[name="_token"]')?.getAttribute('content') || '{{ csrf_token() }}';
    let pollingPaused = false;
    let currentBundle = {};
    let activeBundleKey = 'mumbai_install_sh';

    // Top-level tabs
    document.querySelectorAll('[data-ls-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-ls-tab]').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.ls-tab-panel').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('ls-panel-' + btn.dataset.lsTab).classList.add('active');
        });
    });

    function fmtNum(n) {
        return Number(n || 0).toLocaleString();
    }

    function selectedProfileId() {
        return document.getElementById('ls-telemetry-profile')?.value || '';
    }

    async function fetchStatus() {
        const badge = document.getElementById('ls-status-badge');
        const modeBadge = document.getElementById('ls-mode-badge');
        const atkBadge = document.getElementById('ls-attack-badge');
        const errBanner = document.getElementById('ls-error-banner');
        try {
            const url = '{{ route("admin.lunar-shield.status") }}?profile_id=' + encodeURIComponent(selectedProfileId());
            const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
            const json = await res.json();
            document.getElementById('ls-last-updated').textContent = 'Last poll: ' + new Date().toLocaleTimeString();

            if (!json.configured || !json.reachable || json.error || !json.data) {
                badge.className = 'ls-badge warn';
                badge.textContent = json.configured ? 'Agent Unreachable' : 'Agent Not Configured';
                errBanner.style.display = 'block';
                errBanner.textContent = json.error || 'Unable to reach XDP in-agent.';
                return;
            }

            errBanner.style.display = 'none';
            const d = json.data;
            badge.className = 'ls-badge ok';
            badge.textContent = 'XDP ' + (d.status || 'OK').toUpperCase();

            modeBadge.className = 'ls-badge ' + (d.xdp_mode === 'drv' ? 'ok' : 'warn');
            modeBadge.textContent = 'Mode: ' + (d.xdp_mode || 'unknown');

            atkBadge.className = 'ls-badge ' + (d.under_attack ? 'danger' : 'ok');
            atkBadge.textContent = d.under_attack ? 'UNDER ATTACK' : 'Normal Traffic';

            document.getElementById('ls-drop-pps').textContent = fmtNum(d.drop_pps);
            document.getElementById('ls-pass-pps').textContent = fmtNum(d.pass_pps);
            document.getElementById('ls-active-ips').textContent = fmtNum(d.active_ips);
            document.getElementById('ls-active-sessions').textContent = fmtNum(d.active_sessions);

            const t = d.totals || {};
            document.getElementById('ls-tot-pass-nongame').textContent = fmtNum(t.pass_non_game);
            document.getElementById('ls-tot-pass-allowed').textContent = fmtNum(t.pass_allowed);
            document.getElementById('ls-tot-drop-notallowed').textContent = fmtNum(t.drop_not_allowed);
            document.getElementById('ls-tot-drop-expired').textContent = fmtNum(t.drop_expired);
            document.getElementById('ls-tot-drop-ratelimit').textContent = fmtNum(t.drop_ratelimit);
            document.getElementById('ls-tot-drop-frag').textContent = fmtNum(t.drop_frag);
            document.getElementById('ls-tot-drop-badtcp').textContent = fmtNum(t.drop_bad_tcp);
            document.getElementById('ls-tot-drop-globalsyn').textContent = fmtNum(t.drop_global_syn);
            document.getElementById('ls-tot-drop-malformed').textContent = fmtNum(t.drop_malformed);
        } catch (err) {
            badge.className = 'ls-badge danger';
            badge.textContent = 'Poll Error';
            errBanner.style.display = 'block';
            errBanner.textContent = err.message || 'Request failed';
        }
    }

    async function setFailOpen(enabled) {
        if (enabled && !confirm('Enable Fail-Open on this XDP node? This temporarily bypasses login-first IP filtering.')) {
            return;
        }
        const errBanner = document.getElementById('ls-error-banner');
        const res = await fetch('{{ route("admin.lunar-shield.fail-open") }}', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-CSRF-TOKEN': csrf
            },
            body: JSON.stringify({ enabled, profile_id: selectedProfileId() })
        });
        const json = await res.json();
        if (!res.ok || json.error) {
            errBanner.style.display = 'block';
            errBanner.textContent = json.error || 'Failed to toggle fail-open';
        } else {
            errBanner.style.display = 'none';
            fetchStatus();
        }
    }

    document.getElementById('ls-telemetry-profile').addEventListener('change', fetchStatus);
    document.getElementById('ls-refresh-btn').addEventListener('click', fetchStatus);
    document.getElementById('ls-pause-btn').addEventListener('click', function () {
        pollingPaused = !pollingPaused;
        this.textContent = pollingPaused ? 'Resume Polling' : 'Pause Polling';
    });
    document.getElementById('ls-failopen-on-btn').addEventListener('click', () => setFailOpen(true));
    document.getElementById('ls-failopen-off-btn').addEventListener('click', () => setFailOpen(false));

    fetchStatus();
    setInterval(() => {
        if (!pollingPaused) fetchStatus();
    }, 3000);

    // Profile Editor Helpers
    document.getElementById('ls-pf-sg-node').addEventListener('change', function () {
        const ip = this.options[this.selectedIndex]?.dataset?.ip;
        if (ip) document.getElementById('ls-pf-sg-ip').value = ip;
    });
    document.getElementById('ls-pf-mumbai-node').addEventListener('change', function () {
        const ip = this.options[this.selectedIndex]?.dataset?.ip;
        if (ip) {
            document.getElementById('ls-pf-mumbai-ip').value = ip;
            if (!document.getElementById('ls-pf-agent-url').value) {
                document.getElementById('ls-pf-agent-url').value = 'http://' + ip + ':9443';
            }
        }
    });
    document.getElementById('ls-gen-secret-btn').addEventListener('click', function () {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        document.getElementById('ls-pf-agent-secret').value = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    });

    function loadProfileIntoForm(p) {
        document.getElementById('ls-profile-form-title').textContent = p ? ('Edit Config Profile: ' + p.name) : 'Create New Config Profile';
        document.getElementById('ls-pf-id').value = p?.id || '';
        document.getElementById('ls-pf-name').value = p?.name || '';
        document.getElementById('ls-pf-sg-node').value = p?.sg_node_id || '';
        document.getElementById('ls-pf-mumbai-node').value = p?.mumbai_node_id || '';
        document.getElementById('ls-pf-sg-ip').value = p?.sg_public_ip || '';
        document.getElementById('ls-pf-mumbai-ip').value = p?.mumbai_public_ip || '';
        document.getElementById('ls-pf-panel-ip').value = p?.panel_ip || '';
        document.getElementById('ls-pf-agent-url').value = p?.agent_url || '';
        document.getElementById('ls-pf-agent-secret').value = '';
        document.getElementById('ls-pf-agent-secret').placeholder = p?.has_secret ? 'Configured (leave blank to keep)' : 'Paste or generate 64-char hex';
        document.getElementById('ls-pf-interface').value = p?.interface || 'eth0';
        document.getElementById('ls-pf-game-port').value = p?.game_port || 25565;
        document.getElementById('ls-pf-bridge-ip').value = p?.pterodactyl_bridge_ip || '172.18.0.1';
        document.getElementById('ls-pf-attach-mode').value = p?.attach_mode || 'auto';
        document.getElementById('ls-pf-max-syn').value = p?.max_syn_pps || 40;
        document.getElementById('ls-pf-max-pkt').value = p?.max_pkt_pps || 2500;
        document.getElementById('ls-pf-global-syn').value = p?.global_syn_pps || 2000;
        document.getElementById('ls-pf-join-ttl').value = p?.default_join_ttl_sec || 45;
        document.getElementById('ls-pf-max-ttl').value = p?.max_ttl_sec || 300;
        document.getElementById('ls-pf-attack-pps').value = p?.attack_drop_pps_alert || 5000;
        document.getElementById('ls-pf-drop-frags').checked = p ? Boolean(p.drop_ip_frags) : true;
        document.getElementById('ls-pf-drop-udp').checked = p ? Boolean(p.drop_udp_game) : false;
    }

    document.getElementById('ls-new-profile-btn').addEventListener('click', () => loadProfileIntoForm(null));
    document.querySelectorAll('.ls-edit-profile').forEach(btn => {
        btn.addEventListener('click', () => loadProfileIntoForm(JSON.parse(btn.dataset.profile)));
    });
    document.querySelectorAll('.ls-activate-profile').forEach(btn => {
        btn.addEventListener('click', async () => {
            await fetch('{{ url("/admin/lunar-shield/profiles") }}/' + encodeURIComponent(btn.dataset.id) + '/activate', {
                method: 'POST',
                headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf }
            });
            window.location.reload();
        });
    });
    document.querySelectorAll('.ls-delete-profile').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (!confirm('Delete this Lunar Shield config profile?')) return;
            await fetch('{{ url("/admin/lunar-shield/profiles") }}/' + encodeURIComponent(btn.dataset.id), {
                method: 'DELETE',
                headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf }
            });
            window.location.reload();
        });
    });

    document.querySelectorAll('.ls-oneclick-install').forEach(btn => {
        btn.addEventListener('click', async () => {
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = 'Generating...';
            try {
                const res = await fetch('{{ route("admin.lunar-shield.install-link") }}', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
                    body: JSON.stringify({ profile_id: btn.dataset.id })
                });
                const json = await res.json();
                if (json.ok && json.command) {
                    document.getElementById('ls-oneclick-title').textContent =
                        '1-Click XDP Installer (' + json.profile_name + ' — single-use, expires in 15 min)';
                    document.getElementById('ls-oneclick-cmd').textContent = json.command;
                    document.getElementById('ls-oneclick-box').style.display = 'block';
                }
            } finally {
                btn.disabled = false;
                btn.textContent = orig;
            }
        });
    });

    document.getElementById('ls-oneclick-copy').addEventListener('click', async function () {
        const cmd = document.getElementById('ls-oneclick-cmd').textContent;
        if (!cmd) return;
        await navigator.clipboard.writeText(cmd);
        const orig = this.textContent;
        this.textContent = 'Copied!';
        setTimeout(() => { this.textContent = orig; }, 1500);
    });

    document.getElementById('ls-profile-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        const fd = new FormData(this);
        const box = document.getElementById('ls-profile-result');
        const payload = {
            id: fd.get('id') || null,
            name: fd.get('name'),
            sg_node_id: fd.get('sg_node_id') ? Number(fd.get('sg_node_id')) : null,
            mumbai_node_id: fd.get('mumbai_node_id') ? Number(fd.get('mumbai_node_id')) : null,
            sg_public_ip: fd.get('sg_public_ip') || '',
            mumbai_public_ip: fd.get('mumbai_public_ip') || '',
            panel_ip: fd.get('panel_ip') || '',
            agent_url: fd.get('agent_url') || '',
            agent_secret: fd.get('agent_secret') || '',
            interface: fd.get('interface'),
            game_port: Number(fd.get('game_port')),
            pterodactyl_bridge_ip: fd.get('pterodactyl_bridge_ip'),
            attach_mode: fd.get('attach_mode'),
            max_syn_pps: Number(fd.get('max_syn_pps')),
            max_pkt_pps: Number(fd.get('max_pkt_pps')),
            global_syn_pps: Number(fd.get('global_syn_pps')),
            default_join_ttl_sec: Number(fd.get('default_join_ttl_sec')),
            max_ttl_sec: Number(fd.get('max_ttl_sec')),
            attack_drop_pps_alert: Number(fd.get('attack_drop_pps_alert')),
            drop_ip_frags: fd.get('drop_ip_frags') === '1',
            drop_udp_game: fd.get('drop_udp_game') === '1',
            set_active: fd.get('set_active') === '1',
        };
        const res = await fetch('{{ route("admin.lunar-shield.profiles.save") }}', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        box.style.display = 'block';
        if (!res.ok || !json.ok) {
            box.style.background = 'rgba(239,68,68,0.12)';
            box.style.color = '#fca5a5';
            box.textContent = json.error || json.message || 'Failed to save profile.';
        } else {
            window.location.reload();
        }
    });

    // Deployment automation generator
    document.getElementById('ls-deploy-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        const fd = new FormData(this);
        const payload = {
            profile_id: fd.get('profile_id'),
            interface: fd.get('interface'),
            game_port: Number(fd.get('game_port')),
            mumbai_public_ip: fd.get('mumbai_public_ip'),
            sg_public_ip: fd.get('sg_public_ip'),
            panel_ip: fd.get('panel_ip'),
            pterodactyl_bridge_ip: fd.get('pterodactyl_bridge_ip'),
            attach_mode: fd.get('attach_mode'),
            generate_secret: fd.get('generate_secret') === '1'
        };

        const res = await fetch('{{ route("admin.lunar-shield.deploy-bundle") }}', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.ok && json.bundle) {
            currentBundle = json.bundle;
            document.getElementById('ls-bundle-output').style.display = 'block';
            document.getElementById('ls-bundle-pre').textContent = currentBundle[activeBundleKey] || '';
        }
    });

    document.querySelectorAll('[data-bundle-key]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-bundle-key]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeBundleKey = btn.dataset.bundleKey;
            document.getElementById('ls-bundle-pre').textContent = currentBundle[activeBundleKey] || '';
        });
    });

    document.getElementById('ls-copy-bundle-btn').addEventListener('click', async function () {
        const text = document.getElementById('ls-bundle-pre').textContent;
        if (!text) return;
        await navigator.clipboard.writeText(text);
        const orig = this.textContent;
        this.textContent = 'Copied!';
        setTimeout(() => { this.textContent = orig; }, 1500);
    });

    // 1-Click Mesh Provisioner
    document.getElementById('ls-provision-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        const btn = document.getElementById('ls-provision-submit');
        const box = document.getElementById('ls-provision-result');
        btn.disabled = true;
        btn.textContent = 'Provisioning...';
        box.style.display = 'none';

        const fd = new FormData(this);
        const payload = {
            profile_id: fd.get('profile_id'),
            mesh_name: fd.get('mesh_name'),
            owner_id: Number(fd.get('owner_id')),
            sg_node_id: Number(fd.get('sg_node_id')),
            mumbai_node_id: Number(fd.get('mumbai_node_id')),
            auth_egg_type: fd.get('auth_egg_type'),
            sg_memory: Number(fd.get('sg_memory')),
            auth_memory: Number(fd.get('auth_memory')),
            mumbai_memory: Number(fd.get('mumbai_memory')),
        };

        try {
            const res = await fetch('{{ route("admin.lunar-shield.provision") }}', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            box.style.display = 'block';
            if (!res.ok || !json.ok) {
                box.style.background = 'rgba(239,68,68,0.12)';
                box.style.borderColor = 'rgba(239,68,68,0.4)';
                box.style.color = '#fca5a5';
                box.textContent = json.error || 'Provisioning failed.';
            } else {
                box.style.background = 'rgba(16,185,129,0.1)';
                box.style.borderColor = 'rgba(16,185,129,0.3)';
                box.style.color = '#a7f3d0';
                box.innerHTML = '<strong>Provisioned ' + json.mesh_tag + ':</strong><ul style="margin:8px 0 0 18px;">' +
                    json.servers.map(s => `<li><strong>${s.role}:</strong> <a href="/admin/servers/view/${s.id}" style="color:#fff;">${s.name}</a> (<code>${s.identifier}</code> &mdash; ${s.address})</li>`).join('') +
                    '</ul>';
            }
        } catch (err) {
            box.style.display = 'block';
            box.style.background = 'rgba(239,68,68,0.12)';
            box.style.borderColor = 'rgba(239,68,68,0.4)';
            box.style.color = '#fca5a5';
            box.textContent = err.message || 'Request failed.';
        } finally {
            btn.disabled = false;
            btn.textContent = 'Provision 3-Server Mesh';
        }
    });
})();
</script>
@endsection
