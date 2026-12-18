<?php

namespace Pterodactyl\Services\Marionette;

use Carbon\CarbonImmutable;
use Pterodactyl\Models\Server;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;

class MarionetteWebhookService
{
    public function sendServerEvent(
        string $event,
        Server $server,
        ?string $reason = null,
        ?int $exitCode = null
    ): void {
        $webhookUrl = trim((string) config('services.marionette.webhook_url', ''));
        if ($webhookUrl === '') {
            return;
        }

        $server->loadMissing('user');

        $payload = [
            'event' => $event,
            'server_identifier' => $server->uuidShort,
            'server_name' => $server->name,
            'discord_id' => $server->user?->discord_id,
            'reason' => $reason,
            'exit_code' => $exitCode,
            'timestamp' => CarbonImmutable::now()->toAtomString(),
        ];

        $this->dispatch($webhookUrl, $event, $payload);
    }

    public function dispatch(string $webhookUrl, string $event, array $payload): void
    {
        try {
            $body = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            $headers = [
                'Accept' => 'application/json',
                'X-Marionette-Event' => $event,
            ];

            $secret = trim((string) config('services.marionette.webhook_secret', ''));
            if ($secret !== '') {
                $headers['X-Marionette-Secret'] = $secret;
                $headers['X-Marionette-Signature'] = 'sha256=' . hash_hmac('sha256', $body, $secret);
            }

            Http::withHeaders($headers)
                ->withBody($body, 'application/json')
                ->timeout(3)
                ->post($webhookUrl);
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch Marionette webhook.', [
                'event' => $event,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
