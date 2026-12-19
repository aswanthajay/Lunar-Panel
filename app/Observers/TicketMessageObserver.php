<?php

namespace Pterodactyl\Observers;

use Pterodactyl\Models\TicketMessage;
use Pterodactyl\Services\Marionette\MarionetteWebhookService;

class TicketMessageObserver
{
    public function __construct(private MarionetteWebhookService $webhook)
    {
    }

    public function created(TicketMessage $message): void
    {
        if (TicketMessage::$skipWebhook) {
            return;
        }

        $source = (string) ($message->getAttribute('source') ?? '');
        if (in_array($source, ['discord_user', 'discord_staff'], true)) {
            return;
        }

        $message->loadMissing('ticket');
        $ticket = $message->ticket;
        if (!$ticket) {
            return;
        }

        $this->webhook->sendTicketEvent('ticket.message', $ticket, $message);
    }
}
