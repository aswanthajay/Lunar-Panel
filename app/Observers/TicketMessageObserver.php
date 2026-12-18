<?php

namespace Pterodactyl\Observers;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\TicketMessage;

class TicketMessageObserver
{
    public function created(TicketMessage $message): void
    {
        if ($message->is_staff) {
            return;
        }

        $webhookUrl = trim((string) config('services.marionette.webhook_url', ''));
        if ($webhookUrl === '') {
            return;
        }

        try {
            $message->loadMissing(['ticket.user', 'ticket.server']);
            $ticket = $message->ticket;
            if (!$ticket) {
                return;
            }

            $payload = [
                'event' => 'ticket.message',
                'ticket' => [
                    'id' => $ticket->id,
                    'ticket_id' => $ticket->ticket_id,
                    'title' => $ticket->title,
                    'department' => $ticket->department,
                    'priority' => $ticket->priority,
                    'status' => $ticket->status,
                    'user' => $ticket->user ? [
                        'id' => $ticket->user->id,
                        'uuid' => $ticket->user->uuid,
                        'username' => $ticket->user->username,
                        'email' => $ticket->user->email,
                        'discord_id' => $ticket->user->discord_id,
                        'discord_username' => $ticket->user->discord_username,
                    ] : null,
                    'server' => $ticket->server ? [
                        'id' => $ticket->server->id,
                        'uuid' => $ticket->server->uuid,
                        'identifier' => $ticket->server->uuidShort,
                        'name' => $ticket->server->name,
                    ] : null,
                ],
                'message' => [
                    'id' => $message->id,
                    'body' => $message->message,
                ],
            ];

            $headers = ['Accept' => 'application/json'];
            $secret = trim((string) config('services.marionette.webhook_secret', ''));
            if ($secret !== '') {
                $headers['X-Marionette-Secret'] = $secret;
            }

            Http::withHeaders($headers)
                ->timeout(3)
                ->post($webhookUrl, $payload);
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch Marionette ticket.message webhook.', [
                'ticket_message_id' => $message->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
