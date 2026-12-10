@extends('layouts.admin')

@section('title')
    New Server
@endsection

@section('content-header')
    <h1>Create Server<small>Add a new server to the panel.</small></h1>
    <ol class="breadcrumb">
        <li><a href="{{ route('admin.index') }}">Admin</a></li>
        <li><a href="{{ route('admin.servers') }}">Servers</a></li>
        <li class="active">Create Server</li>
    </ol>
@endsection

@section('content')
<style>
    .votion-preset-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
        gap: 10px;
    }
    .votion-preset-card {
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid #232329;
        border-radius: 8px;
        padding: 12px;
        text-align: left;
        cursor: pointer;
        transition: all 0.16s ease;
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .votion-preset-card:hover {
        border-color: #10B981;
        background: rgba(16, 185, 129, 0.06);
        transform: translateY(-1px);
    }
    .votion-preset-card.is-active {
        border-color: #10B981;
        background: rgba(16, 185, 129, 0.14);
        box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.4);
    }
    .votion-preset-title {
        font-size: 13px;
        font-weight: 700;
        color: #FFFFFF;
    }
    .votion-preset-meta {
        font-size: 11px;
        font-family: var(--font-mono);
        color: #9CA3AF;
    }
    .votion-preset-price {
        font-size: 11px;
        font-family: var(--font-mono);
        color: #34D399;
        font-weight: 600;
        margin-top: 2px;
    }
    .votion-inline-port-box {
        margin-top: 10px;
        padding: 14px 16px;
        background: rgba(16, 185, 129, 0.05);
        border: 1px dashed rgba(16, 185, 129, 0.35);
        border-radius: 8px;
    }
    @media (max-width: 767px) {
        .votion-preset-grid {
            grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
        }
        .set-expiry-btn {
            min-width: 92px;
        }
        #quickAllocIp, #quickAllocPorts, #quickAllocAlias, #btnAutoFindPort, #btnQuickAddAllocation {
            min-height: 38px;
        }
    }
</style>

<form id="createServerForm" action="{{ route('admin.servers.new') }}" method="POST">
    {{-- 1-Click Game Server Express Builder --}}
    <div class="row">
        <div class="col-xs-12">
            <div class="box box-success">
                <div class="box-header with-border" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
                    <div>
                        <h3 class="box-title"><i class="fa fa-bolt text-green"></i> 1-Click Game Server Express Setup</h3>
                        <span class="small text-muted" style="margin-left:8px;">Click any preset to auto-fill Nest, Egg, RAM, CPU, Disk, Game Type, Node, Port &amp; Billing</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span id="expressReadyStatus"></span>
                        <button type="button" id="btnExpressLaunch" class="btn btn-success btn-sm" style="font-weight:600;">
                            <i class="fa fa-bolt"></i> 1-Click Create Server
                        </button>
                    </div>
                </div>
                <div class="box-body">
                    <div class="votion-preset-grid">
                        <button type="button" class="votion-preset-card" data-preset="paper_4gb">
                            <span class="votion-preset-title"><i class="fa fa-cube text-green"></i> PaperMC 4GB</span>
                            <span class="votion-preset-meta">4 GB RAM &bull; 200% CPU &bull; 20 GB</span>
                            <span class="votion-preset-price">₹499 / 30d &bull; Auto Port</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="mc_starter">
                            <span class="votion-preset-title"><i class="fa fa-cubes text-aqua"></i> MC Starter 2GB</span>
                            <span class="votion-preset-meta">2 GB RAM &bull; 100% CPU &bull; 10 GB</span>
                            <span class="votion-preset-price">₹249 / 30d &bull; Auto Port</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="mc_modded">
                            <span class="votion-preset-title"><i class="fa fa-fire text-yellow"></i> Modded SMP 8GB</span>
                            <span class="votion-preset-meta">8 GB RAM &bull; 400% CPU &bull; 40 GB</span>
                            <span class="votion-preset-price">₹899 / 30d &bull; Auto Port</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="bedrock_2gb">
                            <span class="votion-preset-title"><i class="fa fa-gamepad text-purple"></i> Bedrock / Geyser</span>
                            <span class="votion-preset-meta">2 GB RAM &bull; 150% CPU &bull; 10 GB</span>
                            <span class="votion-preset-price">₹299 / 30d &bull; UDP 19132</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="fivem_8gb">
                            <span class="votion-preset-title"><i class="fa fa-car text-red"></i> FiveM GTA V RP</span>
                            <span class="votion-preset-meta">8 GB RAM &bull; 400% CPU &bull; 40 GB</span>
                            <span class="votion-preset-price">₹999 / 30d &bull; 30120</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="samp_1gb">
                            <span class="votion-preset-title"><i class="fa fa-flag text-yellow"></i> SA-MP / Open.MP</span>
                            <span class="votion-preset-meta">1 GB RAM &bull; 100% CPU &bull; 5 GB</span>
                            <span class="votion-preset-price">₹149 / 30d &bull; 7777</span>
                        </button>
                        <button type="button" class="votion-preset-card" data-preset="discord_bot">
                            <span class="votion-preset-title"><i class="fa fa-robot fa-microchip text-blue"></i> Discord Bot</span>
                            <span class="votion-preset-meta">512 MB RAM &bull; 100% CPU &bull; 5 GB</span>
                            <span class="votion-preset-price">₹99 / 30d &bull; Node/Py</span>
                        </button>
                    </div>
                    <div id="presetSummaryText" class="small text-muted" style="margin-top:10px;">
                        Tip: Selecting a preset automatically picks the matching Egg, best Node, and an open Port (or creates one inline if none are free).
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-xs-12">
            <div class="box">
                <div class="box-header with-border">
                    <h3 class="box-title">Core Details</h3>
                </div>

                <div class="box-body row">
                    <div class="col-md-6">
                        <div class="form-group">
                            <label for="pName">Server Name</label>
                            <div class="input-group">
                                <input type="text" class="form-control" id="pName" name="name" value="{{ old('name') }}" placeholder="Server Name">
                                <span class="input-group-btn">
                                    <button type="button" id="btnRandomServerName" class="btn btn-default" title="Generate random game server name">
                                        <i class="fa fa-random"></i> Generate
                                    </button>
                                </span>
                            </div>
                            <p class="small text-muted no-margin">Character limits: <code>a-z A-Z 0-9 _ - .</code> and <code>[Space]</code>.</p>
                        </div>

                        <div class="form-group">
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                                <label for="pUserId" style="margin:0;">Server Owner</label>
                                <button type="button" id="btnAssignMeOwner" class="btn btn-xs btn-default">
                                    <i class="fa fa-user"></i> Assign to Me
                                </button>
                            </div>
                            <select id="pUserId" name="owner_id" class="form-control" style="padding-left:0;"></select>
                            <p class="small text-muted no-margin">Email address of the Server Owner.</p>
                        </div>

                        <div class="form-group">
                            <label for="pGameType"><i class="fa fa-gamepad"></i> Game Server Type</label>
                            <select id="pGameType" name="game_type" class="form-control">
                                <option value="auto" {{ old('game_type', 'auto') === 'auto' ? 'selected' : '' }}>Automatic (Auto-detect from Nest / Egg)</option>
                                <option value="mc" {{ old('game_type') === 'mc' ? 'selected' : '' }}>Minecraft (Java & Bedrock)</option>
                                <option value="fivem" {{ old('game_type') === 'fivem' ? 'selected' : '' }}>FiveM (Grand Theft Auto V)</option>
                                <option value="samp" {{ old('game_type') === 'samp' ? 'selected' : '' }}>SA-MP (San Andreas Multiplayer)</option>
                                <option value="other" {{ old('game_type') === 'other' ? 'selected' : '' }}>Other / Generic Game Server</option>
                            </select>
                            <p class="small text-muted no-margin">Selecting <strong>Minecraft</strong> unlocks Minecraft tools: Plugins, Bedrock Addons, Player Manager, and World Manager.</p>
                        </div>
                    </div>

                    <div class="col-md-6">
                        <div class="form-group">
                            <label for="pDescription" class="control-label">Server Description</label>
                            <textarea id="pDescription" name="description" rows="3" class="form-control">{{ old('description') }}</textarea>
                            <p class="text-muted small">A brief description of this server.</p>
                        </div>

                        <div class="form-group">
                            <div class="checkbox checkbox-primary no-margin-bottom">
                                <input id="pStartOnCreation" name="start_on_completion" type="checkbox" {{ \Pterodactyl\Helpers\Utilities::checked('start_on_completion', 1) }} />
                                <label for="pStartOnCreation" class="strong">Start Server when Installed</label>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-xs-12">
            <div class="box box-warning">
                <div class="box-header with-border">
                    <h3 class="box-title"><i class="fa fa-clock-o text-yellow"></i> Billing & Expiry Date Management</h3>
                </div>
                <div class="box-body row">
                    <div class="col-md-6">
                        <div class="form-group">
                            <label for="pExpiresAt" class="control-label">Server Expiry Date</label>
                            
                            <!-- Calendar Date Picker (PC) -->
                            <div class="input-group">
                                <span class="input-group-addon"><i class="fa fa-calendar"></i></span>
                                <input type="date" class="form-control" id="pExpiresAt" name="expires_at" value="{{ old('expires_at') }}" min="{{ date('Y-m-d') }}">
                            </div>

                            <!-- Phone / Mobile Manual Date Entry (YYYY-MM-DD) -->
                            <div style="margin-top: 10px;" id="manualDateWrapper">
                                <label for="pExpiresAtManual" class="small text-muted" style="font-weight: normal;">
                                    <i class="fa fa-mobile"></i> Phone / Manual Date Input (<code>YYYY-MM-DD</code>):
                                </label>
                                <input type="text" class="form-control input-sm" id="pExpiresAtManual" placeholder="YYYY-MM-DD (e.g. {{ date('Y-m-d', strtotime('+30 days')) }})" pattern="\d{4}-\d{2}-\d{2}" value="{{ old('expires_at') }}">
                            </div>

                            <p class="small text-muted no-margin" style="margin-top: 6px;">
                                <i class="fa fa-info-circle text-info"></i> When this date arrives, the server will automatically be <strong>suspended</strong>. Leave empty for no expiration.
                            </p>
                        </div>
                    </div>

                    <div class="col-md-6">
                        <label class="control-label">Quick Expiry Presets</label>
                        <p class="small text-muted no-margin" style="margin-bottom: 8px;">Click to quickly configure standard game server billing intervals:</p>
                        <div class="btn-group btn-group-justified" style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px;" role="group">
                            <a href="javascript:void(0)" class="btn btn-default btn-sm set-expiry-btn" data-days="7" style="flex: 1 1 auto; border-radius: 5px;">+7 Days</a>
                            <a href="javascript:void(0)" class="btn btn-default btn-sm set-expiry-btn" data-days="30" style="flex: 1 1 auto; border-radius: 5px;">+30 Days</a>
                            <a href="javascript:void(0)" class="btn btn-default btn-sm set-expiry-btn" data-days="90" style="flex: 1 1 auto; border-radius: 5px;">+90 Days</a>
                            <a href="javascript:void(0)" class="btn btn-default btn-sm set-expiry-btn" data-days="365" style="flex: 1 1 auto; border-radius: 5px;">+1 Year</a>
                            <a href="javascript:void(0)" class="btn btn-success btn-sm set-expiry-btn" data-days="0" style="flex: 1.4 1 auto; border-radius: 5px;"><i class="fa fa-infinity"></i> Never (No Expiry)</a>
                        </div>
                        <div id="expiryNoticeBadge" class="alert alert-info" style="display:none; padding:8px 12px; margin-bottom:0; font-size:12px;">
                            <i class="fa fa-shield"></i> <span id="expiryNoticeText"></span>
                        </div>

                        <div class="form-group" style="margin-top: 15px; margin-bottom: 0;">
                            <label for="pBillingAmount" class="control-label">Renewal Amount (INR ₹)</label>
                            <div class="input-group">
                                <span class="input-group-addon" style="font-weight:bold;">₹</span>
                                <input type="number" class="form-control" id="pBillingAmount" name="billing_amount" value="{{ old('billing_amount', 899) }}" placeholder="e.g. 899" min="0" step="1">
                                <span class="input-group-addon">INR / cycle</span>
                            </div>
                            <p class="small text-muted no-margin" style="margin-top: 4px;">
                                <i class="fa fa-tag text-info"></i> Set together with expiry date. This is the exact amount the client will see to renew their server in INR.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-xs-12">
            <div class="box">
                <div class="overlay" id="allocationLoader" style="display:none;"><i class="fa fa-refresh fa-spin"></i></div>
                <div class="box-header with-border" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                    <h3 class="box-title">Allocation Management</h3>
                    <span id="nodeCapacityMeta" class="small text-muted" style="font-family:var(--font-mono);"></span>
                </div>

                <div class="box-body row">
                    <div class="form-group col-sm-4">
                        <label for="pNodeId">Node</label>
                        <select name="node_id" id="pNodeId" class="form-control">
                            @foreach($locations as $location)
                                <optgroup label="{{ $location->long }} ({{ $location->short }})">
                                @foreach($location->nodes as $node)

                                <option value="{{ $node->id }}"
                                    @if($location->id === old('location_id')) selected @endif
                                >{{ $node->name }}</option>

                                @endforeach
                                </optgroup>
                            @endforeach
                        </select>

                        <p class="small text-muted no-margin">The node which this server will be deployed to.</p>
                    </div>

                    <div class="form-group col-sm-4">
                        <label for="pAllocation">Default Allocation</label>
                        <select id="pAllocation" name="allocation_id" class="form-control"></select>
                        <p class="small text-muted no-margin">The main allocation that will be assigned to this server.</p>
                    </div>

                    <div class="form-group col-sm-4">
                        <label for="pAllocationAdditional">Additional Allocation(s)</label>
                        <select id="pAllocationAdditional" name="allocation_additional[]" class="form-control" multiple></select>
                        <p class="small text-muted no-margin">Additional allocations to assign to this server on creation.</p>
                    </div>

                    {{-- Inline Port Creator right inside Server Creation --}}
                    <div class="col-xs-12">
                        <div class="votion-inline-port-box">
                            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
                                <span style="font-size:12px;font-weight:700;color:#34D399;">
                                    <i class="fa fa-plus-circle"></i> Direct Port Creator (No Need to Leave This Page)
                                </span>
                                <span class="small text-muted">Supports single port (<code>25565</code>), comma list (<code>25565,25566</code>), or range (<code>25570-25575</code>)</span>
                            </div>
                            <div class="row">
                                <div class="col-sm-3" style="margin-bottom:8px;">
                                    <label class="small text-muted" style="margin-bottom:3px;">Node IP</label>
                                    <select id="quickAllocIp" class="form-control input-sm"></select>
                                    <div id="quickAllocCustomIpWrap" style="display:none;margin-top:6px;">
                                        <input type="text" id="quickAllocCustomIp" class="form-control input-sm" placeholder="Enter IP or CIDR">
                                    </div>
                                </div>
                                <div class="col-sm-3" style="margin-bottom:8px;">
                                    <label class="small text-muted" style="margin-bottom:3px;">Port / Range</label>
                                    <input type="text" id="quickAllocPorts" class="form-control input-sm" placeholder="e.g. 25565 or 25570-25575">
                                </div>
                                <div class="col-sm-2" style="margin-bottom:8px;">
                                    <label class="small text-muted" style="margin-bottom:3px;">IP Alias (Optional)</label>
                                    <input type="text" id="quickAllocAlias" class="form-control input-sm" placeholder="play.domain.com">
                                </div>
                                <div class="col-sm-4" style="margin-bottom:8px;">
                                    <label class="small text-muted" style="margin-bottom:3px;">Actions</label>
                                    <div style="display:flex;gap:6px;">
                                        <button type="button" id="btnAutoFindPort" class="btn btn-default btn-sm" title="Automatically find & add the next unused port">
                                            <i class="fa fa-magic"></i> Next Free Port
                                        </button>
                                        <button type="button" id="btnQuickAddAllocation" class="btn btn-success btn-sm" style="flex:1;font-weight:600;">
                                            <i class="fa fa-plus"></i> Add Port &amp; Select
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div id="quickAllocFeedback" class="small" style="display:none;margin-top:4px;"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-xs-12">
            <div class="box">
                <div class="overlay" id="allocationLoader" style="display:none;"><i class="fa fa-refresh fa-spin"></i></div>
                <div class="box-header with-border">
                    <h3 class="box-title">Application Feature Limits</h3>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-6">
                        <label for="pDatabaseLimit" class="control-label">Database Limit</label>
                        <div>
                            <input type="text" id="pDatabaseLimit" name="database_limit" class="form-control" value="{{ old('database_limit', 0) }}"/>
                        </div>
                        <p class="text-muted small">The total number of databases a user is allowed to create for this server.</p>
                    </div>
                    <div class="form-group col-xs-6">
                        <label for="pAllocationLimit" class="control-label">Allocation Limit</label>
                        <div>
                            <input type="text" id="pAllocationLimit" name="allocation_limit" class="form-control" value="{{ old('allocation_limit', 0) }}"/>
                        </div>
                        <p class="text-muted small">The total number of allocations a user is allowed to create for this server.</p>
                    </div>
                    <div class="form-group col-xs-6">
                        <label for="pBackupLimit" class="control-label">Backup Limit</label>
                        <div>
                            <input type="text" id="pBackupLimit" name="backup_limit" class="form-control" value="{{ old('backup_limit', 0) }}"/>
                        </div>
                        <p class="text-muted small">The total number of backups that can be created for this server.</p>
                    </div>
                </div>
            </div>
        </div>
    </div>
    <div class="row">
        <div class="col-xs-12">
            <div class="box">
                <div class="box-header with-border" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                    <h3 class="box-title">Resource Management</h3>
                    <div class="btn-group btn-group-xs" role="group" aria-label="Quick Resource Tiers">
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="1024" data-cpu="100" data-disk="5120">1 GB / 1vCPU</button>
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="2048" data-cpu="150" data-disk="10240">2 GB / 1.5vCPU</button>
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="4096" data-cpu="200" data-disk="20480">4 GB / 2vCPU</button>
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="8192" data-cpu="400" data-disk="40960">8 GB / 4vCPU</button>
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="16384" data-cpu="600" data-disk="81920">16 GB / 6vCPU</button>
                        <button type="button" class="btn btn-default votion-tier-btn" data-mem="0" data-cpu="0" data-disk="0">Unlimited</button>
                    </div>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-6">
                        <label for="pCPU">CPU Limit</label>

                        <div class="input-group">
                            <input type="text" id="pCPU" name="cpu" class="form-control" value="{{ old('cpu', 0) }}" />
                            <span class="input-group-addon">%</span>
                        </div>

                        <p class="text-muted small">If you do not want to limit CPU usage, set the value to <code>0</code>. To determine a value, take the number of threads and multiply it by 100. For example, on a quad core system without hyperthreading <code>(4 * 100 = 400)</code> there is <code>400%</code> available. To limit a server to using half of a single thread, you would set the value to <code>50</code>. To allow a server to use up to two threads, set the value to <code>200</code>.<p>
                    </div>

                    <div class="form-group col-xs-6">
                        <label for="pThreads">CPU Pinning</label>

                        <div>
                            <input type="text" id="pThreads" name="threads" class="form-control" value="{{ old('threads') }}" />
                        </div>

                        <p class="text-muted small"><strong>Advanced:</strong> Enter the specific CPU threads that this process can run on, or leave blank to allow all threads. This can be a single number, or a comma separated list. Example: <code>0</code>, <code>0-1,3</code>, or <code>0,1,3,4</code>.</p>
                    </div>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-6">
                        <label for="pMemory">Memory</label>

                        <div class="input-group">
                            <input type="text" id="pMemory" name="memory" class="form-control" value="{{ old('memory') }}" />
                            <span class="input-group-addon">MiB</span>
                        </div>

                        <p class="text-muted small">The maximum amount of memory allowed for this container. Setting this to <code>0</code> will allow unlimited memory in a container.</p>
                    </div>

                    <div class="form-group col-xs-6">
                        <label for="pSwap">Swap</label>

                        <div class="input-group">
                            <input type="text" id="pSwap" name="swap" class="form-control" value="{{ old('swap', 0) }}" />
                            <span class="input-group-addon">MiB</span>
                        </div>

                        <p class="text-muted small">Setting this to <code>0</code> will disable swap space on this server. Setting to <code>-1</code> will allow unlimited swap.</p>
                    </div>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-6">
                        <label for="pDisk">Disk Space</label>

                        <div class="input-group">
                            <input type="text" id="pDisk" name="disk" class="form-control" value="{{ old('disk') }}" />
                            <span class="input-group-addon">MiB</span>
                        </div>

                        <p class="text-muted small">This server will not be allowed to boot if it is using more than this amount of space. If a server goes over this limit while running it will be safely stopped and locked until enough space is available. Set to <code>0</code> to allow unlimited disk usage.</p>
                    </div>

                    <div class="form-group col-xs-6">
                        <label for="pIO">Block IO Weight</label>

                        <div>
                            <input type="text" id="pIO" name="io" class="form-control" value="{{ old('io', 500) }}" />
                        </div>

                        <p class="text-muted small"><strong>Advanced</strong>: The IO performance of this server relative to other <em>running</em> containers on the system. Value should be between <code>10</code> and <code>1000</code>. Please see <a href="https://docs.docker.com/engine/reference/run/#block-io-bandwidth-blkio-constraint" target="_blank">this documentation</a> for more information about it.</p>
                    </div>
                    <div class="form-group col-xs-12">
                        <div class="checkbox checkbox-primary no-margin-bottom">
                            <input type="checkbox" id="pOomDisabled" name="oom_disabled" value="0" {{ \Pterodactyl\Helpers\Utilities::checked('oom_disabled', 0) }} />
                            <label for="pOomDisabled" class="strong">Enable OOM Killer</label>
                        </div>

                        <p class="small text-muted no-margin">Terminates the server if it breaches the memory limits. Enabling OOM killer may cause server processes to exit unexpectedly.</p>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-md-6">
            <div class="box">
                <div class="box-header with-border">
                    <h3 class="box-title">Nest Configuration</h3>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-12">
                        <label for="pNestId">Nest</label>

                        <select id="pNestId" name="nest_id" class="form-control">
                            @foreach($nests as $nest)
                                <option value="{{ $nest->id }}"
                                    @if($nest->id === old('nest_id'))
                                        selected="selected"
                                    @endif
                                >{{ $nest->name }}</option>
                            @endforeach
                        </select>

                        <p class="small text-muted no-margin">Select the Nest that this server will be grouped under.</p>
                    </div>

                    <div class="form-group col-xs-12">
                        <label for="pEggId">Egg</label>
                        <select id="pEggId" name="egg_id" class="form-control"></select>
                        <p class="small text-muted no-margin">Select the Egg that will define how this server should operate.</p>
                    </div>
                    <div class="form-group col-xs-12">
                        <div class="checkbox checkbox-primary no-margin-bottom">
                            <input type="checkbox" id="pSkipScripting" name="skip_scripts" value="1" {{ \Pterodactyl\Helpers\Utilities::checked('skip_scripts', 0) }} />
                            <label for="pSkipScripting" class="strong">Skip Egg Install Script</label>
                        </div>

                        <p class="small text-muted no-margin">If the selected Egg has an install script attached to it, the script will run during the install. If you would like to skip this step, check this box.</p>
                    </div>
                </div>
            </div>
        </div>

        <div class="col-md-6">
            <div class="box">
                <div class="box-header with-border">
                    <h3 class="box-title">Docker Configuration</h3>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-12">
                        <label for="pDefaultContainer">Docker Image</label>
                        <select id="pDefaultContainer" name="image" class="form-control"></select>
                        <input id="pDefaultContainerCustom" name="custom_image" value="{{ old('custom_image') }}" class="form-control" placeholder="Or enter a custom image..." style="margin-top:1rem"/>
                        <p class="small text-muted no-margin">This is the default Docker image that will be used to run this server. Select an image from the dropdown above, or enter a custom image in the text field above.</p>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="row">
        <div class="col-md-12">
            <div class="box">
                <div class="box-header with-border">
                    <h3 class="box-title">Startup Configuration</h3>
                </div>

                <div class="box-body row">
                    <div class="form-group col-xs-12">
                        <label for="pStartup">Startup Command</label>
                        <input type="text" id="pStartup" name="startup" value="{{ old('startup') }}" class="form-control" />
                        <p class="small text-muted no-margin">The following data substitutes are available for the startup command: <code>@{{SERVER_MEMORY}}</code>, <code>@{{SERVER_IP}}</code>, and <code>@{{SERVER_PORT}}</code>. They will be replaced with the allocated memory, server IP, and server port respectively.</p>
                    </div>
                </div>

                <div class="box-header with-border" style="margin-top:-10px;">
                    <h3 class="box-title">Service Variables</h3>
                </div>

                <div class="box-body row" id="appendVariablesTo"></div>

                <div class="box-footer">
                    {!! csrf_field() !!}
                    <input type="submit" class="btn btn-success pull-right" value="Create Server" />
                </div>
            </div>
        </div>
    </div>
</form>
@endsection

@section('footer-scripts')
    @parent
    {!! Theme::js('vendor/lodash/lodash.js') !!}

    <script type="application/javascript">
        // Persist 'Service Variables'
        function serviceVariablesUpdated(eggId, ids) {
            @if (old('egg_id'))
                // Check if the egg id matches.
                if (eggId != '{{ old('egg_id') }}') {
                    return;
                }

                @if (old('environment'))
                    @foreach (old('environment') as $key => $value)
                        $('#' + ids['{{ $key }}']).val('{{ $value }}');
                    @endforeach
                @endif
            @endif
            @if(old('image'))
                $('#pDefaultContainer').val('{{ old('image') }}');
            @endif
        }
        // END Persist 'Service Variables'
    </script>

    <script type="application/javascript">
        window.VotionCreateAllocUrl = '{{ route("admin.servers.new.allocations") }}';
    </script>
    {!! Theme::js('js/admin/new-server.js?v=20261130') !!}

    <script type="application/javascript">
        $(document).ready(function() {
            // Persist 'Server Owner' select2
            @if (old('owner_id'))
                $.ajax({
                    url: '/admin/users/accounts.json?user_id={{ old('owner_id') }}',
                    dataType: 'json',
                }).then(function (data) {
                    initUserIdSelect([ data ]);
                });
            @else
                initUserIdSelect();
            @endif
            // END Persist 'Server Owner' select2

            // Persist 'Node' select2
            @if (old('node_id'))
                $('#pNodeId').val('{{ old('node_id') }}').change();

                // Persist 'Default Allocation' select2
                @if (old('allocation_id'))
                    $('#pAllocation').val('{{ old('allocation_id') }}').change();
                @endif
                // END Persist 'Default Allocation' select2

                // Persist 'Additional Allocations' select2
                @if (old('allocation_additional'))
                    const additional_allocations = [];

                    @for ($i = 0; $i < count(old('allocation_additional')); $i++)
                        additional_allocations.push('{{ old('allocation_additional.'.$i)}}');
                    @endfor

                    $('#pAllocationAdditional').val(additional_allocations).change();
                @endif
                // END Persist 'Additional Allocations' select2
            @endif
            // END Persist 'Node' select2

            // Persist 'Nest' select2
            @if (old('nest_id'))
                $('#pNestId').val('{{ old('nest_id') }}').change();

                // Persist 'Egg' select2
                @if (old('egg_id'))
                    $('#pEggId').val('{{ old('egg_id') }}').change();
                @endif
                // END Persist 'Egg' select2
            @endif
            // END Persist 'Nest' select2

            // Expiry Date Synchronizer (Calendar on PC, Manual format on Phone)
            function updateExpiryNotice(val) {
                if (!val) {
                    $('#expiryNoticeText').html('<strong>Never Expires:</strong> Server is permanent and will not be automatically suspended.');
                    $('#expiryNoticeBadge').removeClass('alert-danger alert-info').addClass('alert-success').show();
                    return;
                }
                var target = new Date(val + 'T00:00:00');
                var today = new Date();
                today.setHours(0,0,0,0);
                var diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
                var dateStr = target.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
                if (diffDays > 0) {
                    $('#expiryNoticeText').text('Server will automatically be suspended on ' + dateStr + ' (in ' + diffDays + ' days).');
                    $('#expiryNoticeBadge').removeClass('alert-danger alert-success').addClass('alert-info').show();
                } else if (diffDays === 0) {
                    $('#expiryNoticeText').text('Server expires today on ' + dateStr + '!');
                    $('#expiryNoticeBadge').removeClass('alert-info alert-success').addClass('alert-danger').show();
                } else {
                    $('#expiryNoticeText').text('Selected date is in the past (' + Math.abs(diffDays) + ' days ago).');
                    $('#expiryNoticeBadge').removeClass('alert-info alert-success').addClass('alert-danger').show();
                }
            }

            $('#pExpiresAt').on('change input', function() {
                var val = $(this).val();
                $('#pExpiresAtManual').val(val);
                updateExpiryNotice(val);
            });

            $('#pExpiresAtManual').on('input change', function() {
                var val = $(this).val().trim();
                if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                    $('#pExpiresAt').val(val);
                    updateExpiryNotice(val);
                } else if (!val) {
                    $('#pExpiresAt').val('');
                    updateExpiryNotice('');
                }
            });

            $('.set-expiry-btn').on('click', function() {
                var days = parseInt($(this).data('days'), 10);
                if (days === 0) {
                    $('#pExpiresAt').val('');
                    $('#pExpiresAtManual').val('');
                    updateExpiryNotice('');
                } else {
                    var d = new Date();
                    d.setDate(d.getDate() + days);
                    var yyyy = d.getFullYear();
                    var mm = String(d.getMonth() + 1).padStart(2, '0');
                    var dd = String(d.getDate()).padStart(2, '0');
                    var dateStr = yyyy + '-' + mm + '-' + dd;
                    $('#pExpiresAt').val(dateStr);
                    $('#pExpiresAtManual').val(dateStr);
                    updateExpiryNotice(dateStr);
                }
            });

            updateExpiryNotice($('#pExpiresAt').val());
        });
    </script>
@endsection
