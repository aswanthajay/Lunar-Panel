<?php

namespace Pterodactyl\Http\Controllers\Api\Client\Servers;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Permission;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Repositories\Wings\DaemonFileRepository;
use Pterodactyl\Repositories\Wings\DaemonPowerRepository;
use Pterodactyl\Repositories\Wings\DaemonServerRepository;
use Pterodactyl\Repositories\Wings\DaemonCommandRepository;
use Pterodactyl\Services\Servers\StartupCommandService;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;

class ServerMcpController extends ClientApiController
{
    public function __construct(
        private DaemonFileRepository $fileRepository,
        private DaemonServerRepository $serverRepository,
        private DaemonPowerRepository $powerRepository,
        private DaemonCommandRepository $commandRepository,
        private StartupCommandService $startupCommandService
    ) {
        parent::__construct();
    }

    /**
     * Handle Streamable HTTP MCP JSON-RPC 2.0 requests for a single server.
     */
    public function handle(Request $request, Server $server): JsonResponse|Response
    {
        if ($request->isMethod('GET')) {
            return response()->json([
                'ok' => true,
                'protocol' => 'mcp',
                'transport' => 'streamable-http',
                'server' => [
                    'identifier' => $server->uuidShort,
                    'name' => $server->name,
                ],
                'message' => 'Send MCP JSON-RPC 2.0 requests via POST.',
            ], 405, ['Allow' => 'POST, DELETE']);
        }

        if ($request->isMethod('DELETE')) {
            return response('', 204);
        }

        $payload = json_decode((string) $request->getContent(), true);
        if (!is_array($payload) || empty($payload['method'])) {
            return response()->json([
                'jsonrpc' => '2.0',
                'id' => $payload['id'] ?? null,
                'error' => ['code' => -32600, 'message' => 'Invalid JSON-RPC 2.0 request.'],
            ], 400);
        }

        $id = $payload['id'] ?? null;
        $method = (string) $payload['method'];
        $params = is_array($payload['params'] ?? null) ? $payload['params'] : [];

        // Notifications (no id) -> 202 Accepted
        if (!array_key_exists('id', $payload) || $id === null) {
            return response('', 202);
        }

        switch ($method) {
            case 'initialize':
                return $this->rpcResult($id, [
                    'protocolVersion' => '2024-11-05',
                    'capabilities' => [
                        'tools' => ['listChanged' => false],
                    ],
                    'serverInfo' => [
                        'name' => 'lunar-panel-' . $server->uuidShort,
                        'version' => '1.0.0',
                    ],
                    'instructions' => "You are connected to Lunar-Panel server '{$server->name}' ({$server->uuidShort}) via MCP. Use list_files, read_file, write_file, read_console_tail, send_console_command, and send_power_action to develop and manage this server.",
                ]);

            case 'ping':
                return $this->rpcResult($id, (object) []);

            case 'tools/list':
                return $this->rpcResult($id, [
                    'tools' => $this->availableTools($request, $server),
                ]);

            case 'tools/call':
                $toolName = (string) ($params['name'] ?? '');
                $args = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
                $result = $this->callTool($request, $server, $toolName, $args);
                $this->recordActivity($server, $toolName, $args, empty($result['isError']));
                return $this->rpcResult($id, $result);

            default:
                return response()->json([
                    'jsonrpc' => '2.0',
                    'id' => $id,
                    'error' => ['code' => -32601, 'message' => "Method not found: {$method}"],
                ], 200);
        }
    }

    /**
     * Return recent MCP tool calls for the live feed inside Connect AI.
     */
    public function activity(Request $request, Server $server): JsonResponse
    {
        $entries = Cache::get($this->activityCacheKey($server), []);
        return response()->json([
            'ok' => true,
            'entries' => is_array($entries) ? array_values($entries) : [],
        ]);
    }

    protected function availableTools(Request $request, Server $server): array
    {
        $user = $request->user();
        $tools = [];

        $tools[] = [
            'name' => 'get_server_status',
            'description' => 'Get live server power state, CPU/RAM/disk usage, uptime, node name, and primary allocation.',
            'inputSchema' => [
                'type' => 'object',
                'properties' => (object) [],
            ],
        ];

        if ($user->can(Permission::ACTION_FILE_READ, $server)) {
            $tools[] = [
                'name' => 'list_files',
                'description' => 'List files and directories inside the server container.',
                'inputSchema' => [
                    'type' => 'object',
                    'properties' => [
                        'directory' => ['type' => 'string', 'description' => 'Directory path relative to /home/container (default "/")'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
            $tools[] = [
                'name' => 'read_file',
                'description' => 'Read the contents of a text/config/code file on the server.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['file'],
                    'properties' => [
                        'file' => ['type' => 'string', 'description' => 'File path (e.g. "/server.properties" or "/plugins/config.yml")'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_CREATE, $server) || $user->can(Permission::ACTION_FILE_UPDATE, $server)) {
            $tools[] = [
                'name' => 'write_file',
                'description' => 'Create or overwrite a file on the server with new content.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['file', 'content'],
                    'properties' => [
                        'file' => ['type' => 'string', 'description' => 'Target file path (e.g. "/index.js")'],
                        'content' => ['type' => 'string', 'description' => 'Full UTF-8 file content to write'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_UPDATE, $server)) {
            $tools[] = [
                'name' => 'edit_file',
                'description' => 'Safely patch an existing text/config file using targeted search-and-replace instead of overwriting the whole file.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['file', 'search', 'replace'],
                    'properties' => [
                        'file' => ['type' => 'string', 'description' => 'Target file path (e.g. "/server.properties", "/plugins/config.yml", "/server.cfg")'],
                        'search' => ['type' => 'string', 'description' => 'Exact existing text to find (include enough surrounding lines to be unique)'],
                        'replace' => ['type' => 'string', 'description' => 'Replacement text'],
                        'replace_all' => ['type' => 'boolean', 'description' => 'Replace all occurrences instead of requiring a unique match (default false)'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_CREATE, $server)) {
            $tools[] = [
                'name' => 'create_directory',
                'description' => 'Create a new directory on the server.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['name'],
                    'properties' => [
                        'root' => ['type' => 'string', 'description' => 'Parent directory (default "/")'],
                        'name' => ['type' => 'string', 'description' => 'New directory name'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_UPDATE, $server)) {
            $tools[] = [
                'name' => 'rename_file',
                'description' => 'Rename or move a file/directory on the server.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['from', 'to'],
                    'properties' => [
                        'root' => ['type' => 'string', 'description' => 'Base directory (default "/")'],
                        'from' => ['type' => 'string', 'description' => 'Current name/path relative to root'],
                        'to' => ['type' => 'string', 'description' => 'New name/path relative to root'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_FILE_DELETE, $server)) {
            $tools[] = [
                'name' => 'delete_files',
                'description' => 'Delete one or more files/directories on the server.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['files'],
                    'properties' => [
                        'root' => ['type' => 'string', 'description' => 'Parent directory (default "/")'],
                        'files' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'List of file/folder names to delete'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_CONTROL_CONSOLE, $server) || $user->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
            $tools[] = [
                'name' => 'read_console_tail',
                'description' => 'Read the latest console output lines (with secrets redacted).',
                'inputSchema' => [
                    'type' => 'object',
                    'properties' => [
                        'lines' => ['type' => 'integer', 'description' => 'Number of recent lines (default 60, max 200)'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_CONTROL_CONSOLE, $server)) {
            $tools[] = [
                'name' => 'send_console_command',
                'description' => 'Send a command to the running server console.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['command'],
                    'properties' => [
                        'command' => ['type' => 'string', 'description' => 'Console command to execute'],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_CONTROL_START, $server)
            || $user->can(Permission::ACTION_CONTROL_STOP, $server)
            || $user->can(Permission::ACTION_CONTROL_RESTART, $server)) {
            $tools[] = [
                'name' => 'send_power_action',
                'description' => 'Send a power signal (start, stop, restart, kill) to the server.',
                'inputSchema' => [
                    'type' => 'object',
                    'required' => ['signal'],
                    'properties' => [
                        'signal' => ['type' => 'string', 'enum' => ['start', 'stop', 'restart', 'kill']],
                    ],
                ],
            ];
        }

        if ($user->can(Permission::ACTION_STARTUP_READ, $server)) {
            $tools[] = [
                'name' => 'get_startup_variables',
                'description' => 'Inspect server startup command, docker image, and viewable egg variables.',
                'inputSchema' => [
                    'type' => 'object',
                    'properties' => (object) [],
                ],
            ];
        }

        return $tools;
    }

    protected function callTool(Request $request, Server $server, string $name, array $args): array
    {
        $user = $request->user();

        try {
            switch ($name) {
                case 'get_server_status': {
                    $details = $this->serverRepository->setServer($server)->getDetails();
                    $alloc = $server->allocation;
                    $out = [
                        'identifier' => $server->uuidShort,
                        'name' => $server->name,
                        'node' => $server->node?->name,
                        'state' => $details['state'] ?? 'unknown',
                        'is_suspended' => $server->isSuspended(),
                        'address' => $alloc ? (($alloc->ip_alias ?: $alloc->ip) . ':' . $alloc->port) : null,
                        'resources' => $details['utilization'] ?? [],
                    ];
                    return $this->toolText(json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
                }

                case 'list_files': {
                    if (!$user->can(Permission::ACTION_FILE_READ, $server)) {
                        return $this->toolError('Permission denied: file.read required.');
                    }
                    $dir = (string) ($args['directory'] ?? '/');
                    $items = $this->fileRepository->setServer($server)->getDirectory($dir);
                    $mapped = array_map(fn ($item) => [
                        'name' => $item['name'] ?? '',
                        'type' => !empty($item['file']) ? 'file' : 'directory',
                        'size' => $item['size'] ?? 0,
                        'modified_at' => $item['modified'] ?? null,
                    ], $items);
                    return $this->toolText(json_encode(['directory' => $dir, 'entries' => $mapped], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
                }

                case 'read_file': {
                    if (!$user->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
                        return $this->toolError('Permission denied: file.read-content required.');
                    }
                    $file = trim((string) ($args['file'] ?? ''));
                    if ($file === '') {
                        return $this->toolError('Parameter "file" is required.');
                    }
                    $content = $this->fileRepository->setServer($server)->getContent(
                        $file,
                        config('pterodactyl.files.max_edit_size')
                    );
                    return $this->toolText($content);
                }

                case 'write_file': {
                    if (!$user->can(Permission::ACTION_FILE_CREATE, $server) && !$user->can(Permission::ACTION_FILE_UPDATE, $server)) {
                        return $this->toolError('Permission denied: file.create or file.update required.');
                    }
                    $file = trim((string) ($args['file'] ?? ''));
                    if ($file === '' || !array_key_exists('content', $args)) {
                        return $this->toolError('Parameters "file" and "content" are required.');
                    }
                    $this->fileRepository->setServer($server)->putContent($file, (string) $args['content']);
                    Activity::event('server:file.write')->property('file', $file)->log();
                    return $this->toolText("Successfully wrote {$file}.");
                }

                case 'edit_file': {
                    if (!$user->can(Permission::ACTION_FILE_UPDATE, $server)) {
                        return $this->toolError('Permission denied: file.update required.');
                    }
                    $file = trim((string) ($args['file'] ?? ''));
                    $search = (string) ($args['search'] ?? '');
                    $replace = (string) ($args['replace'] ?? '');
                    $replaceAll = (bool) ($args['replace_all'] ?? false);
                    if ($file === '' || $search === '' || !array_key_exists('replace', $args)) {
                        return $this->toolError('Parameters "file", "search", and "replace" are required.');
                    }
                    $content = $this->fileRepository->setServer($server)->getContent(
                        $file,
                        config('pterodactyl.files.max_edit_size')
                    );
                    $matches = substr_count($content, $search);
                    if ($matches === 0) {
                        return $this->toolError("Search text not found in {$file}.");
                    }
                    if ($matches > 1 && !$replaceAll) {
                        return $this->toolError("Search text matched {$matches} locations in {$file}. Provide more surrounding context to make it unique, or set replace_all: true.");
                    }
                    if ($replaceAll) {
                        $updated = str_replace($search, $replace, $content, $count);
                    } else {
                        $pos = strpos($content, $search);
                        $updated = substr_replace($content, $replace, $pos, strlen($search));
                        $count = 1;
                    }
                    $this->fileRepository->setServer($server)->putContent($file, $updated);
                    Activity::event('server:file.write')->property('file', $file)->log();
                    return $this->toolText("Patched {$file} ({$count} replacement" . ($count === 1 ? '' : 's') . ").");
                }

                case 'create_directory': {
                    if (!$user->can(Permission::ACTION_FILE_CREATE, $server)) {
                        return $this->toolError('Permission denied: file.create required.');
                    }
                    $dirName = trim((string) ($args['name'] ?? ''));
                    $root = (string) ($args['root'] ?? '/');
                    if ($dirName === '') {
                        return $this->toolError('Parameter "name" is required.');
                    }
                    $this->fileRepository->setServer($server)->createDirectory($dirName, $root);
                    Activity::event('server:file.create-directory')->property(['name' => $dirName, 'directory' => $root])->log();
                    return $this->toolText("Created directory {$dirName} in {$root}.");
                }

                case 'rename_file': {
                    if (!$user->can(Permission::ACTION_FILE_UPDATE, $server)) {
                        return $this->toolError('Permission denied: file.update required.');
                    }
                    $root = (string) ($args['root'] ?? '/');
                    $from = trim((string) ($args['from'] ?? ''));
                    $to = trim((string) ($args['to'] ?? ''));
                    if ($from === '' || $to === '') {
                        return $this->toolError('Parameters "from" and "to" are required.');
                    }
                    $this->fileRepository->setServer($server)->renameFiles($root, [['from' => $from, 'to' => $to]]);
                    Activity::event('server:file.rename')->property('files', [['from' => $from, 'to' => $to]])->log();
                    return $this->toolText("Renamed {$from} to {$to} in {$root}.");
                }

                case 'delete_files': {
                    if (!$user->can(Permission::ACTION_FILE_DELETE, $server)) {
                        return $this->toolError('Permission denied: file.delete required.');
                    }
                    $root = (string) ($args['root'] ?? '/');
                    $files = is_array($args['files'] ?? null) ? array_values(array_filter($args['files'], 'is_string')) : [];
                    if (empty($files)) {
                        return $this->toolError('Parameter "files" (non-empty string array) is required.');
                    }
                    $this->fileRepository->setServer($server)->deleteFiles($root, $files);
                    Activity::event('server:file.delete')->property(['files' => $files, 'directory' => $root])->log();
                    return $this->toolText('Deleted: ' . implode(', ', $files));
                }

                case 'read_console_tail': {
                    if (!$user->can(Permission::ACTION_CONTROL_CONSOLE, $server) && !$user->can(Permission::ACTION_FILE_READ_CONTENT, $server)) {
                        return $this->toolError('Permission denied: control.console or file.read-content required.');
                    }
                    $lines = max(1, min(200, (int) ($args['lines'] ?? 60)));
                    $logs = $this->serverRepository->setServer($server)->getLogs($lines);
                    $data = $logs['data'] ?? $logs;
                    $text = is_array($data) ? implode("\n", array_map('strval', $data)) : (string) $data;
                    return $this->toolText($this->redactSecrets($text));
                }

                case 'send_console_command': {
                    if (!$user->can(Permission::ACTION_CONTROL_CONSOLE, $server)) {
                        return $this->toolError('Permission denied: control.console required.');
                    }
                    $command = trim((string) ($args['command'] ?? ''));
                    if ($command === '') {
                        return $this->toolError('Parameter "command" is required.');
                    }
                    $this->commandRepository->setServer($server)->send($command);
                    Activity::event('server:console.command')->property('command', $command)->log();
                    return $this->toolText("Command sent: {$command}");
                }

                case 'send_power_action': {
                    $signal = strtolower(trim((string) ($args['signal'] ?? '')));
                    $permMap = [
                        'start' => Permission::ACTION_CONTROL_START,
                        'stop' => Permission::ACTION_CONTROL_STOP,
                        'restart' => Permission::ACTION_CONTROL_RESTART,
                        'kill' => Permission::ACTION_CONTROL_STOP,
                    ];
                    if (!isset($permMap[$signal])) {
                        return $this->toolError('Invalid signal. Use start, stop, restart, or kill.');
                    }
                    if (!$user->can($permMap[$signal], $server)) {
                        return $this->toolError("Permission denied: {$permMap[$signal]} required.");
                    }
                    $this->powerRepository->setServer($server)->send($signal);
                    Activity::event("server:power.{$signal}")->log();
                    return $this->toolText("Power signal '{$signal}' sent.");
                }

                case 'get_startup_variables': {
                    if (!$user->can(Permission::ACTION_STARTUP_READ, $server)) {
                        return $this->toolError('Permission denied: startup.read required.');
                    }
                    $startup = $this->startupCommandService->handle($server, false);
                    $vars = $server->variables->where('user_viewable', true)->map(fn ($v) => [
                        'env_variable' => $v->env_variable,
                        'value' => $this->isSensitiveVar($v->env_variable) ? '[REDACTED]' : $v->server_value,
                    ])->values()->all();
                    return $this->toolText(json_encode([
                        'docker_image' => $server->image,
                        'startup_command' => $this->redactSecrets($startup),
                        'variables' => $vars,
                    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
                }

                default:
                    return $this->toolError("Unknown tool: {$name}");
            }
        } catch (\Throwable $e) {
            return $this->toolError($e->getMessage());
        }
    }

    protected function isSensitiveVar(string $key): bool
    {
        return (bool) preg_match('/(SECRET|TOKEN|PASSWORD|PASS|KEY|WEBHOOK)/i', $key);
    }

    protected function redactSecrets(string $text): string
    {
        $patterns = [
            '/(ptla_|ptlc_)[A-Za-z0-9]{16,}/' => '$1[REDACTED]',
            '/(Authorization:\s*Bearer\s+)[^\s"\']+/i' => '$1[REDACTED]',
            '/((?:DB_PASSWORD|DISCORD_TOKEN|BOT_TOKEN|API_KEY|SHARED_SECRET|SECRET_KEY)\s*[=:]\s*)[^\s"\']+/i' => '$1[REDACTED]',
        ];

        return preg_replace(array_keys($patterns), array_values($patterns), $text) ?? $text;
    }

    protected function activityCacheKey(Server $server): string
    {
        return 'mcp_activity:' . $server->uuid;
    }

    protected function summarizeTarget(string $tool, array $args): string
    {
        $raw = match ($tool) {
            'list_files' => (string) ($args['directory'] ?? '/'),
            'read_file', 'write_file', 'edit_file' => (string) ($args['file'] ?? ''),
            'create_directory' => rtrim((string) ($args['root'] ?? '/'), '/') . '/' . ltrim((string) ($args['name'] ?? ''), '/'),
            'rename_file' => (string) ($args['from'] ?? '') . ' -> ' . (string) ($args['to'] ?? ''),
            'delete_files' => is_array($args['files'] ?? null) ? implode(', ', array_slice($args['files'], 0, 3)) : '',
            'send_console_command' => (string) ($args['command'] ?? ''),
            'send_power_action' => (string) ($args['signal'] ?? ''),
            'read_console_tail' => 'last ' . max(1, min(200, (int) ($args['lines'] ?? 60))) . ' lines',
            default => '',
        };

        $clean = $this->redactSecrets(trim($raw));
        return mb_strlen($clean) > 80 ? mb_substr($clean, 0, 77) . '...' : $clean;
    }

    protected function recordActivity(Server $server, string $tool, array $args, bool $ok): void
    {
        try {
            $key = $this->activityCacheKey($server);
            $entries = Cache::get($key, []);
            if (!is_array($entries)) {
                $entries = [];
            }

            array_unshift($entries, [
                'id' => bin2hex(random_bytes(6)),
                'tool' => $tool,
                'target' => $this->summarizeTarget($tool, $args),
                'ok' => $ok,
                'at' => now()->toIso8601String(),
            ]);

            Cache::put($key, array_slice($entries, 0, 30), now()->addHours(24));
        } catch (\Throwable) {
            // Non-blocking activity log
        }
    }

    protected function rpcResult(mixed $id, array|object $result): JsonResponse
    {
        return response()->json([
            'jsonrpc' => '2.0',
            'id' => $id,
            'result' => $result,
        ]);
    }

    protected function toolText(string $text): array
    {
        return [
            'content' => [['type' => 'text', 'text' => $text]],
            'isError' => false,
        ];
    }

    protected function toolError(string $message): array
    {
        return [
            'content' => [['type' => 'text', 'text' => $message]],
            'isError' => true,
        ];
    }
}
