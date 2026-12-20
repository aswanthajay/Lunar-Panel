<?php

namespace Pterodactyl\Http\Controllers\Api\Client;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\Server;

class MarionetteChatController extends ClientApiController
{
    public function chat(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:2000'],
            'serverId' => ['nullable', 'string', 'max:64'],
            'sessionId' => ['nullable', 'string', 'max:128'],
            'turnstileToken' => ['nullable', 'string', 'max:2048'],
        ]);

        $user = $request->user();
        $serverId = isset($validated['serverId']) ? trim((string) $validated['serverId']) : null;
        if ($serverId === '') {
            $serverId = null;
        }

        if ($serverId !== null) {
            $server = Server::query()
                ->where('uuidShort', $serverId)
                ->orWhere('uuid', $serverId)
                ->first();

            if ($server === null) {
                return response()->json([
                    'ok' => false,
                    'error' => 'Server not found.',
                ], 404);
            }

            if (!$user->root_admin && !$user->accessibleServers()->where('servers.id', $server->id)->exists()) {
                return response()->json([
                    'ok' => false,
                    'error' => 'You do not have access to this server.',
                ], 403);
            }

            $serverId = $server->uuidShort;
        }

        $chatUrl = trim((string) config('services.marionette.chat_url', 'http://78.46.74.56:4000/api/widget/chat'));
        if ($chatUrl === '') {
            return response()->json([
                'ok' => false,
                'error' => 'Marionette chat endpoint is not configured.',
            ], 503);
        }

        $payload = [
            'message' => trim((string) $validated['message']),
            'serverId' => $serverId,
            'discordUserId' => $user->discord_id ?: null,
            'username' => $user->username,
            'panelUserId' => $user->id,
            'isAdmin' => (bool) $user->root_admin,
            'sessionId' => $validated['sessionId'] ?? ('panel-' . $user->id . '-' . ($serverId ?? 'global')),
        ];

        if (!empty($validated['turnstileToken'])) {
            $payload['turnstileToken'] = $validated['turnstileToken'];
        }

        try {
            $headers = [
                'Accept' => 'application/json',
            ];

            $secret = trim((string) config('services.marionette.webhook_secret', ''));
            if ($secret !== '') {
                $headers['X-Marionette-Secret'] = $secret;
            }

            $response = Http::withHeaders($headers)
                ->timeout(25)
                ->post($chatUrl, $payload);

            $data = $response->json();
            if (!is_array($data)) {
                return response()->json([
                    'ok' => false,
                    'error' => 'Invalid response from Marionette AI service.',
                ], 502);
            }

            return response()->json($data, $response->status());
        } catch (\Throwable $e) {
            Log::warning('Marionette widget chat proxy request failed.', [
                'user_id' => $user->id,
                'server_id' => $serverId,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'ok' => false,
                'error' => 'Unable to reach Marionette AI right now. Please try again or open a Discord support ticket.',
            ], 502);
        }
    }
}
