@extends('layouts.admin')

@section('title')
    Overview
@endsection

@php
    try {
        $serverCount = \Pterodactyl\Models\Server::count();
        $suspendedServers = \Pterodactyl\Models\Server::where('status', 'suspended')->count();
        $installingServers = \Pterodactyl\Models\Server::where('status', 'installing')->count();
        $activeServers = max(0, $serverCount - $suspendedServers - $installingServers);
        $totalAllocatedMemMb = (int) \Pterodactyl\Models\Server::sum('memory');
        $totalAllocatedDiskMb = (int) \Pterodactyl\Models\Server::sum('disk');

        $nodeCount = \Pterodactyl\Models\Node::count();
        $maintenanceNodes = \Pterodactyl\Models\Node::where('maintenance_mode', 1)->count();
        $totalNodeMemMb = (int) \Pterodactyl\Models\Node::sum('memory');
        $totalNodeDiskMb = (int) \Pterodactyl\Models\Node::sum('disk');

        $userCount = \Pterodactyl\Models\User::count();
        $adminCount = \Pterodactyl\Models\User::where('root_admin', 1)->count();
        $dbHostCount = \Pterodactyl\Models\DatabaseHost::count();
        $locationCount = \Pterodactyl\Models\Location::count();

        $nodesList = \Pterodactyl\Models\Node::with(['location'])
            ->withCount('servers')
            ->withSum('servers as allocated_memory', 'memory')
            ->withSum('servers as allocated_disk', 'disk')
            ->orderByDesc('servers_count')
            ->get();

        $recentServers = \Pterodactyl\Models\Server::with(['user', 'node'])
            ->orderByDesc('created_at')
            ->limit(6)
            ->get();
    } catch (\Throwable $e) {
        $serverCount = 0;
        $suspendedServers = 0;
        $installingServers = 0;
        $activeServers = 0;
        $totalAllocatedMemMb = 0;
        $totalAllocatedDiskMb = 0;
        $nodeCount = 0;
        $maintenanceNodes = 0;
        $totalNodeMemMb = 0;
        $totalNodeDiskMb = 0;
        $userCount = 0;
        $adminCount = 0;
        $dbHostCount = 0;
        $locationCount = 0;
        $nodesList = collect();
        $recentServers = collect();
    }

    $ramAllocGb = round($totalAllocatedMemMb / 1024, 1);
    $ramCapGb = round($totalNodeMemMb / 1024, 1);
    $ramPct = $totalNodeMemMb > 0 ? min(100, round(($totalAllocatedMemMb / $totalNodeMemMb) * 100)) : 0;
    $diskAllocGb = round($totalAllocatedDiskMb / 1024, 1);
    $diskCapGb = round($totalNodeDiskMb / 1024, 1);
@endphp

@section('content-header')
    <div class="adm-hero">
        <div>
            <h1 class="adm-hero-title">Admin Command Center</h1>
            <div class="adm-hero-sub">Real-time fleet capacity, provisioned servers, nodes, and panel operations.</div>
        </div>
        <div class="adm-hero-actions">
            <a href="{{ route('admin.servers.new') }}" class="btn btn-primary btn-sm">
                <i class="fa fa-plus" style="margin-right: 6px;"></i> New Server
            </a>
            <a href="{{ route('admin.nodes') }}" class="btn btn-default btn-sm">
                <i class="fa fa-sitemap" style="margin-right: 6px;"></i> Nodes
            </a>
            <a href="{{ route('index') }}" class="btn btn-default btn-sm">
                <i class="fa fa-exchange" style="margin-right: 6px;"></i> Client Panel
            </a>
        </div>
    </div>
@endsection

@section('content')
    {{-- 1. 4-CARD REAL OPERATOR KPI STRIP --}}
    <div class="adm-kpi-strip">
        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Provisioned Servers</span>
                <span class="label label-success">{{ $activeServers }} Active</span>
            </div>
            <div class="adm-kpi-val">{{ number_format($serverCount) }}</div>
            <div class="adm-kpi-sub">
                <span>{{ $suspendedServers }} suspended</span>
                <span>&middot;</span>
                <span>{{ $installingServers }} installing</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Cluster Nodes</span>
                @if($maintenanceNodes > 0)
                    <span class="label label-warning">{{ $maintenanceNodes }} Maint</span>
                @else
                    <span class="label label-success">Healthy</span>
                @endif
            </div>
            <div class="adm-kpi-val is-mint">{{ $nodeCount - $maintenanceNodes }}<span class="adm-kpi-unit">/ {{ $nodeCount }}</span></div>
            <div class="adm-kpi-sub">
                <span>{{ $locationCount }} {{ \Illuminate\Support\Str::plural('location', $locationCount) }}</span>
                <span>&middot;</span>
                <span>{{ $dbHostCount }} DB {{ \Illuminate\Support\Str::plural('host', $dbHostCount) }}</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Allocated RAM</span>
                <span class="label label-default">{{ $ramPct }}%</span>
            </div>
            <div class="adm-kpi-val">{{ $ramAllocGb }}<span class="adm-kpi-unit">GB</span></div>
            <div class="adm-kpi-sub">
                <span>of {{ $ramCapGb }} GB node pool</span>
                <span>&middot;</span>
                <span>{{ $diskAllocGb }} GB disk</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Registered Users</span>
                <span class="label label-primary">{{ $adminCount }} Root</span>
            </div>
            <div class="adm-kpi-val">{{ number_format($userCount) }}</div>
            <div class="adm-kpi-sub">
                <span>{{ max(0, $userCount - $adminCount) }} client accounts</span>
            </div>
        </div>
    </div>

    {{-- 2. QUICK ADMIN SHORTCUTS --}}
    <div class="adm-quick-grid">
        <a href="{{ route('admin.servers') }}" class="adm-quick-tile">
            <span class="adm-quick-icon"><i class="fa fa-server"></i></span>
            <div>
                <div class="adm-quick-title">Servers</div>
                <div class="adm-quick-sub">{{ $serverCount }} instances</div>
            </div>
        </a>
        <a href="{{ route('admin.nodes') }}" class="adm-quick-tile">
            <span class="adm-quick-icon"><i class="fa fa-sitemap"></i></span>
            <div>
                <div class="adm-quick-title">Nodes</div>
                <div class="adm-quick-sub">{{ $nodeCount }} hypervisors</div>
            </div>
        </a>
        <a href="{{ route('admin.users') }}" class="adm-quick-tile">
            <span class="adm-quick-icon"><i class="fa fa-users"></i></span>
            <div>
                <div class="adm-quick-title">Users</div>
                <div class="adm-quick-sub">{{ $userCount }} accounts</div>
            </div>
        </a>
        <a href="{{ route('admin.lunar-shield') }}" class="adm-quick-tile">
            <span class="adm-quick-icon"><i class="fa fa-shield"></i></span>
            <div>
                <div class="adm-quick-title">Lunar Shield</div>
                <div class="adm-quick-sub">XDP &amp; mesh</div>
            </div>
        </a>
        <a href="{{ route('admin.settings') }}" class="adm-quick-tile">
            <span class="adm-quick-icon"><i class="fa fa-sliders"></i></span>
            <div>
                <div class="adm-quick-title">Settings</div>
                <div class="adm-quick-sub">Core &amp; security</div>
            </div>
        </a>
    </div>

    {{-- 3. NODE CAPACITY TABLE (Real DB Sums) --}}
    <div class="box">
        <div class="box-header">
            <h3 class="box-title">
                Node Capacity Overview
                <span class="lunar-topbar-pill">{{ $nodeCount }} {{ \Illuminate\Support\Str::plural('Node', $nodeCount) }}</span>
            </h3>
            <div class="box-tools">
                <a href="{{ route('admin.nodes.new') }}" class="btn btn-default btn-xs">
                    <i class="fa fa-plus" style="margin-right: 4px;"></i> Provision Node
                </a>
                <a href="{{ route('admin.nodes') }}" class="btn btn-default btn-xs">Manage All &rarr;</a>
            </div>
        </div>
        <div class="box-body no-padding table-responsive">
            <table class="table table-hover">
                <thead>
                    <tr>
                        <th>Node</th>
                        <th>Location</th>
                        <th>Status</th>
                        <th>Memory Pool</th>
                        <th>Disk Pool</th>
                        <th class="text-center">Servers</th>
                        <th class="text-right">Action</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($nodesList as $node)
                        @php
                            $usedMem = (int) ($node->allocated_memory ?? 0);
                            $capMem = (int) $node->memory;
                            $memPct = $capMem > 0 ? min(100, round(($usedMem / $capMem) * 100)) : 0;
                            $memClass = $memPct >= 90 ? 'danger' : ($memPct >= 75 ? 'warn' : '');

                            $usedDisk = (int) ($node->allocated_disk ?? 0);
                            $capDisk = (int) $node->disk;
                            $diskPct = $capDisk > 0 ? min(100, round(($usedDisk / $capDisk) * 100)) : 0;
                            $diskClass = $diskPct >= 90 ? 'danger' : ($diskPct >= 75 ? 'warn' : '');
                        @endphp
                        <tr>
                            <td>
                                <a href="{{ route('admin.nodes.view', $node->id) }}" style="font-size: 13.5px;">{{ $node->name }}</a>
                                <div class="font-mono" style="font-size: 11px; color: var(--adm-text-muted);">{{ $node->fqdn }}:{{ $node->daemonListen }}</div>
                            </td>
                            <td>
                                <span class="label label-default">{{ $node->location->short ?? '—' }}</span>
                            </td>
                            <td>
                                @if($node->maintenance_mode)
                                    <span class="adm-status-pill warn"><span class="adm-dot"></span> Maintenance</span>
                                @else
                                    <span class="adm-status-pill ok"><span class="adm-dot"></span> Online</span>
                                @endif
                            </td>
                            <td>
                                <div class="font-mono" style="font-size: 11.5px; color: var(--adm-text);">
                                    {{ round($usedMem / 1024, 1) }} / {{ round($capMem / 1024, 1) }} GB
                                    <span style="color: var(--adm-text-muted);">({{ $memPct }}%)</span>
                                </div>
                                <div class="adm-bar-track">
                                    <div class="adm-bar-fill {{ $memClass }}" style="width: {{ $memPct }}%;"></div>
                                </div>
                            </td>
                            <td>
                                <div class="font-mono" style="font-size: 11.5px; color: var(--adm-text);">
                                    {{ round($usedDisk / 1024, 1) }} / {{ round($capDisk / 1024, 1) }} GB
                                    <span style="color: var(--adm-text-muted);">({{ $diskPct }}%)</span>
                                </div>
                                <div class="adm-bar-track">
                                    <div class="adm-bar-fill {{ $diskClass }}" style="width: {{ $diskPct }}%;"></div>
                                </div>
                            </td>
                            <td class="text-center font-mono" style="color: var(--adm-text); font-weight: 700;">
                                {{ $node->servers_count }}
                            </td>
                            <td class="text-right">
                                <a href="{{ route('admin.nodes.view', $node->id) }}" class="btn btn-default btn-xs">Inspect &rarr;</a>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="7" class="text-center" style="padding: 28px; color: var(--adm-text-muted);">
                                No nodes provisioned yet. <a href="{{ route('admin.nodes.new') }}">Create your first node &rarr;</a>
                            </td>
                        </tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>

    {{-- 4. LOWER SPLIT: RECENT SERVERS + SYSTEM ENVIRONMENT --}}
    <div class="row">
        <div class="col-md-7 col-xs-12">
            <div class="box">
                <div class="box-header">
                    <h3 class="box-title">Recent Servers</h3>
                    <div class="box-tools">
                        <a href="{{ route('admin.servers') }}" class="btn btn-default btn-xs">View All &rarr;</a>
                    </div>
                </div>
                <div class="box-body no-padding table-responsive">
                    <table class="table table-hover">
                        <thead>
                            <tr>
                                <th>Server</th>
                                <th>Owner</th>
                                <th>Node</th>
                                <th>Status</th>
                                <th class="text-right">Specs</th>
                            </tr>
                        </thead>
                        <tbody>
                            @forelse ($recentServers as $srv)
                                <tr>
                                    <td>
                                        <a href="{{ route('admin.servers.view', $srv->id) }}">{{ $srv->name }}</a>
                                        <div class="font-mono" style="font-size: 10.5px; color: var(--adm-text-muted);">{{ $srv->uuidShort }}</div>
                                    </td>
                                    <td style="font-size: 12.5px;">{{ $srv->user->username ?? '—' }}</td>
                                    <td><span class="label label-default">{{ $srv->node->name ?? '—' }}</span></td>
                                    <td>
                                        @if($srv->status === 'suspended')
                                            <span class="adm-status-pill danger"><span class="adm-dot"></span> Suspended</span>
                                        @elseif($srv->status === 'installing')
                                            <span class="adm-status-pill warn"><span class="adm-dot"></span> Installing</span>
                                        @else
                                            <span class="adm-status-pill ok"><span class="adm-dot"></span> Active</span>
                                        @endif
                                    </td>
                                    <td class="text-right font-mono" style="font-size: 11px; color: var(--adm-text-muted);">
                                        {{ round($srv->memory / 1024, 1) }}G RAM &middot; {{ round($srv->disk / 1024, 1) }}G
                                    </td>
                                </tr>
                            @empty
                                <tr>
                                    <td colspan="5" class="text-center" style="padding: 24px; color: var(--adm-text-muted);">No servers provisioned yet.</td>
                                </tr>
                            @endforelse
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <div class="col-md-5 col-xs-12">
            <div class="box">
                <div class="box-header">
                    <h3 class="box-title">System &amp; Environment</h3>
                    <span class="label label-info">{{ strtoupper(config('app.env', 'production')) }}</span>
                </div>
                <div class="box-body">
                    <div class="adm-env-row">
                        <span class="adm-env-k">Panel Version</span>
                        <span class="adm-env-v"><code>v{{ config('app.version') }}</code></span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">PHP Runtime</span>
                        <span class="adm-env-v"><code>PHP {{ phpversion() }}</code></span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">Laravel Core</span>
                        <span class="adm-env-v"><code>{{ app()->version() }}</code></span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">2-Factor Auth Policy</span>
                        <span class="adm-env-v">
                            @php $twoFa = config('pterodactyl.auth.2fa_required'); @endphp
                            @if($twoFa == 2)
                                <span class="label label-danger">Mandatory (All)</span>
                            @elseif($twoFa == 1)
                                <span class="label label-warning">Admin Only</span>
                            @else
                                <span class="label label-default">Optional</span>
                            @endif
                        </span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">Kernel Memory (KSM)</span>
                        <span class="adm-env-v"><a href="{{ route('admin.ksm') }}" class="label label-success">Configure &rarr;</a></span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">Server Timezone</span>
                        <span class="adm-env-v">{{ config('app.timezone') }}</span>
                    </div>
                    <div class="adm-env-row">
                        <span class="adm-env-k">Total Pool Capacity</span>
                        <span class="adm-env-v">{{ $ramCapGb }} GB RAM &middot; {{ $diskCapGb }} GB Disk</span>
                    </div>
                </div>
                <div class="box-footer">
                    <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                        <a href="{{ route('admin.nests') }}" class="btn btn-default btn-xs">Nests &amp; Eggs</a>
                        <a href="{{ route('admin.databases') }}" class="btn btn-default btn-xs">Databases</a>
                        <a href="{{ route('admin.locations') }}" class="btn btn-default btn-xs">Locations</a>
                        <a href="{{ route('admin.api.index') }}" class="btn btn-default btn-xs">API Keys</a>
                        <a href="{{ route('admin.roles') }}" class="btn btn-default btn-xs">Staff Roles</a>
                    </div>
                </div>
            </div>
        </div>
    </div>
@endsection
