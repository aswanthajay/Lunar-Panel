<?php

namespace Pterodactyl\Http\Controllers\Api\Application\Tickets;

use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use Pterodactyl\Models\Ticket;
use Illuminate\Http\JsonResponse;
use Pterodactyl\Models\TicketMessage;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Pterodactyl\Http\Controllers\Api\Application\ApplicationApiController;

class TicketMessageController extends ApplicationApiController
{
    /**
     * POST /api/application/tickets/{ticket}/messages
     */
    public function store(Request $request, string $ticket): JsonResponse
    {
        $validated = $request->validate([
            'body' => 'required|string|min:1|max:20000',
            'author_name' => 'nullable|string|max:120',
            'author_discord_id' => 'nullable|string|max:32',
            'is_staff' => 'nullable|boolean',
            'source' => 'nullable|string|max:40',
        ]);

        $clean = trim($ticket);
        $ticketModel = ctype_digit($clean)
            ? Ticket::query()->where('id', (int) $clean)->first()
            : Ticket::query()->where('ticket_id', $clean)->first();

        if (!$ticketModel) {
            throw new NotFoundHttpException('Ticket not found.');
        }

        $userId = null;
        if (!empty($validated['author_discord_id'])) {
            $userId = User::query()
                ->where('discord_id', trim((string) $validated['author_discord_id']))
                ->value('id');
        }

        $isStaff = (bool) ($validated['is_staff'] ?? false);
        $body = trim((string) $validated['body']);
        $authorName = trim((string) ($validated['author_name'] ?? ''));
        if ($userId === null && $authorName !== '') {
            $body = "[{$authorName} via Discord]\n" . $body;
        }

        TicketMessage::$skipWebhook = true;
        try {
            $msg = TicketMessage::create([
                'ticket_id' => $ticketModel->id,
                'user_id' => $userId,
                'is_staff' => $isStaff,
                'message' => $body,
            ]);
        } finally {
            TicketMessage::$skipWebhook = false;
        }

        // Update ticket status to answered when staff replies, or open when user replies
        if ($ticketModel->status !== 'closed') {
            $nextStatus = $isStaff ? 'answered' : 'open';
            if ($ticketModel->status !== $nextStatus) {
                $ticketModel->forceFill(['status' => $nextStatus])->save();
            }
        }

        return new JsonResponse([
            'ok' => true,
            'message_id' => $msg->id,
        ], JsonResponse::HTTP_CREATED);
    }
}
