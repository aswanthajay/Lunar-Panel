@extends('layouts.admin')

@section('title')
    Server Fleet
@endsection

@section('content-header')
    <h1>Server Fleet<small>All provisioned gaming instances across compute nodes.</small></h1>
    <ol class="breadcrumb">
        <li><a href="{{ route('admin.index') }}">Admin</a></li>
        <li class="active">Servers</li>
    </ol>
@endsection

@section('content')
<div class="row">
    <div class="col-xs-12">
        <div class="box box-primary">
            <div class="box-header with-border">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <h3 class="box-title">Server Fleet Roster</h3>
                    <span class="lunar-topbar-pill" style="font-size: 9px; padding: 1px 6px;">{{ $servers->total() }} Total</span>
                </div>
                <div class="box-tools search01" style="display: flex; align-items: center; gap: 8px;">
                    <form action="{{ route('admin.servers') }}" method="GET" style="margin: 0;">
                        @if(!empty($currentNodeId))
                            <input type="hidden" name="node_id" value="{{ $currentNodeId }}">
                        @endif
                        @if(!empty($currentExpiryStatus))
                            <input type="hidden" name="expiry_status" value="{{ $currentExpiryStatus }}">
                        @endif
                        @if(!empty($sortBy) && $sortBy !== 'id')
                            <input type="hidden" name="sort_by" value="{{ $sortBy }}">
                            <input type="hidden" name="sort_dir" value="{{ $sortDir }}">
                        @endif
                        @if(!empty($perPage) && (int) $perPage !== 25)
                            <input type="hidden" name="per_page" value="{{ $perPage }}">
                        @endif
                        <div class="input-group input-group-sm" style="width: 220px;">
                            <input type="text" name="filter[*]" class="form-control" value="{{ request()->input()['filter']['*'] ?? '' }}" placeholder="Search by name, uuid, owner...">
                            <span class="input-group-btn">
                                <button type="submit" class="btn btn-default btn-sm"><i class="fa fa-search"></i></button>
                            </span>
                        </div>
                    </form>
                    <a href="{{ route('admin.servers.new') }}" class="btn btn-sm btn-primary" style="white-space: nowrap;">
                        <i class="fa fa-plus" style="font-size: 10px; margin-right: 4px;"></i> Create Server
                    </a>
                </div>
            </div>
            @php
                $sortUrl = function (string $field, string $defaultDir = 'desc') use ($sortBy, $sortDir) {
                    $nextDir = ($sortBy === $field) ? ($sortDir === 'desc' ? 'asc' : 'desc') : $defaultDir;
                    return route('admin.servers', array_merge(request()->except('page'), [
                        'sort_by' => $field,
                        'sort_dir' => $nextDir,
                    ]));
                };
                $sortIcon = function (string $field) use ($sortBy, $sortDir) {
                    if ($sortBy !== $field) return 'fa-sort text-muted';
                    return $sortDir === 'desc' ? 'fa-sort-desc text-success' : 'fa-sort-asc text-success';
                };
            @endphp
            {{-- Node Filter Bar --}}
            @if(isset($nodes) && $nodes->count() > 0)
            <div style="padding: 8px 16px; background: #08080A; border-bottom: 1px solid #1C1C20; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span style="font-size: 10px; font-weight: 600; color: #71717A; text-transform: uppercase; font-family: var(--font-mono); margin-right: 4px;">Node:</span>
                <a href="{{ route('admin.servers', request()->except('node_id', 'page')) }}"
                   class="btn btn-xs {{ empty($currentNodeId) ? 'btn-primary' : 'btn-default' }}"
                   style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                    All Nodes
                </a>
                @foreach($nodes as $nodeItem)
                    <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['node_id' => $nodeItem->id])) }}"
                       class="btn btn-xs {{ (int) ($currentNodeId ?? 0) === (int) $nodeItem->id ? 'btn-primary' : 'btn-default' }}"
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-sitemap" style="margin-right: 4px; opacity: 0.75;"></i>{{ $nodeItem->name }}
                        <span style="opacity: 0.65; margin-left: 3px;">({{ $nodeItem->servers_count }})</span>
                    </a>
                @endforeach
            </div>
            @endif

            {{-- Resource & Expiry Sort Bar --}}
            <div style="padding: 8px 16px; background: #09090B; border-bottom: 1px solid #1C1C20; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <span style="font-size: 10px; font-weight: 600; color: #71717A; text-transform: uppercase; font-family: var(--font-mono); margin-right: 4px;">Sort By:</span>
                    <a href="{{ $sortUrl('disk', 'desc') }}" class="btn btn-xs {{ $sortBy === 'disk' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-hdd-o" style="margin-right: 4px;"></i>Storage <i class="fa {{ $sortIcon('disk') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('memory', 'desc') }}" class="btn btn-xs {{ $sortBy === 'memory' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-microchip" style="margin-right: 4px;"></i>RAM <i class="fa {{ $sortIcon('memory') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('cpu', 'desc') }}" class="btn btn-xs {{ $sortBy === 'cpu' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-bolt" style="margin-right: 4px;"></i>CPU <i class="fa {{ $sortIcon('cpu') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('expires_at', 'asc') }}" class="btn btn-xs {{ $sortBy === 'expires_at' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-calendar" style="margin-right: 4px;"></i>Expiry Date <i class="fa {{ $sortIcon('expires_at') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('node', 'asc') }}" class="btn btn-xs {{ $sortBy === 'node' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        Node <i class="fa {{ $sortIcon('node') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('name', 'asc') }}" class="btn btn-xs {{ $sortBy === 'name' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        Name <i class="fa {{ $sortIcon('name') }}" style="margin-left: 3px;"></i>
                    </a>
                    <a href="{{ $sortUrl('status', 'asc') }}" class="btn btn-xs {{ $sortBy === 'status' ? 'btn-primary' : 'btn-default' }}" style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        Status <i class="fa {{ $sortIcon('status') }}" style="margin-left: 3px;"></i>
                    </a>
                </div>
                <div style="display: flex; align-items: center; gap: 6px;">
                    <span style="font-size: 10px; font-weight: 600; color: #71717A; text-transform: uppercase; font-family: var(--font-mono);">Show:</span>
                    @foreach([25, 50, 100, 200] as $pp)
                        <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['per_page' => $pp])) }}"
                           class="btn btn-xs {{ (int) ($perPage ?? 25) === $pp ? 'btn-primary' : 'btn-default' }}"
                           style="border-radius: 6px; padding: 2px 7px; font-size: 11px; font-family: var(--font-mono);">
                            {{ $pp }}
                        </a>
                    @endforeach
                </div>
            </div>

            <div style="padding: 10px 16px; background: #0A0A0C; border-bottom: 1px solid #1C1C20; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <span style="font-size: 10px; font-weight: 600; color: #71717A; text-transform: uppercase; font-family: var(--font-mono); margin-right: 4px;">Fleet Expiry Filter:</span>
                    <a href="{{ route('admin.servers', array_merge(request()->except('expiry_status', 'page'), [])) }}" 
                       class="btn btn-xs {{ empty($currentExpiryStatus) ? 'btn-primary' : 'btn-default' }}" 
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        All Servers
                    </a>
                    <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['expiry_status' => 'expiring_soon'])) }}" 
                       class="btn btn-xs {{ $currentExpiryStatus === 'expiring_soon' ? 'btn-warning' : 'btn-default' }}" 
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-clock-o" style="margin-right: 4px;"></i> Expiring Soon (≤ 7 Days)
                    </a>
                    <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['expiry_status' => 'expired'])) }}" 
                       class="btn btn-xs {{ $currentExpiryStatus === 'expired' ? 'btn-danger' : 'btn-default' }}" 
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-exclamation-triangle" style="margin-right: 4px;"></i> Expired
                    </a>
                    <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['expiry_status' => 'suspended'])) }}" 
                       class="btn btn-xs {{ $currentExpiryStatus === 'suspended' ? 'btn-danger' : 'btn-default' }}" 
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-ban" style="margin-right: 4px;"></i> Suspended
                    </a>
                    <a href="{{ route('admin.servers', array_merge(request()->except('page'), ['expiry_status' => 'permanent'])) }}" 
                       class="btn btn-xs {{ $currentExpiryStatus === 'permanent' ? 'btn-info' : 'btn-default' }}" 
                       style="border-radius: 6px; padding: 2px 9px; font-size: 11px;">
                        <i class="fa fa-infinity" style="margin-right: 4px;"></i> Permanent
                    </a>
                </div>
                {{-- Bulk Operations Toolbar (Admin Efficiency) --}}
                <form id="bulkServerActionForm" action="{{ route('admin.servers.bulk-action') }}" method="POST" style="margin: 0; display: none; align-items: center; gap: 6px; flex-wrap: wrap;">
                    {!! csrf_field() !!}
                    <div id="bulkSelectedIdsContainer"></div>
                    <span id="bulkSelectedCount" class="label label-info" style="font-size: 11px; padding: 4px 8px;">0 selected</span>
                    <button type="submit" name="action" value="extend_7" class="btn btn-xs btn-default">+7 Days</button>
                    <button type="submit" name="action" value="extend_30" class="btn btn-xs btn-success">+30 Days</button>
                    <button type="submit" name="action" value="extend_90" class="btn btn-xs btn-default">+90 Days</button>
                    <button type="submit" name="action" value="unsuspend" class="btn btn-xs btn-info">Unsuspend</button>
                    <button type="submit" name="action" value="suspend" class="btn btn-xs btn-danger" onclick="return confirm('Suspend all selected servers?');">Suspend</button>
                </form>
            </div>
            <div class="box-body table-responsive no-padding">
                <table class="table table-hover">
                    <thead>
                        <tr>
                            <th style="padding-left: 16px; width: 32px;">
                                <input type="checkbox" id="selectAllServers" title="Select all servers on page" style="cursor: pointer;">
                            </th>
                            <th><a href="{{ $sortUrl('name', 'asc') }}" style="color: inherit; text-decoration: none;">Server Name <i class="fa {{ $sortIcon('name') }}"></i></a></th>
                            <th>Identifier</th>
                            <th>Owner</th>
                            <th><a href="{{ $sortUrl('node', 'asc') }}" style="color: inherit; text-decoration: none;">Node <i class="fa {{ $sortIcon('node') }}"></i></a></th>
                            <th><a href="{{ $sortUrl('disk', 'desc') }}" style="color: inherit; text-decoration: none;">Storage <i class="fa {{ $sortIcon('disk') }}"></i></a></th>
                            <th><a href="{{ $sortUrl('memory', 'desc') }}" style="color: inherit; text-decoration: none;">RAM <i class="fa {{ $sortIcon('memory') }}"></i></a></th>
                            <th><a href="{{ $sortUrl('cpu', 'desc') }}" style="color: inherit; text-decoration: none;">CPU <i class="fa {{ $sortIcon('cpu') }}"></i></a></th>
                            <th>Connection</th>
                            <th><a href="{{ $sortUrl('expires_at', 'asc') }}" style="color: inherit; text-decoration: none;">Expiration <i class="fa {{ $sortIcon('expires_at') }}"></i></a></th>
                            <th class="text-center"><a href="{{ $sortUrl('status', 'asc') }}" style="color: inherit; text-decoration: none;">Status <i class="fa {{ $sortIcon('status') }}"></i></a></th>
                            <th class="text-right" style="padding-right: 20px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($servers as $server)
                            <tr data-server="{{ $server->uuidShort }}">
                                <td style="padding-left: 16px;">
                                    <input type="checkbox" class="server-row-checkbox" value="{{ $server->id }}" style="cursor: pointer;">
                                </td>
                                <td>
                                    <div style="display: flex; align-items: center; gap: 10px;">
                                        <div style="width: 28px; height: 28px; border-radius: 6px; background: #121214; border: 1px solid #222226; display: flex; align-items: center; justify-content: center; color: #A0A0A0; flex-shrink: 0;">
                                            <i class="fa fa-server" style="font-size: 11px;"></i>
                                        </div>
                                        <div>
                                            <a href="{{ route('admin.servers.view', $server->id) }}" style="color: #FFFFFF; font-weight: 500; font-size: 13px;">
                                                {{ $server->name }}
                                            </a>
                                            <div style="font-size: 10px; color: #71717A; font-family: var(--font-mono); margin-top: 1px;">
                                                {{ $server->memory > 0 ? round($server->memory / 1024, 1) . 'GB RAM' : '∞ RAM' }} &bull; {{ $server->cpu > 0 ? $server->cpu . '% CPU' : '∞ CPU' }}@if(!is_null($server->billing_amount)) &bull; ₹{{ number_format((int) $server->billing_amount) }}@endif
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                <td>
                                    <code title="{{ $server->uuid }}" style="font-size: 10px; cursor: help;">{{ substr($server->uuid, 0, 8) }}...{{ substr($server->uuid, -4) }}</code>
                                </td>
                                <td>
                                    <a href="{{ route('admin.users.view', $server->user->id) }}" style="display: inline-flex; align-items: center; color: #D4D4D4; text-decoration: none;">
                                        <span class="votion-avatar-sm">{{ strtoupper(substr($server->user->username ?? 'U', 0, 2)) }}</span>
                                        <span style="font-size: 12px;">{{ $server->user->username }}</span>
                                    </a>
                                </td>
                                <td>
                                    <a href="{{ route('admin.nodes.view', $server->node->id) }}" style="color: #A0A0A0; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
                                        <i class="fa fa-sitemap" style="font-size: 10px; color: #71717A;"></i>
                                        <span>{{ $server->node->name }}</span>
                                    </a>
                                </td>
                                <td>
                                    <span style="font-family: var(--font-mono); font-size: 12px; color: #E4E4E7; font-weight: 500;">
                                        {{ $server->disk > 0 ? ($server->disk >= 1024 ? round($server->disk / 1024, 1) . ' GB' : $server->disk . ' MB') : '∞' }}
                                    </span>
                                </td>
                                <td>
                                    <span style="font-family: var(--font-mono); font-size: 12px; color: #D4D4D8;">
                                        {{ $server->memory > 0 ? ($server->memory >= 1024 ? round($server->memory / 1024, 1) . ' GB' : $server->memory . ' MB') : '∞' }}
                                    </span>
                                </td>
                                <td>
                                    <span style="font-family: var(--font-mono); font-size: 12px; color: #D4D4D8;">
                                        {{ $server->cpu > 0 ? $server->cpu . '%' : '∞' }}
                                    </span>
                                </td>
                                <td>
                                    <code style="font-size: 11px; background-color: #060608; border-color: #1A1A1E; color: #B0B0B0;">
                                        {{ $server->allocation->alias }}:{{ $server->allocation->port }}
                                    </code>
                                </td>
                                <td>
                                    @if(is_null($server->expires_at))
                                        <span class="label" style="background: #18181B; border: 1px solid #27272A; color: #A1A1AA; font-family: var(--font-mono); font-size: 10px; font-weight: normal; padding: 2px 6px; border-radius: 4px;">
                                            Permanent
                                        </span>
                                    @else
                                        @php
                                            $expDate = \Carbon\Carbon::parse($server->expires_at);
                                            $isPast = $expDate->isPast();
                                            $diffDays = (int) ceil(now()->diffInDays($expDate, false));
                                        @endphp
                                        @if($isPast)
                                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                                <span class="label" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #F87171; font-family: var(--font-mono); font-size: 10px; font-weight: 500; padding: 2px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; width: fit-content;">
                                                    <i class="fa fa-exclamation-circle" style="font-size: 9px;"></i> Expired
                                                </span>
                                                <span style="font-size: 10px; color: #71717A; font-family: var(--font-mono);">
                                                    {{ $expDate->format('M d, Y') }}
                                                </span>
                                            </div>
                                        @elseif($diffDays <= 3)
                                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                                <span class="label" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #F87171; font-family: var(--font-mono); font-size: 10px; font-weight: 500; padding: 2px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; width: fit-content;">
                                                    <i class="fa fa-clock-o" style="font-size: 9px;"></i> {{ $diffDays <= 0 ? 'Today' : $diffDays . 'd left' }}
                                                </span>
                                                <span style="font-size: 10px; color: #71717A; font-family: var(--font-mono);">
                                                    {{ $expDate->format('M d, Y') }}
                                                </span>
                                            </div>
                                        @elseif($diffDays <= 7)
                                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                                <span class="label" style="background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); color: #FBBF24; font-family: var(--font-mono); font-size: 10px; font-weight: 500; padding: 2px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; width: fit-content;">
                                                    <i class="fa fa-clock-o" style="font-size: 9px;"></i> {{ $diffDays }}d left
                                                </span>
                                                <span style="font-size: 10px; color: #71717A; font-family: var(--font-mono);">
                                                    {{ $expDate->format('M d, Y') }}
                                                </span>
                                            </div>
                                        @else
                                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                                <span class="label" style="background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.3); color: #34D399; font-family: var(--font-mono); font-size: 10px; font-weight: 500; padding: 2px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; width: fit-content;">
                                                    {{ $diffDays }}d left
                                                </span>
                                                <span style="font-size: 10px; color: #71717A; font-family: var(--font-mono);">
                                                    {{ $expDate->format('M d, Y') }}
                                                </span>
                                            </div>
                                        @endif
                                    @endif
                                </td>
                                <td class="text-center">
                                    @if($server->isSuspended())
                                        <span class="status-pill status-suspended">
                                            <span class="status-pill-dot"></span>
                                            <span>Suspended</span>
                                        </span>
                                    @elseif(! $server->isInstalled())
                                        <span class="status-pill status-installing">
                                            <span class="status-pill-dot"></span>
                                            <span>Installing</span>
                                        </span>
                                    @else
                                        <span class="status-pill status-active">
                                            <span class="status-pill-dot"></span>
                                            <span>Active</span>
                                        </span>
                                    @endif
                                </td>
                                <td class="text-right" style="padding-right: 20px;">
                                    <div style="display: inline-flex; align-items: center; gap: 4px;">
                                        <form action="{{ route('admin.servers.quick-suspend', $server->id) }}" method="POST" style="margin: 0; display: inline;">
                                            {!! csrf_field() !!}
                                            <button type="submit"
                                                class="btn btn-xs {{ $server->isSuspended() ? 'btn-success' : 'btn-warning' }}"
                                                data-toggle="tooltip"
                                                data-placement="top"
                                                title="{{ $server->isSuspended() ? 'Quick Unsuspend Server' : 'Quick Suspend Server' }}">
                                                <i class="fa {{ $server->isSuspended() ? 'fa-play' : 'fa-pause' }}"></i>
                                            </button>
                                        </form>
                                        <a class="btn btn-xs btn-default" href="{{ route('admin.servers.view', $server->id) }}" data-toggle="tooltip" data-placement="top" title="Configure Server in Admin">
                                            <i class="fa fa-cog"></i>
                                        </a>
                                        <a class="btn btn-xs btn-default" href="/server/{{ $server->uuidShort }}" target="_blank" data-toggle="tooltip" data-placement="top" title="Open Console in Client Area">
                                            <i class="fa fa-terminal"></i>
                                        </a>
                                    </div>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="12" style="text-align: center; padding: 48px 16px;">
                                    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;">
                                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#4B5563" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                                            <rect x="2" y="2" width="20" height="8" rx="2" ry="2"></rect>
                                            <rect x="2" y="14" width="20" height="8" rx="2" ry="2"></rect>
                                            <line x1="6" y1="6" x2="6.01" y2="6"></line>
                                            <line x1="6" y1="18" x2="6.01" y2="18"></line>
                                        </svg>
                                        <p style="font-size: 13px; color: #FFFFFF; margin: 0; font-weight: 500;">No servers found</p>
                                        <p style="font-size: 11px; color: #71717A; margin: 0;">No server instances match the current query or filter criteria.</p>
                                    </div>
                                </td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
            <div class="box-footer with-border">
                <div class="col-sm-6 text-left" style="line-height: 32px; padding-left: 0;">
                    <small class="text-muted font-mono" style="font-size: 11px;">
                        Showing {{ $servers->firstItem() ?? 0 }} to {{ $servers->lastItem() ?? 0 }} of {{ $servers->total() }} servers ({{ $perPage ?? 25 }} per page)
                    </small>
                </div>
                <div class="col-sm-6 text-right" style="padding-right: 0;">
                    @if($servers->hasPages())
                        {!! $servers->appends(Request::query())->render() !!}
                    @endif
                </div>
            </div>
        </div>
    </div>
</div>
@endsection

@section('footer-scripts')
    @parent
    <script>
        $('.console-popout').on('click', function (event) {
            event.preventDefault();
            window.open($(this).attr('href'), 'Pterodactyl Console', 'width=800,height=400');
        });

        function syncBulkBar() {
            var checked = $('.server-row-checkbox:checked');
            var count = checked.length;
            var $form = $('#bulkServerActionForm');
            var $container = $('#bulkSelectedIdsContainer');
            $container.empty();
            checked.each(function () {
                $container.append('<input type="hidden" name="server_ids[]" value="' + $(this).val() + '">');
            });
            $('#bulkSelectedCount').text(count + ' selected');
            $form.css('display', count > 0 ? 'flex' : 'none');
        }

        $('#selectAllServers').on('change', function () {
            $('.server-row-checkbox').prop('checked', $(this).is(':checked'));
            syncBulkBar();
        });

        $(document).on('change', '.server-row-checkbox', syncBulkBar);
    </script>
@endsection