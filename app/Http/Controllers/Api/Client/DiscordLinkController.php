<?php

namespace Pterodactyl\Http\Controllers\Api\Client;

use Illuminate\Support\Str;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Contracts\Encryption\DecryptException;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;

class DiscordLinkController extends ClientApiController
{
    private const SESSION_STATE_KEY = 'discord_link_oauth_state';

    public function redirect(Request $request): RedirectResponse
    {
        [$clientId, $clientSecret] = $this->resolveDiscordCredentials();
        if (empty($clientId) || empty($clientSecret)) {
            return redirect('/account?discord_error=not_configured');
        }

        $state = Str::random(40);
        $request->session()->put(self::SESSION_STATE_KEY, $state);

        $query = http_build_query([
            'client_id' => $clientId,
            'redirect_uri' => route('account.discord.callback'),
            'response_type' => 'code',
            'scope' => 'identify',
            'state' => $state,
            'prompt' => 'consent',
        ]);

        return redirect()->away('https://discord.com/api/oauth2/authorize?' . $query);
    }

    public function callback(Request $request): RedirectResponse
    {
        $expectedState = (string) $request->session()->pull(self::SESSION_STATE_KEY, '');
        $receivedState = (string) $request->query('state', '');
        $code = (string) $request->query('code', '');

        if ($expectedState === '' || $receivedState === '' || !hash_equals($expectedState, $receivedState) || $code === '') {
            return redirect('/account?discord_error=invalid_state');
        }

        [$clientId, $clientSecret] = $this->resolveDiscordCredentials();
        if (empty($clientId) || empty($clientSecret)) {
            return redirect('/account?discord_error=not_configured');
        }

        try {
            $tokenRes = Http::asForm()
                ->timeout(10)
                ->post('https://discord.com/api/oauth2/token', [
                    'client_id' => $clientId,
                    'client_secret' => $clientSecret,
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                    'redirect_uri' => route('account.discord.callback'),
                ]);

            if (!$tokenRes->ok()) {
                return redirect('/account?discord_error=token_exchange_failed');
            }

            $accessToken = (string) $tokenRes->json('access_token', '');
            if ($accessToken === '') {
                return redirect('/account?discord_error=token_exchange_failed');
            }

            $meRes = Http::withToken($accessToken)
                ->timeout(10)
                ->get('https://discord.com/api/users/@me');

            if (!$meRes->ok()) {
                return redirect('/account?discord_error=profile_fetch_failed');
            }

            $discordId = (string) $meRes->json('id', '');
            $discordUsername = (string) ($meRes->json('username') ?: $meRes->json('global_name') ?: '');
            if ($discordId === '') {
                return redirect('/account?discord_error=profile_fetch_failed');
            }

            /** @var \Pterodactyl\Models\User $user */
            $user = $request->user();

            $alreadyUsed = User::query()
                ->where('discord_id', $discordId)
                ->where('id', '!=', $user->id)
                ->exists();

            if ($alreadyUsed) {
                return redirect('/account?discord_error=already_linked');
            }

            $user->forceFill([
                'discord_id' => $discordId,
                'discord_username' => $discordUsername !== '' ? Str::limit($discordUsername, 64, '') : null,
            ])->save();

            return redirect('/account?discord_linked=1');
        } catch (\Throwable) {
            return redirect('/account?discord_error=unexpected');
        }
    }

    public function unlink(Request $request): JsonResponse
    {
        /** @var \Pterodactyl\Models\User $user */
        $user = $request->user();

        $user->forceFill([
            'discord_id' => null,
            'discord_username' => null,
        ])->save();

        return new JsonResponse([], JsonResponse::HTTP_NO_CONTENT);
    }

    /**
     * Resolve Discord OAuth credentials from config/services or settings table.
     *
     * @return array{0: string, 1: string}
     */
    private function resolveDiscordCredentials(): array
    {
        $clientId = trim((string) config('services.discord.client_id', ''));
        $clientSecret = trim((string) config('services.discord.client_secret', ''));

        if ($clientId !== '' && $clientSecret !== '') {
            return [$clientId, $clientSecret];
        }

        $rows = DB::table('settings')
            ->whereIn('key', [
                'oauth:discord:client_id',
                'oauth:discord:client_secret',
                'pterodactyl:oauth:discord:client_id',
                'pterodactyl:oauth:discord:client_secret',
            ])
            ->pluck('value', 'key');

        $dbId = (string) ($rows['oauth:discord:client_id'] ?? $rows['pterodactyl:oauth:discord:client_id'] ?? '');
        $dbSecret = (string) ($rows['oauth:discord:client_secret'] ?? $rows['pterodactyl:oauth:discord:client_secret'] ?? '');

        if ($dbSecret !== '') {
            try {
                $dbSecret = Crypt::decryptString($dbSecret);
            } catch (DecryptException) {
                // Plaintext value stored in settings
            }
        }

        return [
            $clientId !== '' ? $clientId : trim($dbId),
            $clientSecret !== '' ? $clientSecret : trim($dbSecret),
        ];
    }
}
