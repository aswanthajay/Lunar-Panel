<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'mailgun' => [
        'domain' => env('MAILGUN_DOMAIN'),
        'secret' => env('MAILGUN_SECRET'),
        'endpoint' => env('MAILGUN_ENDPOINT', 'api.mailgun.net'),
        'scheme' => 'https',
    ],

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'discord' => [
        'client_id' => env('DISCORD_CLIENT_ID'),
        'client_secret' => env('DISCORD_CLIENT_SECRET'),
    ],

    'marionette' => [
        'webhook_url' => env('MARIONETTE_WEBHOOK_URL'),
        'webhook_secret' => env('MARIONETTE_WEBHOOK_SECRET'),
        'chat_url' => env('MARIONETTE_CHAT_URL', 'http://78.46.74.56:4000/api/widget/chat'),
    ],

    'lunar_shield' => [
        'agent_url' => env('LUNAR_SHIELD_AGENT_URL', ''),
        'agent_secret' => env('LUNAR_SHIELD_AGENT_SECRET', ''),
        'mumbai_ip' => env('LUNAR_SHIELD_MUMBAI_IP', '148.113.5.98'),
        'sg_ip' => env('LUNAR_SHIELD_SG_IP', '15.235.169.62'),
        'wg_mumbai_ip' => env('LUNAR_SHIELD_WG_MUMBAI_IP', '10.88.0.2'),
        'wg_sg_ip' => env('LUNAR_SHIELD_WG_SG_IP', '10.88.0.1'),
        'game_port' => (int) env('LUNAR_SHIELD_GAME_PORT', 25565),
    ],
];
