@extends('layouts.admin')

@section('title')
    Cleanup &amp; Orphans
@endsection

@section('content-header')
    <div class="adm-hero">
        <div>
            <h1 class="adm-hero-title">Cleanup &amp; Orphans</h1>
            <div class="adm-hero-sub">Safely purge preserved old-node transfer copies and scan Wings nodes for orphan containers.</div>
        </div>
        <div class="adm-hero-actions">
            <button type="button" class="btn btn-primary btn-sm" id="btnScanAllNodes">
                <i class="fa fa-search" style="margin-right: 6px;"></i> Scan All Nodes
            </button>
            <a href="{{ route('admin.nodes') }}" class="btn btn-default btn-sm">
                <i class="fa fa-sitemap" style="margin-right: 6px;"></i> Nodes
            </a>
        </div>
    </div>
@endsection

@section('content')
    {{-- 1. KPI STRIP --}}
    <div class="adm-kpi-strip">
        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Old-Node Transfer Copies</span>
                @if($liveCount > 0)
                    <span class="label label-warning">{{ $liveCount }} Pending</span>
                @else
                    <span class="label label-success">Clean</span>
                @endif
            </div>
            <div class="adm-kpi-val">{{ $liveCount }}</div>
            <div class="adm-kpi-sub">
                <span>{{ $staleCount }} stale DB {{ \Illuminate\Support\Str::plural('record', $staleCount) }}</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Nominal Transfer Pool</span>
                <span class="label label-default">Disk</span>
            </div>
            <div class="adm-kpi-val">{{ $totalDiskGb }}<span class="adm-kpi-unit">GB</span></div>
            <div class="adm-kpi-sub">
                <span>Across pending old-node copies</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Cluster Nodes</span>
                <span class="label label-info">Wings API</span>
            </div>
            <div class="adm-kpi-val">{{ $nodes->count() }}</div>
            <div class="adm-kpi-sub">
                <span>{{ $inProgressCount }} transfer(s) in progress (protected)</span>
            </div>
        </div>

        <div class="adm-kpi-cell">
            <div class="adm-kpi-label">
                <span>Orphan Scan Status</span>
                <span class="label label-default" id="kpiOrphanBadge">Idle</span>
            </div>
            <div class="adm-kpi-val is-mint" id="kpiOrphanCount">—</div>
            <div class="adm-kpi-sub" id="kpiOrphanSub">
                <span>Click Scan All Nodes to inspect</span>
            </div>
        </div>
    </div>

    {{-- 2. SAFETY NOTICE --}}
    <div class="alert alert-info" style="margin-bottom: 20px;">
        <i class="fa fa-shield" style="margin-top: 2px;"></i>
        <div>
            <strong>Safety Guarantees Active:</strong>
            Active servers belonging to their current node and servers with an in-progress transfer are strictly protected and <strong>cannot</strong> be deleted here.
            Every deletion re-checks live database ownership on the server before calling Wings. Running orphan containers are skipped unless you explicitly allow force-deletion.
        </div>
    </div>

    {{-- 3. GLIDING TABS: Transferred Copies vs Orphan Scanner --}}
    <div class="nav-tabs-custom">
        <ul class="nav nav-tabs">
            <li class="active"><a href="#tab-transfers" data-toggle="tab">Transferred Copies ({{ $transfers->count() }})</a></li>
            <li><a href="#tab-orphans" data-toggle="tab" id="tabOrphansLink">Orphan Container Scanner <span id="tabOrphanCount"></span></a></li>
        </ul>

        <div class="tab-content">
            {{-- TAB 1: PRESERVED OLD-NODE TRANSFER COPIES --}}
            <div class="tab-pane active" id="tab-transfers">
                <div class="box">
                    <div class="box-header">
                        <h3 class="box-title">
                            Preserved Old-Node Transfer Copies
                            <span class="lunar-topbar-pill">{{ $transfers->count() }} Total</span>
                        </h3>
                        <div class="box-tools">
                            @if($staleCount > 0)
                                <form action="{{ route('admin.cleanup.transfers.archive-stale') }}" method="POST" style="display:inline;">
                                    {!! csrf_field() !!}
                                    <button type="submit" class="btn btn-default btn-xs">
                                        <i class="fa fa-archive" style="margin-right: 4px;"></i> Archive {{ $staleCount }} Stale DB {{ \Illuminate\Support\Str::plural('Entry', $staleCount) }}
                                    </button>
                                </form>
                            @endif

                            @if($transfers->count() > 0)
                                <button type="button" class="btn btn-warning btn-xs" id="btnDeleteSelectedTransfers" disabled>
                                    <i class="fa fa-trash-o" style="margin-right: 4px;"></i> Delete Selected (<span id="selectedTransferCount">0</span>)
                                </button>
                                <button type="button" class="btn btn-danger btn-xs" id="btnDeleteAllTransfers">
                                    <i class="fa fa-trash" style="margin-right: 4px;"></i> Delete All Pending Copies
                                </button>
                            @endif
                        </div>
                    </div>

                    <form id="bulkTransferDeleteForm" action="{{ route('admin.cleanup.transfers.delete') }}" method="POST">
                        {!! csrf_field() !!}
                        <input type="hidden" name="mode" id="transferDeleteMode" value="selected">
                        <input type="hidden" name="dismiss_only" id="transferDismissOnly" value="0">

                        <div class="box-body no-padding table-responsive">
                            <table class="table table-hover">
                                <thead>
                                    <tr>
                                        <th style="width: 40px;">
                                            <input type="checkbox" id="checkAllTransfers" title="Select all">
                                        </th>
                                        <th>Server</th>
                                        <th>Old Node &rarr; Active Node</th>
                                        <th>Type / Safety</th>
                                        <th>Disk Quota</th>
                                        <th>Transferred</th>
                                        <th class="text-right">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @forelse($transfers as $t)
                                        @php
                                            $hasServer = !is_null($t->server);
                                            $hasOldNode = !is_null($t->oldNode);
                                            $sameNode = $hasServer && ((int) $t->old_node === (int) $t->server->node_id);
                                            $isSafeRemote = $hasServer && $hasOldNode && !$sameNode;
                                        @endphp
                                        <tr>
                                            <td>
                                                <input type="checkbox" class="transfer-cb" name="transfer_ids[]" value="{{ $t->id }}" {{ $sameNode ? 'disabled' : '' }}>
                                            </td>
                                            <td>
                                                @if($hasServer)
                                                    <a href="{{ route('admin.servers.view.manage', $t->server->id) }}">{{ $t->server->name }}</a>
                                                    <div class="font-mono" style="font-size: 10.5px; color: var(--adm-text-muted);">{{ $t->server->uuidShort }} &middot; Transfer #{{ $t->id }}</div>
                                                @else
                                                    <span style="color: var(--adm-text-muted); font-weight: 600;">Deleted Server</span>
                                                    <div class="font-mono" style="font-size: 10.5px; color: var(--adm-text-dim);">Transfer #{{ $t->id }}</div>
                                                @endif
                                            </td>
                                            <td>
                                                <span class="label label-warning">{{ $t->oldNode->name ?? ('Deleted Node #' . $t->old_node) }}</span>
                                                <span style="margin: 0 5px; color: var(--adm-text-dim);">&rarr;</span>
                                                <span class="label label-success">{{ $t->server->node->name ?? ($t->newNode->name ?? ('Node #' . $t->new_node)) }}</span>
                                            </td>
                                            <td>
                                                @if($sameNode)
                                                    <span class="adm-status-pill danger"><span class="adm-dot"></span> Protected (Same Node)</span>
                                                @elseif($isSafeRemote)
                                                    <span class="adm-status-pill warn"><span class="adm-dot"></span> Old Copy Preserved</span>
                                                @else
                                                    <span class="adm-status-pill"><span class="adm-dot"></span> Stale DB Record</span>
                                                @endif
                                            </td>
                                            <td class="font-mono" style="font-size: 12px; color: var(--adm-text);">
                                                @if($hasServer)
                                                    {{ round(($t->server->disk ?? 0) / 1024, 1) }} GB
                                                @else
                                                    —
                                                @endif
                                            </td>
                                            <td class="font-mono" style="font-size: 11px; color: var(--adm-text-muted);">
                                                {{ $t->updated_at ? $t->updated_at->diffForHumans() : '—' }}
                                            </td>
                                            <td class="text-right" style="white-space: nowrap;">
                                                @if($isSafeRemote)
                                                    <button type="button" class="btn btn-danger btn-xs js-delete-one-transfer"
                                                            data-id="{{ $t->id }}"
                                                            data-label="{{ $t->server->name }} on {{ $t->oldNode->name }}">
                                                        Delete Copy
                                                    </button>
                                                    <button type="button" class="btn btn-default btn-xs js-dismiss-one-transfer"
                                                            data-id="{{ $t->id }}"
                                                            title="Mark cleaned without deleting remote files">
                                                        Skip
                                                    </button>
                                                @elseif(!$sameNode)
                                                    <button type="button" class="btn btn-default btn-xs js-dismiss-one-transfer"
                                                            data-id="{{ $t->id }}">
                                                        Archive
                                                    </button>
                                                @else
                                                    <span class="label label-danger">Blocked</span>
                                                @endif
                                            </td>
                                        </tr>
                                    @empty
                                        <tr>
                                            <td colspan="7" class="text-center" style="padding: 36px; color: var(--adm-text-muted);">
                                                <i class="fa fa-check-circle" style="color: var(--adm-mint); margin-right: 6px;"></i>
                                                All transferred server copies are clean! No pending old-node backups remain.
                                            </td>
                                        </tr>
                                    @endforelse
                                </tbody>
                            </table>
                        </div>
                    </form>
                </div>
            </div>

            {{-- TAB 2: ORPHAN & CROSS-NODE CONTAINER SCANNER --}}
            <div class="tab-pane" id="tab-orphans">
                <div class="box">
                    <div class="box-header">
                        <h3 class="box-title">
                            Node Scan Overview
                            <span class="lunar-topbar-pill" id="orphanLastScan">Not scanned yet</span>
                        </h3>
                        <div class="box-tools">
                            <select id="scanNodeSelect" class="form-control input-sm" style="width: 190px; display: inline-block;">
                                <option value="all">All Nodes ({{ $nodes->count() }})</option>
                                @foreach($nodes as $node)
                                    <option value="{{ $node->id }}">{{ $node->name }} ({{ $node->servers_count }})</option>
                                @endforeach
                            </select>
                            <button type="button" class="btn btn-primary btn-xs" id="btnRunScan">
                                <i class="fa fa-refresh" style="margin-right: 4px;"></i> Run Safe Scan
                            </button>
                        </div>
                    </div>
                    <div class="box-body no-padding table-responsive">
                        <table class="table table-hover" id="nodeScanTable">
                            <thead>
                                <tr>
                                    <th>Node</th>
                                    <th>Status</th>
                                    <th class="text-center">Wings Containers</th>
                                    <th class="text-center">Active DB Servers</th>
                                    <th class="text-center">True Orphans</th>
                                    <th class="text-center">Cross-Node Leftovers</th>
                                </tr>
                            </thead>
                            <tbody id="nodeScanBody">
                                @foreach($nodes as $node)
                                    <tr data-node-row="{{ $node->id }}">
                                        <td>
                                            <a href="{{ route('admin.nodes.view', $node->id) }}">{{ $node->name }}</a>
                                            <div class="font-mono" style="font-size: 10.5px; color: var(--adm-text-muted);">{{ $node->fqdn }}</div>
                                        </td>
                                        <td><span class="adm-status-pill"><span class="adm-dot"></span> Waiting for scan</span></td>
                                        <td class="text-center font-mono">—</td>
                                        <td class="text-center font-mono">{{ $node->servers_count }}</td>
                                        <td class="text-center font-mono">—</td>
                                        <td class="text-center font-mono">—</td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="box">
                    <div class="box-header">
                        <h3 class="box-title">
                            Detected Orphan &amp; Leftover Containers
                            <span class="lunar-topbar-pill" id="findingsCountPill">0 Found</span>
                        </h3>
                        <div class="box-tools">
                            <label style="display:inline-flex; align-items:center; gap:6px; margin:0 8px 0 0; font-size:11.5px; color:var(--adm-text-muted); font-weight:500;">
                                <input type="checkbox" id="chkForceRunning">
                                Allow deleting running orphans
                            </label>
                            <button type="button" class="btn btn-danger btn-xs" id="btnDeleteSelectedOrphans" disabled>
                                <i class="fa fa-trash" style="margin-right: 4px;"></i> Delete Selected (<span id="selectedOrphanCount">0</span>)
                            </button>
                            <button type="button" class="btn btn-warning btn-xs" id="btnDeleteAllSafeOrphans" disabled>
                                Delete All Offline Unprotected
                            </button>
                        </div>
                    </div>
                    <div class="box-body no-padding table-responsive">
                        <table class="table table-hover">
                            <thead>
                                <tr>
                                    <th style="width: 40px;">
                                        <input type="checkbox" id="checkAllOrphans">
                                    </th>
                                    <th>Container UUID / Name</th>
                                    <th>Found On Node</th>
                                    <th>Classification</th>
                                    <th>Live State</th>
                                    <th>Disk Used</th>
                                    <th class="text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody id="orphanFindingsBody">
                                <tr>
                                    <td colspan="7" class="text-center" style="padding: 36px; color: var(--adm-text-muted);">
                                        Click <strong>Run Safe Scan</strong> above to compare every reachable Wings node against the database. Nothing is ever deleted automatically.
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    </div>
@endsection

@section('footer-scripts')
    @parent
    <script>
        $(function () {
            var csrf = '{{ csrf_token() }}';
            var currentFindings = [];

            // Remove stray icon placeholder if present
            $('#btnScanAllNodes .fa-radar').remove();

            // -----------------------------------------------------------------
            // TAB 1: TRANSFERRED COPIES SELECTION & SAFE DELETE
            // -----------------------------------------------------------------
            function updateTransferSelection() {
                var n = $('.transfer-cb:checked').length;
                $('#selectedTransferCount').text(n);
                $('#btnDeleteSelectedTransfers').prop('disabled', n === 0);
            }
            $('#checkAllTransfers').on('change', function () {
                $('.transfer-cb:not(:disabled)').prop('checked', $(this).prop('checked'));
                updateTransferSelection();
            });
            $(document).on('change', '.transfer-cb', updateTransferSelection);

            $('#btnDeleteSelectedTransfers').on('click', function () {
                var n = $('.transfer-cb:checked').length;
                if (!n) return;
                swal({
                    title: 'Delete ' + n + ' old-node ' + (n === 1 ? 'copy' : 'copies') + '?',
                    text: 'Active server copies on destination nodes are strictly protected and will not be touched.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Yes, Delete Selected'
                }, function () {
                    $('#transferDeleteMode').val('selected');
                    $('#transferDismissOnly').val('0');
                    $('#bulkTransferDeleteForm').submit();
                });
            });

            $('#btnDeleteAllTransfers').on('click', function () {
                swal({
                    title: 'Delete ALL pending old-node copies?',
                    text: 'This deletes every preserved source-node copy from completed transfers (and archives stale DB entries). Active servers are strictly protected.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Yes, Clean All'
                }, function () {
                    $('#transferDeleteMode').val('all');
                    $('#transferDismissOnly').val('0');
                    $('#bulkTransferDeleteForm').submit();
                });
            });

            $(document).on('click', '.js-delete-one-transfer', function () {
                var id = $(this).data('id');
                var label = $(this).data('label');
                swal({
                    title: 'Delete old-node copy?',
                    text: 'Remove preserved copy for "' + label + '". Active server stays untouched.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Delete Copy'
                }, function () {
                    $('.transfer-cb').prop('checked', false);
                    $('.transfer-cb[value="' + id + '"]').prop('checked', true);
                    $('#transferDeleteMode').val('selected');
                    $('#transferDismissOnly').val('0');
                    $('#bulkTransferDeleteForm').submit();
                });
            });

            $(document).on('click', '.js-dismiss-one-transfer', function () {
                var id = $(this).data('id');
                $('.transfer-cb').prop('checked', false);
                $('.transfer-cb[value="' + id + '"]').prop('checked', true);
                $('#transferDeleteMode').val('selected');
                $('#transferDismissOnly').val('1');
                $('#bulkTransferDeleteForm').submit();
            });

            // -----------------------------------------------------------------
            // TAB 2: ORPHAN CONTAINER SCANNER & SAFE DELETE
            // -----------------------------------------------------------------
            function esc(str) {
                return String(str == null ? '' : str)
                    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            }

            function runScan() {
                var nodeId = $('#scanNodeSelect').val();
                var $btn = $('#btnRunScan');
                var $heroBtn = $('#btnScanAllNodes');
                $btn.prop('disabled', true).html('<i class="fa fa-spinner fa-spin" style="margin-right:4px;"></i> Scanning...');
                $heroBtn.prop('disabled', true);
                $('#kpiOrphanBadge').text('Scanning').removeClass('label-success label-warning label-default').addClass('label-info');

                // Switch to Orphans tab if triggered from hero button
                $('#tabOrphansLink').tab('show');

                $.ajax({
                    type: 'POST',
                    url: '{{ route('admin.cleanup.scan') }}',
                    data: { _token: csrf, node_id: nodeId },
                    dataType: 'json'
                }).done(function (res) {
                    currentFindings = res.findings || [];
                    $('#orphanLastScan').text('Scanned ' + (res.scanned_at || 'now'));

                    // Update node summary rows
                    (res.nodes || []).forEach(function (n) {
                        var $row = $('tr[data-node-row="' + n.id + '"]');
                        if (!$row.length) return;
                        var badge;
                        if (n.status === 'online') {
                            badge = '<span class="adm-status-pill ok"><span class="adm-dot"></span> Online</span>';
                        } else if (n.status === 'offline') {
                            badge = '<span class="adm-status-pill danger" title="' + esc(n.error) + '"><span class="adm-dot"></span> Offline</span>';
                        } else {
                            badge = '<span class="adm-status-pill warn" title="' + esc(n.error) + '"><span class="adm-dot"></span> Error</span>';
                        }
                        var cells = $row.find('td');
                        $(cells[1]).html(badge);
                        $(cells[2]).text(n.status === 'online' ? n.wings_count : '—');
                        $(cells[3]).text(n.db_count);
                        $(cells[4]).html(n.orphans > 0 ? '<span class="label label-danger">' + n.orphans + '</span>' : (n.status === 'online' ? '<span style="color:var(--adm-mint);">0</span>' : '—'));
                        $(cells[5]).html(n.cross_node > 0 ? '<span class="label label-warning">' + n.cross_node + '</span>' : (n.status === 'online' ? '<span style="color:var(--adm-mint);">0</span>' : '—'));
                    });

                    var totalAll = (res.totals.orphans || 0) + (res.totals.cross_node || 0);
                    $('#kpiOrphanCount').text(totalAll);
                    $('#kpiOrphanSub').text((res.totals.orphans || 0) + ' orphans · ' + (res.totals.cross_node || 0) + ' cross-node · ' + (res.totals.recoverable_gb || 0) + ' GB');
                    $('#kpiOrphanBadge').removeClass('label-info label-default label-success label-warning')
                        .addClass(totalAll > 0 ? 'label-warning' : 'label-success')
                        .text(totalAll > 0 ? 'Found ' + totalAll : 'Clean');
                    $('#tabOrphanCount').html(totalAll > 0 ? ' (' + totalAll + ')' : '');
                    $('#findingsCountPill').text(totalAll + ' Found');

                    renderFindings();
                }).fail(function (xhr) {
                    var msg = (xhr.responseJSON && xhr.responseJSON.message) ? xhr.responseJSON.message : 'Scan request failed.';
                    $('#kpiOrphanBadge').removeClass('label-info').addClass('label-danger').text('Failed');
                    swal('Scan Failed', msg, 'error');
                }).always(function () {
                    $btn.prop('disabled', false).html('<i class="fa fa-refresh" style="margin-right:4px;"></i> Run Safe Scan');
                    $heroBtn.prop('disabled', false);
                });
            }

            function renderFindings() {
                var $body = $('#orphanFindingsBody');
                $body.empty();
                $('#checkAllOrphans').prop('checked', false);

                if (!currentFindings.length) {
                    $body.html('<tr><td colspan="7" class="text-center" style="padding:36px;color:var(--adm-text-muted);"><i class="fa fa-check-circle" style="color:var(--adm-mint);margin-right:6px;"></i> Zero orphan or leftover containers found on scanned nodes.</td></tr>');
                    updateOrphanButtons();
                    return;
                }

                currentFindings.forEach(function (f, idx) {
                    var typeBadge = f.type === 'orphan'
                        ? '<span class="adm-status-pill danger"><span class="adm-dot"></span> True Orphan</span>'
                        : '<span class="adm-status-pill warn"><span class="adm-dot"></span> Cross-Node Leftover</span>';

                    var activeNote = f.active_node_name
                        ? '<div style="font-size:10.5px;color:var(--adm-text-muted);margin-top:3px;">Active on: <strong>' + esc(f.active_node_name) + '</strong></div>'
                        : '';

                    var stateBadge = f.state === 'running'
                        ? '<span class="label label-danger">RUNNING</span>'
                        : '<span class="label label-default">' + esc(f.state.toUpperCase()) + '</span>';

                    var disabled = f.protected ? 'disabled' : '';
                    var actionHtml = f.protected
                        ? '<span class="label label-info">Transfer Active</span>'
                        : '<button type="button" class="btn btn-danger btn-xs js-delete-one-orphan" data-idx="' + idx + '">Delete</button>';

                    var diskText = f.disk_mb >= 1024 ? (f.disk_mb / 1024).toFixed(2) + ' GB' : f.disk_mb + ' MB';

                    $body.append(
                        '<tr>' +
                            '<td><input type="checkbox" class="orphan-cb" data-idx="' + idx + '" ' + disabled + '></td>' +
                            '<td><div style="font-weight:600;color:var(--adm-text);">' + esc(f.server_name) + '</div>' +
                                '<div class="font-mono" style="font-size:10.5px;color:var(--adm-text-muted);">' + esc(f.uuid) + '</div></td>' +
                            '<td><span class="label label-default">' + esc(f.node_name) + '</span>' + activeNote + '</td>' +
                            '<td>' + typeBadge + '</td>' +
                            '<td>' + stateBadge + '</td>' +
                            '<td class="font-mono" style="font-size:12px;">' + diskText + '</td>' +
                            '<td class="text-right">' + actionHtml + '</td>' +
                        '</tr>'
                    );
                });
                updateOrphanButtons();
            }

            function updateOrphanButtons() {
                var n = $('.orphan-cb:checked').length;
                $('#selectedOrphanCount').text(n);
                $('#btnDeleteSelectedOrphans').prop('disabled', n === 0);
                var safeOffline = currentFindings.filter(function (f) { return !f.protected && f.state !== 'running'; }).length;
                $('#btnDeleteAllSafeOrphans').prop('disabled', safeOffline === 0);
            }

            $('#checkAllOrphans').on('change', function () {
                $('.orphan-cb:not(:disabled)').prop('checked', $(this).prop('checked'));
                updateOrphanButtons();
            });
            $(document).on('change', '.orphan-cb', updateOrphanButtons);
            $('#btnRunScan, #btnScanAllNodes').on('click', runScan);

            function performOrphanDelete(items) {
                var forceRunning = $('#chkForceRunning').is(':checked');
                $.ajax({
                    type: 'POST',
                    url: '{{ route('admin.cleanup.orphans.delete') }}',
                    contentType: 'application/json',
                    data: JSON.stringify({ _token: csrf, items: items, force_running: forceRunning }),
                    headers: { 'X-CSRF-TOKEN': csrf },
                    dataType: 'json'
                }).done(function (res) {
                    var summary = [];
                    if (res.deleted && res.deleted.length) summary.push('Deleted ' + res.deleted.length + ' container(s).');
                    if (res.skipped && res.skipped.length) summary.push('Skipped: ' + res.skipped.join(' | '));
                    if (res.errors && res.errors.length) summary.push('Errors: ' + res.errors.join(' | '));
                    swal(res.ok ? 'Cleanup Complete' : 'Cleanup Finished With Warnings', summary.join('\n') || 'Done.', res.ok ? 'success' : 'warning');
                    runScan();
                }).fail(function (xhr) {
                    var msg = (xhr.responseJSON && xhr.responseJSON.message) ? xhr.responseJSON.message : 'Deletion failed.';
                    swal('Error', msg, 'error');
                });
            }

            $(document).on('click', '.js-delete-one-orphan', function () {
                var f = currentFindings[$(this).data('idx')];
                if (!f) return;
                swal({
                    title: 'Delete ' + (f.type === 'orphan' ? 'orphan' : 'leftover') + ' container?',
                    text: f.server_name + ' (' + f.uuid_short + ') on ' + f.node_name + ' — live DB ownership will be re-verified before deletion.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Delete Container'
                }, function () {
                    performOrphanDelete([{ node_id: f.node_id, uuid: f.uuid }]);
                });
            });

            $('#btnDeleteSelectedOrphans').on('click', function () {
                var items = [];
                $('.orphan-cb:checked').each(function () {
                    var f = currentFindings[$(this).data('idx')];
                    if (f && !f.protected) items.push({ node_id: f.node_id, uuid: f.uuid });
                });
                if (!items.length) return;
                swal({
                    title: 'Delete ' + items.length + ' selected container(s)?',
                    text: 'Every container is re-checked against live DB ownership before deletion.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Yes, Delete Selected'
                }, function () {
                    performOrphanDelete(items);
                });
            });

            $('#btnDeleteAllSafeOrphans').on('click', function () {
                var items = currentFindings
                    .filter(function (f) { return !f.protected && f.state !== 'running'; })
                    .map(function (f) { return { node_id: f.node_id, uuid: f.uuid }; });
                if (!items.length) return;
                swal({
                    title: 'Delete all ' + items.length + ' offline unprotected container(s)?',
                    text: 'Running containers and active servers are strictly skipped.',
                    type: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    confirmButtonText: 'Delete All Safe'
                }, function () {
                    performOrphanDelete(items);
                });
            });
        });
    </script>
@endsection
