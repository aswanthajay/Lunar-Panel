<?php

use Illuminate\Support\Facades\Route;
use Pterodactyl\Http\Controllers\Base;
use Pterodactyl\Http\Controllers\OAuth;
use Pterodactyl\Http\Middleware\RequireTwoFactorAuthentication;
use Pterodactyl\Http\Middleware\VerifyCsrfToken;

Route::get('/', [Base\IndexController::class, 'index'])->name('index')->fallback();
Route::get('/account', [Base\IndexController::class, 'index'])
    ->withoutMiddleware(RequireTwoFactorAuthentication::class)
    ->name('account');

Route::get('/account/discord/link', [\Pterodactyl\Http\Controllers\Api\Client\DiscordLinkController::class, 'redirect'])
    ->withoutMiddleware(RequireTwoFactorAuthentication::class)
    ->name('account.discord.link');

Route::get('/account/discord/callback', [\Pterodactyl\Http\Controllers\Api\Client\DiscordLinkController::class, 'callback'])
    ->withoutMiddleware(RequireTwoFactorAuthentication::class)
    ->name('account.discord.callback');

Route::get('/locales/locale.json', Base\LocaleController::class)
    ->withoutMiddleware(['auth', RequireTwoFactorAuthentication::class])
    ->where('namespace', '.*');

// OAuth 2.0 Identity Server Endpoints (RFC 6749, RFC 7009, OIDC UserInfo)
Route::prefix('/oauth')->group(function () {
    Route::get('/authorize', [OAuth\OAuthServerController::class, 'authorizeRequest'])
        ->withoutMiddleware(['auth.session'])
        ->name('oauth.authorize');

    Route::post('/authorize', [OAuth\OAuthServerController::class, 'approve'])
        ->withoutMiddleware(['auth.session'])
        ->name('oauth.authorize.post');

    Route::match(['GET', 'POST'], '/token', [OAuth\OAuthServerController::class, 'token'])
        ->withoutMiddleware([RequireTwoFactorAuthentication::class, VerifyCsrfToken::class, 'auth.session'])
        ->name('oauth.token');

    Route::match(['GET', 'POST'], '/userinfo', [OAuth\OAuthServerController::class, 'userinfo'])
        ->withoutMiddleware([RequireTwoFactorAuthentication::class, VerifyCsrfToken::class, 'auth.session'])
        ->name('oauth.userinfo');

    Route::post('/revoke', [OAuth\OAuthServerController::class, 'revoke'])
        ->withoutMiddleware([RequireTwoFactorAuthentication::class, VerifyCsrfToken::class, 'auth.session'])
        ->name('oauth.revoke');
});

// Authentik OIDC Compatibility Endpoints (/application/o/*)
Route::prefix('/application/o')->group(function () {
    Route::get('/authorize', [OAuth\OAuthServerController::class, 'authorizeRequest'])
        ->withoutMiddleware(['auth.session']);

    Route::post('/authorize', [OAuth\OAuthServerController::class, 'approve'])
        ->withoutMiddleware(['auth.session']);

    Route::match(['GET', 'POST'], '/token', [OAuth\OAuthServerController::class, 'token'])
        ->withoutMiddleware([RequireTwoFactorAuthentication::class, VerifyCsrfToken::class, 'auth.session']);

    Route::match(['GET', 'POST'], '/userinfo', [OAuth\OAuthServerController::class, 'userinfo'])
        ->withoutMiddleware([RequireTwoFactorAuthentication::class, VerifyCsrfToken::class, 'auth.session']);
});

Route::get('/lunar-shield/install/{token}', [\Pterodactyl\Http\Controllers\Admin\LunarShieldController::class, 'serveInstallScript'])
    ->withoutMiddleware(['auth', 'auth.session', RequireTwoFactorAuthentication::class])
    ->name('lunar-shield.install');

Route::get('/{react}', [Base\IndexController::class, 'index'])
    ->where('react', '^(?!(\/)?(api|auth|admin|daemon|oauth|application\/o|\.well-known)).+');

