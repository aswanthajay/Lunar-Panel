// Copyright (c) 2015 - 2017 Dane Everitt <dane@daneeveritt.com>
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
$(document).ready(function() {
    $('#pNestId').select2({
        placeholder: 'Select a Nest',
    }).change();

    $('#pEggId').select2({
        placeholder: 'Select a Nest Egg',
    });

    $('#pPackId').select2({
        placeholder: 'Select a Service Pack',
    });

    $('#pNodeId').select2({
        placeholder: 'Select a Node',
    }).change();

    $('#pAllocation').select2({
        placeholder: 'Select a Default Allocation',
    });

    $('#pAllocationAdditional').select2({
        placeholder: 'Select Additional Allocations',
    });

    refreshNodeMeta();
    updateLaunchReadiness();
});

let lastActiveBox = null;
$(document).on('click', function (event) {
    if (lastActiveBox !== null) {
        lastActiveBox.removeClass('box-primary');
    }

    lastActiveBox = $(event.target).closest('.box');
    lastActiveBox.addClass('box-primary');
});

function getSelectedNodeObj() {
    const currentNode = $('#pNodeId').val();
    let found = null;
    $.each(Pterodactyl.nodeData || [], function (i, v) {
        if (v.id == currentNode) {
            found = v;
            return false;
        }
    });
    return found;
}

function refreshNodeMeta() {
    const node = getSelectedNodeObj();
    if (!node) return;

    const ips = node.ips || [];
    const defaultIp = ips[0] || node.resolved_ip || '';
    const $ipSelect = $('#quickAllocIp');
    if ($ipSelect.length) {
        $ipSelect.empty();
        ips.forEach(function (ip) {
            $ipSelect.append($('<option>').val(ip).text(ip));
        });
        if (ips.length === 0 && defaultIp) {
            $ipSelect.append($('<option>').val(defaultIp).text(defaultIp + ' (Resolved)'));
        }
        $ipSelect.append($('<option>').val('__custom__').text('Custom IP / CIDR...'));
        if (defaultIp) {
            $ipSelect.val(defaultIp);
            $('#quickAllocCustomIpWrap').hide();
        } else {
            $ipSelect.val('__custom__');
            $('#quickAllocCustomIpWrap').show();
        }
    }

    if ($('#quickAllocPorts').length && node.next_port) {
        $('#quickAllocPorts').val(node.next_port).attr('placeholder', 'e.g. ' + node.next_port + ' or ' + node.next_port + '-' + (node.next_port + 2));
    }

    const freeRamGb = ((node.free_memory || 0) / 1024).toFixed(1);
    const freeDiskGb = ((node.free_disk || 0) / 1024).toFixed(1);
    const freePorts = (node.allocations || []).length;
    $('#nodeCapacityMeta').html(
        'Free RAM: <strong>' + freeRamGb + ' GiB</strong> &bull; Free Disk: <strong>' + freeDiskGb + ' GiB</strong> &bull; Free Ports: <strong style="color:' + (freePorts > 0 ? '#34D399' : '#F87171') + ';">' + freePorts + '</strong>'
    );
}

$('#quickAllocIp').on('change', function () {
    if ($(this).val() === '__custom__') {
        $('#quickAllocCustomIpWrap').show().find('input').focus();
    } else {
        $('#quickAllocCustomIpWrap').hide();
    }
});

function showQuickAllocStatus(msg, isError) {
    const $el = $('#quickAllocFeedback');
    if (!$el.length) return;
    $el.removeClass('text-success text-danger text-info')
        .addClass(isError ? 'text-danger' : 'text-success')
        .html(msg)
        .show();
}

function quickAddAllocationRequest(portsOverride, preferredIp) {
    const node = getSelectedNodeObj();
    if (!node) {
        showQuickAllocStatus('<i class="fa fa-exclamation-triangle"></i> Select a node first.', true);
        return $.Deferred().reject().promise();
    }

    let ip = preferredIp || $('#quickAllocIp').val();
    if (ip === '__custom__') {
        ip = $('#quickAllocCustomIp').val().trim();
    }
    if (!ip) {
        ip = node.resolved_ip || (node.ips && node.ips[0]) || '';
    }

    const ports = portsOverride || $('#quickAllocPorts').val().trim() || 'auto';
    const alias = ($('#quickAllocAlias').val() || '').trim();
    const token = $('input[name="_token"]').val();

    $('#allocationLoader').show();
    $('#btnQuickAddAllocation').prop('disabled', true);

    return $.ajax({
        url: window.VotionCreateAllocUrl || '/admin/servers/new/allocations',
        method: 'POST',
        data: {
            _token: token,
            node_id: node.id,
            allocation_ip: ip,
            allocation_alias: alias,
            ports: ports,
        },
        dataType: 'json',
    }).done(function (res) {
        node.allocations = res.allocations || [];
        node.ips = res.ips || node.ips;
        node.next_port = res.next_port || node.next_port;

        $('#pAllocation').html('').select2({
            data: node.allocations,
            placeholder: 'Select a Default Allocation',
        });

        if (res.created && res.created.length > 0) {
            const firstId = res.created[0].id;
            $('#pAllocation').val(firstId).trigger('change');

            if (res.created.length > 1) {
                const extraIds = res.created.slice(1).map(function (c) { return c.id; });
                $('#pAllocationAdditional').val(extraIds).trigger('change');
            }

            showQuickAllocStatus(
                '<i class="fa fa-check-circle"></i> Added <strong>' + res.created.length + ' port(s)</strong> on ' + res.ip + ' and selected <code>' + res.created[0].text + '</code>!',
                false
            );
        } else {
            updateAdditionalAllocations();
            showQuickAllocStatus('<i class="fa fa-info-circle"></i> Port list refreshed (port may already exist on node).', false);
        }

        refreshNodeMeta();
        updateLaunchReadiness();
    }).fail(function (xhr) {
        const err = (xhr.responseJSON && xhr.responseJSON.error) ? xhr.responseJSON.error : 'Failed to create port(s). Check IP and port range (1025-65535).';
        showQuickAllocStatus('<i class="fa fa-times-circle"></i> ' + err, true);
    }).always(function () {
        $('#allocationLoader').hide();
        $('#btnQuickAddAllocation').prop('disabled', false);
    });
}

$('#btnQuickAddAllocation').on('click', function () {
    quickAddAllocationRequest();
});

$('#btnAutoFindPort').on('click', function () {
    quickAddAllocationRequest('auto');
});

$('#pNodeId').on('change', function () {
    currentNode = $(this).val();
    $.each(Pterodactyl.nodeData, function (i, v) {
        if (v.id == currentNode) {
            $('#pAllocation').html('').select2({
                data: v.allocations,
                placeholder: 'Select a Default Allocation',
            });

            updateAdditionalAllocations();
            refreshNodeMeta();
            updateLaunchReadiness();
        }
    });
});

$('#pNestId').on('change', function (event) {
    $('#pEggId').html('').select2({
        data: $.map(_.get(Pterodactyl.nests, $(this).val() + '.eggs', []), function (item) {
            return {
                id: item.id,
                text: item.name,
            };
        }),
    }).change();
});

$('#pEggId').on('change', function (event) {
    let parentChain = _.get(Pterodactyl.nests, $('#pNestId').val(), null);
    let objectChain = _.get(parentChain, 'eggs.' + $(this).val(), null);

    const images = _.get(objectChain, 'docker_images', {})
    $('#pDefaultContainer').html('');
    const keys = Object.keys(images);
    for (let i = 0; i < keys.length; i++) {
        let opt = document.createElement('option');
        opt.value = images[keys[i]];
        opt.innerText = keys[i] + " (" + images[keys[i]] + ")";
        $('#pDefaultContainer').append(opt);
    }

    if (!_.get(objectChain, 'startup', false)) {
        $('#pStartup').val(_.get(parentChain, 'startup', 'ERROR: Startup Not Defined!'));
    } else {
        $('#pStartup').val(_.get(objectChain, 'startup'));
    }

    $('#pPackId').html('').select2({
        data: [{ id: 0, text: 'No Service Pack' }].concat(
            $.map(_.get(objectChain, 'packs', []), function (item, i) {
                return {
                    id: item.id,
                    text: item.name + ' (' + item.version + ')',
                };
            })
        ),
    });

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.appendChild(document.createTextNode(str));
        return div.innerHTML;
    }

    const variableIds = {};
    $('#appendVariablesTo').html('');
    $.each(_.get(objectChain, 'variables', []), function (i, item) {
        variableIds[item.env_variable] = 'var_ref_' + item.id;

        let isRequired = (item.required === 1) ? '<span class="label label-danger">Required</span> ' : '';
        let dataAppend = ' \
            <div class="form-group col-sm-6"> \
                <label for="var_ref_' + escapeHtml(item.id) + '" class="control-label">' + isRequired + escapeHtml(item.name) + '</label> \
                <input type="text" id="var_ref_' + escapeHtml(item.id) + '" autocomplete="off" name="environment[' + escapeHtml(item.env_variable) + ']" class="form-control" value="' + escapeHtml(item.default_value) + '" /> \
                <p class="text-muted small">' + escapeHtml(item.description) + '<br /> \
                <strong>Access in Startup:</strong> <code>{{' + escapeHtml(item.env_variable) + '}}</code><br /> \
                <strong>Validation Rules:</strong> <code>' + escapeHtml(item.rules) + '</code></small></p> \
            </div> \
        ';
        $('#appendVariablesTo').append(dataAppend);
    });

    // If you receive a warning on this line, it should be fine to ignore. this function is
    // defined in "resources/views/admin/servers/new.blade.php" near the bottom of the file.
    serviceVariablesUpdated($('#pEggId').val(), variableIds);
});

$('#pAllocation').on('change', function () {
    updateAdditionalAllocations();
});

function updateAdditionalAllocations() {
    let currentAllocation = $('#pAllocation').val();
    let currentNode = $('#pNodeId').val();

    $.each(Pterodactyl.nodeData, function (i, v) {
        if (v.id == currentNode) {
            let allocations = [];

            for (let i = 0; i < v.allocations.length; i++) {
                const allocation = v.allocations[i];

                if (allocation.id != currentAllocation) {
                    allocations.push(allocation);
                }
            }

            $('#pAllocationAdditional').html('').select2({
                data: allocations,
                placeholder: 'Select Additional Allocations',
            });
        }
    });
}

function initUserIdSelect(data) {
    function escapeHtml(str) {
        var div = document.createElement('div');
        div.appendChild(document.createTextNode(str));
        return div.innerHTML;
    }

    $('#pUserId').select2({
        ajax: {
            url: '/admin/users/accounts.json',
            dataType: 'json',
            delay: 250,

            data: function (params) {
                return {
                    filter: { email: params.term },
                    page: params.page,
                };
            },

            processResults: function (data, params) {
                return { results: data };
            },

            cache: true,
        },

        data: data,
        escapeMarkup: function (markup) { return markup; },
        minimumInputLength: 2,
        templateResult: function (data) {
            if (data.loading) return escapeHtml(data.text);

            var initials = ((data.name_first || data.username || 'U').charAt(0) + (data.name_last ? data.name_last.charAt(0) : '')).toUpperCase();
            return '<div class="user-block" style="display:flex;align-items:center;gap:10px;"> \
                <span class="votion-avatar-sm" style="width:28px;height:28px;font-size:11px;margin:0;">' + escapeHtml(initials) + '</span> \
                <div style="margin-left:0;"> \
                    <span class="username" style="margin:0;font-size:12px;font-weight:600;color:#fff;"> \
                        ' + escapeHtml(data.name_first) + ' ' + escapeHtml(data.name_last) +' \
                    </span> \
                    <span class="description" style="margin:0;font-size:11px;color:#888;"><strong>' + escapeHtml(data.email) + '</strong> - ' + escapeHtml(data.username) + '</span> \
                </div> \
            </div>';
        },
        templateSelection: function (data) {
            if (!data.email && data.text) return escapeHtml(data.text);
            var initials = ((data.name_first || data.username || 'U').charAt(0) + (data.name_last ? data.name_last.charAt(0) : '')).toUpperCase();
            return '<div style="display:inline-flex;align-items:center;gap:8px;"> \
                <span class="votion-avatar-sm" style="width:22px;height:22px;font-size:10px;margin:0;">' + escapeHtml(initials) + '</span> \
                <span> \
                    ' + escapeHtml(data.name_first || '') + ' ' + escapeHtml(data.name_last || '') + ' (<strong>' + escapeHtml(data.email || '') + '</strong>) \
                </span> \
            </div>';
        }

    });
}

// ---------- 1-Click Game Server Express Builder & Resource Tiers ----------
const GAME_PRESETS = {
    paper_4gb: {
        title: 'PaperMC 4GB',
        prefix: 'PaperMC',
        eggKeywords: ['paper', 'purpur', 'spigot', 'minecraft java', 'minecraft'],
        nestKeywords: ['minecraft'],
        gameType: 'mc',
        memory: 4096,
        swap: 0,
        disk: 20480,
        cpu: 200,
        io: 500,
        databases: 1,
        allocations: 2,
        backups: 2,
        days: 30,
        price: 499,
        defaultPort: 25565,
    },
    mc_starter: {
        title: 'MC Starter 2GB',
        prefix: 'MC-Starter',
        eggKeywords: ['paper', 'vanilla', 'spigot', 'minecraft'],
        nestKeywords: ['minecraft'],
        gameType: 'mc',
        memory: 2048,
        swap: 0,
        disk: 10240,
        cpu: 100,
        io: 500,
        databases: 1,
        allocations: 1,
        backups: 1,
        days: 30,
        price: 249,
        defaultPort: 25565,
    },
    mc_modded: {
        title: 'Modded SMP 8GB',
        prefix: 'SMP-Modded',
        eggKeywords: ['forge', 'fabric', 'neoforge', 'paper', 'minecraft'],
        nestKeywords: ['minecraft'],
        gameType: 'mc',
        memory: 8192,
        swap: 0,
        disk: 40960,
        cpu: 400,
        io: 500,
        databases: 2,
        allocations: 3,
        backups: 3,
        days: 30,
        price: 899,
        defaultPort: 25565,
    },
    bedrock_2gb: {
        title: 'Bedrock 2GB',
        prefix: 'Bedrock',
        eggKeywords: ['bedrock', 'pocketmine', 'geyser', 'nukkit'],
        nestKeywords: ['minecraft', 'bedrock'],
        gameType: 'mc',
        memory: 2048,
        swap: 0,
        disk: 10240,
        cpu: 150,
        io: 500,
        databases: 1,
        allocations: 1,
        backups: 2,
        days: 30,
        price: 299,
        defaultPort: 19132,
    },
    fivem_8gb: {
        title: 'FiveM RP 8GB',
        prefix: 'FiveM-RP',
        eggKeywords: ['fivem', 'txadmin', 'cfx'],
        nestKeywords: ['grand theft', 'gta', 'fivem'],
        gameType: 'fivem',
        memory: 8192,
        swap: 0,
        disk: 40960,
        cpu: 400,
        io: 500,
        databases: 2,
        allocations: 2,
        backups: 2,
        days: 30,
        price: 999,
        defaultPort: 30120,
    },
    samp_1gb: {
        title: 'SA-MP / Open.MP',
        prefix: 'SAMP-RP',
        eggKeywords: ['samp', 'sa-mp', 'open.mp', 'openmp'],
        nestKeywords: ['san andreas', 'samp', 'gta'],
        gameType: 'samp',
        memory: 1024,
        swap: 0,
        disk: 5120,
        cpu: 100,
        io: 500,
        databases: 1,
        allocations: 1,
        backups: 1,
        days: 30,
        price: 149,
        defaultPort: 7777,
    },
    discord_bot: {
        title: 'Discord Bot',
        prefix: 'Bot-Node',
        eggKeywords: ['node', 'python', 'discord', 'bot'],
        nestKeywords: ['bot', 'discord', 'generic', 'voice', 'app'],
        gameType: 'other',
        memory: 512,
        swap: 0,
        disk: 5120,
        cpu: 100,
        io: 500,
        databases: 0,
        allocations: 1,
        backups: 1,
        days: 30,
        price: 99,
        defaultPort: 8080,
    },
};

function findBestEggMatch(preset) {
    const nests = Pterodactyl.nests || {};
    let best = null;
    let bestScore = -1;

    Object.keys(nests).forEach(function (nestId) {
        const nest = nests[nestId];
        const nestName = (nest.name || '').toLowerCase();
        const eggs = nest.eggs || {};

        Object.keys(eggs).forEach(function (eggId) {
            const egg = eggs[eggId];
            const eggName = (egg.name || '').toLowerCase();
            let score = 0;

            (preset.nestKeywords || []).forEach(function (kw) {
                if (nestName.indexOf(kw) !== -1) score += 3;
            });

            (preset.eggKeywords || []).forEach(function (kw, idx) {
                if (eggName.indexOf(kw) !== -1) score += (12 - idx);
            });

            if (score > bestScore) {
                bestScore = score;
                best = { nestId: nestId, eggId: eggId, eggName: egg.name, nestName: nest.name };
            }
        });
    });

    return bestScore > 0 ? best : null;
}

function assignSelfAsOwner() {
    const me = Pterodactyl.currentUser;
    if (!me || !me.id) return false;
    initUserIdSelect([me]);
    $('#pUserId').val(me.id).trigger('change');
    updateLaunchReadiness();
    return true;
}

function generateServerName(prefix) {
    const cleanPrefix = (prefix || 'Votion-Srv').replace(/[^a-zA-Z0-9_-]/g, '');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return cleanPrefix + '-' + suffix;
}

function updateLaunchReadiness() {
    const $badge = $('#expressReadyStatus');
    if (!$badge.length) return;

    const hasName = !!($('#pName').val() || '').trim();
    const hasOwner = !!$('#pUserId').val();
    const hasAlloc = !!$('#pAllocation').val();
    const hasMem = parseInt($('#pMemory').val() || '0', 10) >= 0 && $('#pMemory').val() !== '';
    const hasDisk = $('#pDisk').val() !== '';

    const missing = [];
    if (!hasName) missing.push('Name');
    if (!hasOwner) missing.push('Owner');
    if (!hasAlloc) missing.push('Port');
    if (!hasMem) missing.push('RAM');
    if (!hasDisk) missing.push('Disk');

    if (missing.length === 0) {
        $badge.html('<span class="label label-success" style="font-size:11px;padding:4px 8px;"><i class="fa fa-check"></i> Ready for 1-Click Launch</span>');
    } else {
        $badge.html('<span class="label label-warning" style="font-size:11px;padding:4px 8px;"><i class="fa fa-info-circle"></i> Missing: ' + missing.join(', ') + '</span>');
    }
}

$(document).on('click', '.votion-preset-card', function () {
    const key = $(this).data('preset');
    const preset = GAME_PRESETS[key];
    if (!preset) return;

    $('.votion-preset-card').removeClass('is-active');
    $(this).addClass('is-active');

    // 1. Server Name & Game Type & Start on Creation
    if (!$('#pName').val().trim() || $('#pName').data('auto-generated')) {
        $('#pName').val(generateServerName(preset.prefix)).data('auto-generated', true);
    }
    $('#pGameType').val(preset.gameType).trigger('change');
    $('#pStartOnCreation').prop('checked', true);

    // 2. Owner shortcut if not chosen yet
    if (!$('#pUserId').val()) {
        assignSelfAsOwner();
    }

    // 3. Resources & Feature Limits
    $('#pMemory').val(preset.memory);
    $('#pSwap').val(preset.swap);
    $('#pDisk').val(preset.disk);
    $('#pCPU').val(preset.cpu);
    $('#pIO').val(preset.io);
    $('#pDatabaseLimit').val(preset.databases);
    $('#pAllocationLimit').val(preset.allocations);
    $('#pBackupLimit').val(preset.backups);

    // 4. Billing & Expiry (+30 days & INR)
    $('#pBillingAmount').val(preset.price);
    $('.set-expiry-btn[data-days="' + preset.days + '"]').trigger('click');

    // 5. Nest & Egg Auto-Match
    const match = findBestEggMatch(preset);
    if (match) {
        $('#pNestId').val(match.nestId).trigger('change');
        $('#pEggId').val(match.eggId).trigger('change');
    }

    // 6. Pick Best Node (first with enough RAM/Disk and free ports, or fallback to current)
    const nodes = Pterodactyl.nodeData || [];
    let chosenNode = getSelectedNodeObj();
    if (!chosenNode || chosenNode.free_memory < preset.memory || (chosenNode.allocations || []).length === 0) {
        const bestWithPorts = nodes.find(function (n) {
            return (n.allocations || []).length > 0 && n.free_memory >= preset.memory && n.free_disk >= preset.disk;
        }) || nodes.find(function (n) {
            return (n.allocations || []).length > 0;
        }) || nodes[0];
        if (bestWithPorts) {
            chosenNode = bestWithPorts;
            $('#pNodeId').val(bestWithPorts.id).trigger('change');
        }
    }

    // 7. Auto-select free allocation OR auto-create a free port if none exists!
    const afterNode = getSelectedNodeObj();
    if (afterNode && afterNode.allocations && afterNode.allocations.length > 0) {
        $('#pAllocation').val(afterNode.allocations[0].id).trigger('change');
        $('#presetSummaryText').html(
            'Preset <strong>' + preset.title + '</strong> applied' + (match ? ' &bull; Egg: <code>' + match.eggName + '</code>' : '') + ' &bull; Port: <code>' + afterNode.allocations[0].text + '</code>'
        );
    } else if (afterNode) {
        $('#presetSummaryText').html('Preset <strong>' + preset.title + '</strong> applied &bull; <span class="text-yellow">No free ports on node — auto-creating port...</span>');
        quickAddAllocationRequest('auto').done(function (res) {
            if (res.created && res.created.length > 0) {
                $('#presetSummaryText').html(
                    'Preset <strong>' + preset.title + '</strong> applied &bull; Created port <code>' + res.created[0].text + '</code>!'
                );
            }
        });
    }

    updateLaunchReadiness();
});

$(document).on('click', '#btnAssignMeOwner', function () {
    assignSelfAsOwner();
});

$(document).on('click', '#btnRandomServerName', function () {
    const gt = $('#pGameType').val();
    const map = { mc: 'Minecraft', fivem: 'FiveM-RP', samp: 'SAMP-City', auto: 'Votion-Srv', other: 'Service' };
    $('#pName').val(generateServerName(map[gt] || 'Server')).data('auto-generated', false);
    updateLaunchReadiness();
});

$(document).on('click', '.votion-tier-btn', function () {
    $('#pMemory').val($(this).data('mem'));
    $('#pCPU').val($(this).data('cpu'));
    $('#pDisk').val($(this).data('disk'));
    $('#pSwap').val(0);
    updateLaunchReadiness();
});

$(document).on('click', '#btnExpressLaunch', function () {
    const $form = $('#createServerForm');
    if (!$('#pName').val().trim()) {
        $('#pName').val(generateServerName('GameServer'));
    }
    if (!$('#pUserId').val()) {
        assignSelfAsOwner();
    }
    if (!$('#pMemory').val()) $('#pMemory').val(2048);
    if (!$('#pDisk').val()) $('#pDisk').val(10240);

    const node = getSelectedNodeObj();
    if (!$('#pAllocation').val() && node) {
        $(this).prop('disabled', true).html('<i class="fa fa-spinner fa-spin"></i> Auto-adding port & Launching...');
        quickAddAllocationRequest('auto').done(function () {
            $form.trigger('submit');
        }).fail(function () {
            $('#btnExpressLaunch').prop('disabled', false).html('<i class="fa fa-bolt"></i> 1-Click Create Server');
        });
        return;
    }

    $form.trigger('submit');
});

$(document).on('input change', '#pName, #pUserId, #pAllocation, #pMemory, #pDisk', function () {
    updateLaunchReadiness();
});
