<?php

namespace Pterodactyl\Http\Controllers\Api\Client\Servers\FiveM;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Permission;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Repositories\Wings\DaemonFileRepository;
use Pterodactyl\Repositories\Wings\DaemonPowerRepository;
use Pterodactyl\Repositories\Wings\DaemonCommandRepository;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;

class FiveMResourcesController extends ClientApiController
{
    public function __construct(
        private DaemonFileRepository $fileRepository,
        private DaemonCommandRepository $commandRepository,
        private DaemonPowerRepository $powerRepository
    ) {
        parent::__construct();
    }

    /**
     * Scan /resources (including bracketed [category] folders) and cross-reference server.cfg.
     */
    public function index(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_READ, $server)) {
            return response()->json(['error' => 'Permission denied: file.read required.'], 403);
        }

        $cfgContent = $this->readCfgSafe($server);
        $cfgState = $this->parseCfgEnsures($cfgContent);

        $resources = [];
        $categories = [];
        $hasResourcesDir = true;

        try {
            $rootEntries = $this->fileRepository->setServer($server)->getDirectory('/resources');
        } catch (\Throwable) {
            $rootEntries = [];
            $hasResourcesDir = false;
        }

        foreach ($rootEntries as $entry) {
            if (!empty($entry['file'])) {
                continue;
            }
            $name = (string) ($entry['name'] ?? '');
            if ($name === '') {
                continue;
            }

            if (str_starts_with($name, '[') && str_ends_with($name, ']')) {
                $categories[] = $name;
                $subPath = "/resources/{$name}";
                try {
                    $subEntries = $this->fileRepository->setServer($server)->getDirectory($subPath);
                } catch (\Throwable) {
                    $subEntries = [];
                }
                foreach ($subEntries as $sub) {
                    if (!empty($sub['file'])) {
                        continue;
                    }
                    $subName = (string) ($sub['name'] ?? '');
                    if ($subName === '') {
                        continue;
                    }
                    $resPath = "{$subPath}/{$subName}";
                    $manifest = $this->detectManifest($server, $resPath);
                    $resources[] = $this->buildResourceRow($subName, $name, $resPath, $manifest, $cfgState);
                }
            } else {
                $resPath = "/resources/{$name}";
                $manifest = $this->detectManifest($server, $resPath);
                $resources[] = $this->buildResourceRow($name, 'root', $resPath, $manifest, $cfgState);
            }
        }

        usort($resources, fn ($a, $b) => strcmp(strtolower($a['name']), strtolower($b['name'])));
        sort($categories);

        return response()->json([
            'success' => true,
            'has_resources_dir' => $hasResourcesDir,
            'has_server_cfg' => $cfgContent !== null,
            'categories' => $categories,
            'ensured_groups' => $cfgState['groups'],
            'resources' => $resources,
            'summary' => [
                'total' => count($resources),
                'enabled' => count(array_filter($resources, fn ($r) => $r['status'] === 'enabled')),
                'disabled' => count(array_filter($resources, fn ($r) => $r['status'] === 'disabled')),
                'unlisted' => count(array_filter($resources, fn ($r) => $r['status'] === 'unlisted')),
            ],
        ]);
    }

    /**
     * Toggle a resource between ensure <name> and #ensure <name> in /server.cfg.
     */
    public function toggle(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_UPDATE, $server)) {
            return response()->json(['error' => 'Permission denied: file.update required.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:120',
            'enable' => 'required|boolean',
        ]);

        $name = trim((string) $validated['name']);
        if (!preg_match('/^[A-Za-z0-9._\-\[\]]+$/', $name)) {
            return response()->json(['error' => 'Invalid resource name.'], 422);
        }

        $cfg = $this->readCfgSafe($server);
        if ($cfg === null) {
            return response()->json(['error' => '/server.cfg not found on this server.'], 404);
        }

        $enable = (bool) $validated['enable'];
        $lines = preg_split("/\r\n|\n|\r/", $cfg);
        $found = false;
        $quoted = preg_quote($name, '/');

        foreach ($lines as &$line) {
            if (preg_match('/^\s*(#?\s*)(ensure|start)\s+' . $quoted . '(\s|$|#)/i', $line, $m)) {
                $directive = strtolower($m[2]);
                $line = $enable ? "{$directive} {$name}" : "#{$directive} {$name}";
                $found = true;
                break;
            }
        }
        unset($line);

        if (!$found) {
            $lines[] = $enable ? "ensure {$name}" : "#ensure {$name}";
        }

        $updated = implode("\n", $lines);
        $this->fileRepository->setServer($server)->putContent('/server.cfg', $updated);

        Activity::event('server:file.write')
            ->subject($server)
            ->property(['file' => '/server.cfg', 'resource' => $name, 'enabled' => $enable])
            ->log();

        return response()->json([
            'success' => true,
            'name' => $name,
            'enabled' => $enable,
            'message' => $enable ? "Enabled '{$name}' in server.cfg." : "Disabled '{$name}' in server.cfg.",
        ]);
    }

    /**
     * Send live FXServer resource console commands (start, stop, restart, refresh).
     */
    public function action(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_CONTROL_CONSOLE, $server)) {
            return response()->json(['error' => 'Permission denied: control.console required.'], 403);
        }

        $validated = $request->validate([
            'action' => 'required|in:start,stop,restart,ensure,refresh',
            'name' => 'nullable|string|max:120',
        ]);

        $act = (string) $validated['action'];
        $name = trim((string) ($validated['name'] ?? ''));

        if ($act !== 'refresh') {
            if ($name === '' || !preg_match('/^[A-Za-z0-9._\-\[\]]+$/', $name)) {
                return response()->json(['error' => 'A valid resource name is required.'], 422);
            }
            $cmd = "{$act} {$name}";
        } else {
            $cmd = 'refresh';
        }

        try {
            $this->commandRepository->setServer($server)->send($cmd);
            Activity::event('server:console.command')
                ->subject($server)
                ->property('command', $cmd)
                ->log();
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Server must be online to run live resource commands.'], 400);
        }

        return response()->json([
            'success' => true,
            'command' => $cmd,
            'message' => "Executed '{$cmd}' on the server console.",
        ]);
    }

    /**
     * Read fxmanifest.lua or __resource.lua for quick inspection.
     */
    public function manifest(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
            return response()->json(['error' => 'Permission denied: file.read-content required.'], 403);
        }

        $validated = $request->validate([
            'path' => 'required|string|max:240',
        ]);

        $path = '/' . ltrim(str_replace('..', '', trim((string) $validated['path'])), '/');
        if (!str_starts_with($path, '/resources/')) {
            return response()->json(['error' => 'Invalid resource path.'], 422);
        }

        foreach (['fxmanifest.lua', '__resource.lua'] as $file) {
            try {
                $content = $this->fileRepository->setServer($server)->getContent("{$path}/{$file}", 131072);
                return response()->json([
                    'success' => true,
                    'file' => $file,
                    'path' => "{$path}/{$file}",
                    'content' => $content,
                ]);
            } catch (\Throwable) {
                continue;
            }
        }

        return response()->json(['error' => 'No fxmanifest.lua or __resource.lua found in this resource folder.'], 404);
    }

    /**
     * Generate a beginner-friendly starter FiveM resource inside /resources/[custom]/<name>/.
     */
    public function create(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_CREATE, $server)) {
            return response()->json(['error' => 'Permission denied: file.create required.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:48',
            'description' => 'nullable|string|max:160',
            'author' => 'nullable|string|max:60',
            'category' => 'nullable|string|max:36',
            'auto_ensure' => 'boolean',
        ]);

        $name = strtolower(preg_replace('/[^a-zA-Z0-9_\-]/', '_', trim((string) $validated['name'])));
        if ($name === '') {
            return response()->json(['error' => 'Please enter a valid resource folder name.'], 422);
        }

        $catRaw = trim((string) ($validated['category'] ?? '[custom]'));
        $catRaw = preg_replace('/[^a-zA-Z0-9_\-\[\]]/', '', $catRaw) ?: '[custom]';
        if (!str_starts_with($catRaw, '[')) {
            $catRaw = "[{$catRaw}";
        }
        if (!str_ends_with($catRaw, ']')) {
            $catRaw = "{$catRaw}]";
        }

        $author = addslashes(trim((string) ($validated['author'] ?? 'Server Owner')));
        $desc = addslashes(trim((string) ($validated['description'] ?? 'Starter FiveM resource created with Lunar Panel')));

        $repo = $this->fileRepository->setServer($server);

        try {
            $repo->createDirectory('resources', '/');
        } catch (\Throwable) {}
        try {
            $repo->createDirectory($catRaw, '/resources');
        } catch (\Throwable) {}
        try {
            $repo->createDirectory($name, "/resources/{$catRaw}");
        } catch (\Throwable) {}

        $base = "/resources/{$catRaw}/{$name}";

        $fxmanifest = <<<LUA
fx_version 'cerulean'
game 'gta5'
lua54 'yes'

author '{$author}'
description '{$desc}'
version '1.0.0'

client_scripts {
    'client.lua'
}

server_scripts {
    'server.lua'
}
LUA;

        $clientLua = <<<LUA
-- Client-side script for {$name}
RegisterCommand('{$name}', function()
    TriggerEvent('chat:addMessage', {
        color = { 16, 232, 168 },
        multiline = true,
        args = { '[{$name}]', 'Hello from your new FiveM resource!' }
    })
end, false)
LUA;

        $serverLua = <<<LUA
-- Server-side script for {$name}
AddEventHandler('onResourceStart', function(resourceName)
    if GetCurrentResourceName() ~= resourceName then return end
    print('^2[{$name}]^7 Resource started successfully!')
end)
LUA;

        $repo->putContent("{$base}/fxmanifest.lua", $fxmanifest . "\n");
        $repo->putContent("{$base}/client.lua", $clientLua . "\n");
        $repo->putContent("{$base}/server.lua", $serverLua . "\n");

        if (!empty($validated['auto_ensure'])) {
            $cfg = $this->readCfgSafe($server);
            if ($cfg !== null && !preg_match('/^\s*(ensure|start)\s+' . preg_quote($name, '/') . '(\s|$)/im', $cfg)) {
                $repo->putContent('/server.cfg', rtrim($cfg) . "\nensure {$name}\n");
            }
        }

        Activity::event('server:file.create-directory')
            ->subject($server)
            ->property(['name' => $name, 'directory' => "/resources/{$catRaw}"])
            ->log();

        return response()->json([
            'success' => true,
            'path' => $base,
            'name' => $name,
            'message' => "Starter resource '{$name}' created in {$base}. Run 'refresh' and 'ensure {$name}' to load it!",
        ]);
    }

    /**
     * Read & parse /server.cfg for the Visual Editor.
     */
    public function getCfg(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
            return response()->json(['error' => 'Permission denied: file.read-content required.'], 403);
        }

        $raw = $this->readCfgSafe($server);
        $exists = $raw !== null;
        $raw = $raw ?? $this->defaultCfgTemplate($server);

        return response()->json([
            'success' => true,
            'file_exists' => $exists,
            'raw' => $raw,
            'settings' => $this->parseCfgSettings($raw),
        ]);
    }

    /**
     * Save visual settings back into /server.cfg while preserving comments & unknown directives.
     */
    public function saveCfg(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_UPDATE, $server)) {
            return response()->json(['error' => 'Permission denied: file.update required.'], 403);
        }

        $validated = $request->validate([
            'settings' => 'required|array',
            'restart_server' => 'boolean',
        ]);

        $raw = $this->readCfgSafe($server) ?? $this->defaultCfgTemplate($server);
        $updated = $this->applyCfgSettings($raw, $validated['settings']);

        $this->fileRepository->setServer($server)->putContent('/server.cfg', $updated);

        Activity::event('server:file.write')
            ->subject($server)
            ->property('file', '/server.cfg')
            ->log();

        if (!empty($validated['restart_server']) && $request->user()->can(Permission::ACTION_CONTROL_RESTART, $server)) {
            try {
                $this->powerRepository->setServer($server)->send('restart');
            } catch (\Throwable) {}
        }

        return response()->json([
            'success' => true,
            'raw' => $updated,
            'settings' => $this->parseCfgSettings($updated),
            'message' => !empty($validated['restart_server'])
                ? 'Saved /server.cfg and sent restart signal!'
                : 'Saved /server.cfg successfully!',
        ]);
    }

    /**
     * Save raw /server.cfg content directly.
     */
    public function saveCfgRaw(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_UPDATE, $server)) {
            return response()->json(['error' => 'Permission denied: file.update required.'], 403);
        }

        $validated = $request->validate([
            'content' => 'required|string',
            'restart_server' => 'boolean',
        ]);

        $content = (string) $validated['content'];
        $this->fileRepository->setServer($server)->putContent('/server.cfg', $content);

        Activity::event('server:file.write')
            ->subject($server)
            ->property('file', '/server.cfg')
            ->log();

        if (!empty($validated['restart_server']) && $request->user()->can(Permission::ACTION_CONTROL_RESTART, $server)) {
            try {
                $this->powerRepository->setServer($server)->send('restart');
            } catch (\Throwable) {}
        }

        return response()->json([
            'success' => true,
            'settings' => $this->parseCfgSettings($content),
            'message' => !empty($validated['restart_server'])
                ? 'Raw /server.cfg saved and server restarting!'
                : 'Raw /server.cfg saved successfully!',
        ]);
    }

    /**
     * Beginner Setup Hub & automated live health check.
     */
    public function setup(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_FILE_READ, $server)) {
            return response()->json(['error' => 'Permission denied.'], 403);
        }

        $cfgRaw = $this->readCfgSafe($server);
        $hasCfg = $cfgRaw !== null;
        $settings = $hasCfg ? $this->parseCfgSettings($cfgRaw) : [];

        $versionVar = $server->variables()->where('env_variable', 'FIVEM_VERSION')->first();
        $licenseVar = $server->variables()->where('env_variable', 'FIVEM_LICENSE')->first();
        $licenseFromVar = $licenseVar ? trim((string) ($licenseVar->pivot->variable_value ?? '')) : '';
        $licenseFromCfg = trim((string) ($settings['sv_licenseKey'] ?? ''));
        $hasLicense = ($licenseFromCfg !== '' && !str_contains(strtolower($licenseFromCfg), 'changeme') && !str_contains(strtolower($licenseFromCfg), 'your_'))
            || ($licenseFromVar !== '' && !str_contains(strtolower($licenseFromVar), 'changeme'));

        $hasResourcesDir = false;
        $resourceCount = 0;
        try {
            $entries = $this->fileRepository->setServer($server)->getDirectory('/resources');
            $hasResourcesDir = true;
            $resourceCount = count(array_filter($entries, fn ($e) => empty($e['file'])));
        } catch (\Throwable) {}

        $hasMysqlString = $hasCfg && (bool) preg_match('/^\s*set\s+mysql_connection_string\s+/im', $cfgRaw);
        $dbCount = $server->databases()->count();
        $onesync = strtolower(trim((string) ($settings['onesync'] ?? '')));
        $artifactVer = $versionVar ? trim((string) ($versionVar->pivot->variable_value ?? $versionVar->default_value)) : '';

        $checks = [
            [
                'id' => 'server_cfg',
                'title' => 'server.cfg Configuration File',
                'ok' => $hasCfg,
                'level' => $hasCfg ? 'ok' : 'warn',
                'detail' => $hasCfg
                    ? 'Found /server.cfg ready to edit visually.'
                    : 'No /server.cfg detected yet. Open the server.cfg Editor to create one in 1 click.',
                'action_label' => $hasCfg ? 'Edit server.cfg' : 'Create server.cfg',
                'action_route' => "/server/{$server->uuidShort}/fivem/cfg",
            ],
            [
                'id' => 'license_key',
                'title' => 'Cfx.re License Key',
                'ok' => $hasLicense,
                'level' => $hasLicense ? 'ok' : 'error',
                'detail' => $hasLicense
                    ? 'A valid FiveM license key is configured.'
                    : 'Required to start your FiveM server. Generate a free key on portal.cfx.re and paste it in server.cfg or Startup.',
                'action_label' => 'Set License Key',
                'action_route' => "/server/{$server->uuidShort}/fivem/cfg",
                'external_url' => 'https://portal.cfx.re/assets/registration-keys',
            ],
            [
                'id' => 'resources',
                'title' => 'Resources Folder',
                'ok' => $hasResourcesDir && $resourceCount > 0,
                'level' => ($hasResourcesDir && $resourceCount > 0) ? 'ok' : 'warn',
                'detail' => $hasResourcesDir
                    ? "Detected {$resourceCount} item(s) inside /resources."
                    : 'No /resources directory found yet. Create a starter resource to get going fast!',
                'action_label' => 'Manage Resources',
                'action_route' => "/server/{$server->uuidShort}/fivem/resources",
            ],
            [
                'id' => 'artifact',
                'title' => 'FXServer Artifact Version',
                'ok' => $artifactVer !== '',
                'level' => $artifactVer !== '' ? 'ok' : 'warn',
                'detail' => $artifactVer !== ''
                    ? "Configured build: {$artifactVer}"
                    : 'Check the Artifacts Manager to pin the Recommended Linux FXServer build.',
                'action_label' => 'Manage Artifacts',
                'action_route' => "/server/{$server->uuidShort}/fivem/artifacts",
            ],
            [
                'id' => 'onesync',
                'title' => 'OneSync Infinity (Recommended)',
                'ok' => in_array($onesync, ['on', 'legacy'], true),
                'level' => in_array($onesync, ['on', 'legacy'], true) ? 'ok' : 'info',
                'detail' => in_array($onesync, ['on', 'legacy'], true)
                    ? "OneSync is set to '{$onesync}' (supports modern QBCore/ESX & 48+ players)."
                    : 'Enable OneSync in server.cfg for >32 players and better entity syncing.',
                'action_label' => 'Configure OneSync',
                'action_route' => "/server/{$server->uuidShort}/fivem/cfg",
            ],
            [
                'id' => 'database',
                'title' => 'MySQL Database (QBCore / ESX)',
                'ok' => $hasMysqlString || $dbCount > 0,
                'level' => ($hasMysqlString || $dbCount > 0) ? 'ok' : 'info',
                'detail' => $hasMysqlString
                    ? 'mysql_connection_string is configured in /server.cfg.'
                    : ($dbCount > 0
                        ? "You have {$dbCount} database(s) created. Remember to link the connection string inside /server.cfg."
                        : 'Optional for standalone servers; required for RP frameworks like QBCore or ESX.'),
                'action_label' => 'Open Databases',
                'action_route' => "/server/{$server->uuidShort}/databases",
            ],
        ];

        $passed = count(array_filter($checks, fn ($c) => $c['ok']));

        return response()->json([
            'success' => true,
            'score' => count($checks) > 0 ? (int) round(($passed / count($checks)) * 100) : 0,
            'passed' => $passed,
            'total' => count($checks),
            'txadmin_url' => $server->getTxAdminUrl(),
            'txadmin_port' => $server->getTxAdminPort(),
            'checks' => $checks,
        ]);
    }

    protected function readCfgSafe(Server $server): ?string
    {
        try {
            return $this->fileRepository->setServer($server)->getContent('/server.cfg', 524288);
        } catch (\Throwable) {
            return null;
        }
    }

    protected function detectManifest(Server $server, string $resourcePath): ?string
    {
        try {
            $files = $this->fileRepository->setServer($server)->getDirectory($resourcePath);
            $names = array_map(fn ($f) => strtolower((string) ($f['name'] ?? '')), $files);
            if (in_array('fxmanifest.lua', $names, true)) {
                return 'fxmanifest.lua';
            }
            if (in_array('__resource.lua', $names, true)) {
                return '__resource.lua';
            }
        } catch (\Throwable) {}
        return null;
    }

    protected function parseCfgEnsures(?string $cfg): array
    {
        $enabled = [];
        $disabled = [];
        $groups = [];

        if ($cfg === null) {
            return ['enabled' => [], 'disabled' => [], 'groups' => []];
        }

        foreach (preg_split("/\r\n|\n|\r/", $cfg) as $line) {
            if (preg_match('/^\s*(#?)\s*(ensure|start)\s+("?)([A-Za-z0-9._\-\[\]]+)\3/i', $line, $m)) {
                $isCommented = $m[1] === '#';
                $target = $m[4];
                if (str_starts_with($target, '[') && str_ends_with($target, ']')) {
                    $groups[$target] = !$isCommented;
                } elseif ($isCommented) {
                    $disabled[$target] = true;
                } else {
                    $enabled[$target] = true;
                }
            }
        }

        return ['enabled' => $enabled, 'disabled' => $disabled, 'groups' => $groups];
    }

    protected function buildResourceRow(string $name, string $category, string $path, ?string $manifest, array $cfgState): array
    {
        $status = 'unlisted';
        if (!empty($cfgState['enabled'][$name])) {
            $status = 'enabled';
        } elseif (!empty($cfgState['disabled'][$name])) {
            $status = 'disabled';
        } elseif ($category !== 'root' && array_key_exists($category, $cfgState['groups'])) {
            $status = $cfgState['groups'][$category] ? 'enabled' : 'disabled';
        }

        return [
            'name' => $name,
            'category' => $category,
            'path' => $path,
            'manifest' => $manifest,
            'status' => $status,
            'via_category' => $category !== 'root' && empty($cfgState['enabled'][$name]) && empty($cfgState['disabled'][$name]) && array_key_exists($category, $cfgState['groups']),
        ];
    }

    protected function parseCfgSettings(string $raw): array
    {
        $keys = [
            'sv_hostname', 'sv_maxclients', 'onesync', 'sv_enforceGameBuild',
            'sv_licenseKey', 'steam_webApiKey', 'sv_scriptHookAllowed', 'sv_pureLevel',
            'tags', 'locale', 'banner_detail', 'banner_connecting',
            'sv_projectName', 'sv_projectDesc',
        ];
        $out = [];
        foreach ($keys as $k) {
            $out[$k] = '';
        }

        foreach (preg_split("/\r\n|\n|\r/", $raw) as $line) {
            $trim = trim($line);
            if ($trim === '' || str_starts_with($trim, '#')) {
                continue;
            }
            if (preg_match('/^(?:sets?\s+)?([A-Za-z0-9_]+)\s+(?:"((?:[^"\\\\]|\\\\.)*)"|([^\s#]+))/', $trim, $m)) {
                $k = $m[1];
                $v = isset($m[2]) && $m[2] !== '' ? stripcslashes($m[2]) : ($m[3] ?? '');
                if (in_array($k, $keys, true)) {
                    $out[$k] = $v;
                }
            }
        }

        return $out;
    }

    protected function applyCfgSettings(string $raw, array $settings): string
    {
        $setsDirectives = ['sv_projectName', 'sv_projectDesc', 'tags', 'locale', 'banner_detail', 'banner_connecting'];
        $quotedKeys = ['sv_hostname', 'sv_projectName', 'sv_projectDesc', 'tags', 'locale', 'banner_detail', 'banner_connecting', 'sv_licenseKey', 'steam_webApiKey'];
        $allowed = [
            'sv_hostname', 'sv_maxclients', 'onesync', 'sv_enforceGameBuild',
            'sv_licenseKey', 'steam_webApiKey', 'sv_scriptHookAllowed', 'sv_pureLevel',
            'tags', 'locale', 'banner_detail', 'banner_connecting',
            'sv_projectName', 'sv_projectDesc',
        ];

        $lines = preg_split("/\r\n|\n|\r/", $raw);
        $updatedKeys = [];

        foreach ($lines as &$line) {
            if (preg_match('/^\s*(?:sets?\s+)?([A-Za-z0-9_]+)\s+/', $line, $m)) {
                $k = $m[1];
                if (in_array($k, $allowed, true) && array_key_exists($k, $settings)) {
                    $val = trim((string) $settings[$k]);
                    $prefix = in_array($k, $setsDirectives, true) ? 'sets ' : ($k === 'onesync' ? 'set ' : '');
                    $formatted = in_array($k, $quotedKeys, true)
                        ? '"' . str_replace('"', '\\"', $val) . '"'
                        : $val;
                    $line = "{$prefix}{$k} {$formatted}";
                    $updatedKeys[$k] = true;
                }
            }
        }
        unset($line);

        foreach ($allowed as $k) {
            if (isset($updatedKeys[$k]) || !array_key_exists($k, $settings)) {
                continue;
            }
            $val = trim((string) $settings[$k]);
            if ($val === '') {
                continue;
            }
            $prefix = in_array($k, $setsDirectives, true) ? 'sets ' : ($k === 'onesync' ? 'set ' : '');
            $formatted = in_array($k, $quotedKeys, true)
                ? '"' . str_replace('"', '\\"', $val) . '"'
                : $val;
            $lines[] = "{$prefix}{$k} {$formatted}";
        }

        return implode("\n", $lines) . "\n";
    }

    protected function defaultCfgTemplate(Server $server): string
    {
        $name = str_replace('"', '', $server->name);
        return <<<CFG
# Generated by Lunar Panel FiveM Setup Hub
endpoint_add_tcp "0.0.0.0:30120"
endpoint_add_udp "0.0.0.0:30120"

sv_hostname "{$name} | Powered by Lunar Cloud"
sets sv_projectName "{$name}"
sets sv_projectDesc "Hosted on Lunar Cloud"
sets tags "roleplay, custom"
sets locale "en-US"

sv_maxclients 48
set onesync on
sv_enforceGameBuild 3095
sv_scriptHookAllowed 0

# Paste your free Cfx.re license key from https://portal.cfx.re
sv_licenseKey "changeme"

# Default resources
ensure mapmanager
ensure chat
ensure spawnmanager
ensure sessionmanager
ensure basic-gamemode
ensure hardcap
CFG;
    }
}
