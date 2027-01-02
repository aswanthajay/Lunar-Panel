<!DOCTYPE html>
<html data-theme="dark-latest">
    <head>
        <meta charset="utf-8">
        <meta http-equiv="X-UA-Compatible" content="IE=edge">
        <title>{{ config('app.name', 'Lunar') }} Admin - @yield('title')</title>
        <meta content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" name="viewport">
        <meta name="_token" content="{{ csrf_token() }}">

        {{-- Pre-paint theme sync with client SPA (maps legacy 'dark' to 'dark-latest') --}}
        <script>
            (function () {
                try {
                    var saved = localStorage.getItem('votion_theme');
                    var theme = (saved === 'gta6') ? 'gta6' : 'dark-latest';
                    document.documentElement.setAttribute('data-theme', theme);
                    document.documentElement.classList.add('dark');
                } catch (e) {
                    document.documentElement.setAttribute('data-theme', 'dark-latest');
                }
            })();
        </script>

        <link rel="apple-touch-icon" sizes="180x180" href="/favicons/apple-touch-icon.png?v=2">
        <link rel="icon" type="image/svg+xml" href="/favicons/favicon.svg?v=2">
        <link rel="icon" type="image/png" href="/favicons/favicon-32x32.png?v=2" sizes="32x32">
        <link rel="icon" type="image/png" href="/favicons/favicon-16x16.png?v=2" sizes="16x16">
        <link rel="manifest" href="/favicons/manifest.json">
        <link rel="mask-icon" href="/favicons/safari-pinned-tab.svg?v=2" color="#000000">
        <link rel="shortcut icon" href="/favicons/favicon.ico?v=2">
        <meta name="msapplication-config" content="/favicons/browserconfig.xml">
        <meta name="theme-color" content="#0a0a0b">

        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Oswald:wght@500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">

        @include('layouts.scripts')

        @section('scripts')
            {!! Theme::css('vendor/select2/select2.min.css?t={cache-version}') !!}
            {!! Theme::css('vendor/bootstrap/bootstrap.min.css?t={cache-version}') !!}
            {!! Theme::css('vendor/adminlte/admin.min.css?t={cache-version}') !!}
            {!! Theme::css('vendor/adminlte/colors/skin-blue.min.css?t={cache-version}') !!}
            {!! Theme::css('vendor/sweetalert/sweetalert.min.css?t={cache-version}') !!}
            {!! Theme::css('vendor/animate/animate.min.css?t={cache-version}') !!}
            {!! Theme::css('css/pterodactyl.css?t={cache-version}') !!}
            {!! Theme::css('css/lunar-admin.css?v=3.1.0') !!}
            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/4.7.0/css/font-awesome.min.css">
            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/ionicons/2.0.1/css/ionicons.min.css">

            <!--[if lt IE 9]>
            <script src="https://oss.maxcdn.com/html5shiv/3.7.3/html5shiv.min.js"></script>
            <script src="https://oss.maxcdn.com/respond/1.4.2/respond.min.js"></script>
            <![endif]-->
        @show
    </head>
    <body class="hold-transition skin-blue fixed sidebar-mini">
        <div id="admRouteProgress" aria-hidden="true"></div>
        <div class="wrapper">
            <header class="main-header">
                <div class="lunar-topbar-left">
                    <a href="#" class="votion-toggle-btn sidebar-toggle" data-toggle="push-menu" role="button" title="Toggle Sidebar">
                        <span class="sr-only">Toggle navigation</span>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="3" y1="6" x2="21" y2="6"></line>
                            <line x1="3" y1="12" x2="21" y2="12"></line>
                            <line x1="3" y1="18" x2="21" y2="18"></line>
                        </svg>
                    </a>

                    <nav class="adm-topbar-crumb" aria-label="Breadcrumb">
                        <a href="{{ route('admin.index') }}">{{ config('app.name', 'Lunar Cloud') }}</a>
                        <span class="adm-crumb-sep">/</span>
                        <a href="{{ route('admin.index') }}">Admin</a>
                        <span class="adm-crumb-sep">/</span>
                        <span class="adm-crumb-active">@yield('title')</span>
                    </nav>
                </div>

                <div class="lunar-topbar-right">
                    <div class="votion-telemetry-chip hidden-xs hidden-sm" data-toggle="tooltip" data-placement="bottom" title="Server UTC Clock">
                        <span class="votion-pulse-dot"></span>
                        <span id="votionLiveClock">--:--:-- UTC</span>
                    </div>

                    <a href="{{ route('index') }}" class="votion-topbar-action" data-toggle="tooltip" data-placement="bottom" title="Switch to Client View">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M17 3l4 4-4 4"></path>
                            <path d="M3 7h18"></path>
                            <path d="M7 21l-4-4 4-4"></path>
                            <path d="M21 17H3"></path>
                        </svg>
                        <span class="hidden-xs">Client View</span>
                    </a>

                    <button type="button" id="admThemeToggle" class="votion-theme-toggle" title="Switch Theme (Dark Latest / Latest Panel)">
                        <span class="votion-theme-dot"></span>
                        <span id="admThemeLabel" class="hidden-xs">Dark Latest</span>
                    </button>

                    <a href="{{ route('account') }}" class="votion-user-capsule" data-toggle="tooltip" data-placement="bottom" title="Account Settings">
                        <span class="votion-avatar-ring">
                            {{ strtoupper(substr(Auth::user()->username ?? 'AD', 0, 2)) }}
                        </span>
                        <span class="hidden-xs">{{ Auth::user()?->name_first ?? 'Admin' }} {{ Auth::user()?->name_last ?? '' }}</span>
                        @if(Auth::user()?->root_admin)
                            <span class="votion-role-pill hidden-xs">Root</span>
                        @elseif(Auth::user()?->staff?->role)
                            <span class="votion-role-pill hidden-xs" style="background: {{ Auth::user()->staff->role->color ?? '#6366F1' }}26; color: {{ Auth::user()->staff->role->color ?? '#C4B5FD' }}; border-color: {{ Auth::user()->staff->role->color ?? '#6366F1' }}55;">{{ strtoupper(Auth::user()->staff->role->name) }}</span>
                        @endif
                    </a>

                    <a href="{{ route('auth.logout') }}" id="logoutButton" class="votion-icon-btn votion-logout-trigger" data-toggle="tooltip" data-placement="bottom" title="Sign Out">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                            <polyline points="16 17 21 12 16 7"></polyline>
                            <line x1="21" y1="12" x2="9" y2="12"></line>
                        </svg>
                    </a>
                </div>
            </header>

            <aside class="main-sidebar">
                <section class="sidebar">
                    {{-- Brand Header (matches client SPA 1:1) --}}
                    <div class="adm-sidebar-brand">
                        <a href="{{ route('admin.index') }}" class="adm-brand-link" title="{{ config('app.name', 'Votion Cloud') }} Admin">
                            <img src="/votion-cloud-logo.png" alt="Logo" class="adm-brand-logo-img" onerror="this.style.display='none';">
                            <span class="adm-brand-text">
                                <span class="adm-brand-title">Votion Cloud</span>
                                <span class="adm-brand-sub">{{ config('app.name', 'Lunar Panel') }}</span>
                            </span>
                        </a>
                        <span class="adm-scope-badge">Admin</span>
                    </div>

                    <a href="{{ route('index') }}" class="adm-back-client-btn" title="Return to Client Panel">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12"></line>
                            <polyline points="12 19 5 12 12 5"></polyline>
                        </svg>
                        <span>Back to Client Panel</span>
                    </a>

                    <div class="sidebar-search-wrap">
                        <div class="sidebar-search-inner">
                            <svg class="sidebar-search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <circle cx="11" cy="11" r="8"></circle>
                                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                            </svg>
                            <input type="text" id="adminSidebarSearch" placeholder="Jump to section..." autocomplete="off">
                            <button type="button" id="adminSidebarSearchClear" class="sidebar-search-clear" style="display: none;" title="Clear search (Esc)">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="18" y1="6" x2="6" y2="18"></line>
                                    <line x1="6" y1="6" x2="18" y2="18"></line>
                                </svg>
                            </button>
                            <span class="sidebar-search-badge hidden-xs">Ctrl+K</span>
                        </div>
                    </div>

                    <ul class="sidebar-menu">
                        <li class="header">
                            <span>Control</span>
                        </li>
                        <li class="{{ (Route::currentRouteName() === 'admin.index') ? 'active' : '' }}">
                            <a href="{{ route('admin.index') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="3" y="3" width="7" height="9" rx="1.5"></rect>
                                    <rect x="14" y="3" width="7" height="5" rx="1.5"></rect>
                                    <rect x="14" y="12" width="7" height="9" rx="1.5"></rect>
                                    <rect x="3" y="16" width="7" height="5" rx="1.5"></rect>
                                </svg>
                                <span>Overview</span>
                            </a>
                        </li>
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('settings.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.settings') ? 'active' : '' }}">
                            <a href="{{ route('admin.settings') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="4" y1="21" x2="4" y2="14"></line>
                                    <line x1="4" y1="10" x2="4" y2="3"></line>
                                    <line x1="12" y1="21" x2="12" y2="12"></line>
                                    <line x1="12" y1="8" x2="12" y2="3"></line>
                                    <line x1="20" y1="21" x2="20" y2="16"></line>
                                    <line x1="20" y1="12" x2="20" y2="3"></line>
                                    <line x1="1" y1="14" x2="7" y2="14"></line>
                                    <line x1="9" y1="8" x2="15" y2="8"></line>
                                    <line x1="17" y1="16" x2="23" y2="16"></line>
                                </svg>
                                <span>Settings</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('api.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.api') ? 'active' : '' }}">
                            <a href="{{ route('admin.api.index') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 22 22" fill="currentColor">
                                    <path d="M12.65 3.35A5.5 5.5 0 0 0 4.5 10.7L1.35 13.85v3.65h3.65l1.05-1.05h2.1v-2.1l2.45-2.45a5.5 5.5 0 0 0 6.6-4.9c0-.44-.06-.88-.17-1.3l-2.43 2.43-2.1-2.1 2.43-2.43a5.5 5.5 0 0 0-1.3-.17ZM10.5 8.85l-4.1 4.1L3.85 15.5H2.85v-1l2.55-2.55 4.1-4.1a4 4 0 1 1 1 1Z" />
                                    <circle cx="15.5" cy="6.5" r="1.5" />
                                </svg>
                                <span>Application API</span>
                            </a>
                        </li>
                        @endif

                        <li class="header">
                            <span>Infrastructure</span>
                            @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('servers.*'))
                                <a href="{{ route('admin.servers.new') }}" class="header-add-action" title="Provision Server">+</a>
                            @endif
                        </li>
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('servers.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.servers') ? 'active' : '' }}">
                            <a href="{{ route('admin.servers') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="2" y="3" width="20" height="7" rx="2"></rect>
                                    <rect x="2" y="14" width="20" height="7" rx="2"></rect>
                                    <line x1="6" y1="6.5" x2="6.01" y2="6.5" stroke-width="2.5"></line>
                                    <line x1="6" y1="17.5" x2="6.01" y2="17.5" stroke-width="2.5"></line>
                                    <line x1="10" y1="6.5" x2="14" y2="6.5"></line>
                                    <line x1="10" y1="17.5" x2="14" y2="17.5"></line>
                                </svg>
                                <span>Servers</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('nodes.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.nodes') ? 'active' : '' }}">
                            <a href="{{ route('admin.nodes') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="9" y="3" width="6" height="5" rx="1"></rect>
                                    <rect x="3" y="16" width="6" height="5" rx="1"></rect>
                                    <rect x="15" y="16" width="6" height="5" rx="1"></rect>
                                    <path d="M12 8v4m-6 4v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"></path>
                                </svg>
                                <span>Nodes</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('nodes.allocations'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.ip-manager') ? 'active' : '' }}">
                            <a href="{{ route('admin.ip-manager') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="2" y1="12" x2="22" y2="12"></line>
                                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                                    <path d="M17 17l4-4-4-4"></path>
                                </svg>
                                <span>IP &amp; Allocations</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('nodes.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.lunar-shield') ? 'active' : '' }}">
                            <a href="{{ route('admin.lunar-shield') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                                    <path d="M9 12l2 2 4-4"></path>
                                </svg>
                                <span>Lunar Shield XDP</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('locations.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.locations') ? 'active' : '' }}">
                            <a href="{{ route('admin.locations') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="9"></circle>
                                    <line x1="3" y1="12" x2="21" y2="12"></line>
                                    <path d="M12 3a14.5 14.5 0 0 1 4.5 9 14.5 14.5 0 0 1-4.5 9 14.5 14.5 0 0 1-4.5-9 14.5 14.5 0 0 1 4.5-9z"></path>
                                </svg>
                                <span>Locations</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('databases.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.databases') ? 'active' : '' }}">
                            <a href="{{ route('admin.databases') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                                    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                                    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                                </svg>
                                <span>Databases</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('settings.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.subdomains') ? 'active' : '' }}">
                            <a href="{{ route('admin.subdomains') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="2" y1="12" x2="22" y2="12"></line>
                                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                                </svg>
                                <span>Subdomains</span>
                            </a>
                        </li>
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.gdrive') ? 'active' : '' }}">
                            <a href="{{ route('admin.gdrive') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path>
                                </svg>
                                <span>Google Drive Backups</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('servers.delete'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.cleanup') ? 'active' : '' }}">
                            <a href="{{ route('admin.cleanup') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <polyline points="3 6 5 6 21 6"></polyline>
                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                                    <path d="M10 11v6"></path>
                                    <path d="M14 11v6"></path>
                                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                                </svg>
                                <span>Cleanup &amp; Orphans</span>
                            </a>
                        </li>
                        @endif

                        <li class="header">
                            <span>Access &amp; Services</span>
                            @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('users.*'))
                                <a href="{{ route('admin.users.new') }}" class="header-add-action" title="Create User">+</a>
                            @endif
                        </li>
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('users.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.users') ? 'active' : '' }}">
                            <a href="{{ route('admin.users') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                                    <circle cx="9" cy="7" r="4"></circle>
                                    <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                                </svg>
                                <span>Users</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('roles.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.roles') ? 'active' : '' }}">
                            <a href="{{ route('admin.roles') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                                    <polyline points="9 12 11 14 15 10"></polyline>
                                </svg>
                                <span>Staff &amp; Roles</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('oauth.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.authentik') ? 'active' : '' }}">
                            <a href="{{ route('admin.authentik') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                                    <circle cx="12" cy="11" r="3"></circle>
                                    <path d="M12 14v3"></path>
                                </svg>
                                <span>Authentik SSO</span>
                            </a>
                        </li>
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.oauth.apps') ? 'active' : '' }}">
                            <a href="{{ route('admin.oauth.apps') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                                </svg>
                                <span>OAuth Applications</span>
                            </a>
                        </li>
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.oauth.providers') ? 'active' : '' }}">
                            <a href="{{ route('admin.oauth.providers') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="18" cy="5" r="3"></circle>
                                    <circle cx="6" cy="12" r="3"></circle>
                                    <circle cx="18" cy="19" r="3"></circle>
                                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                                </svg>
                                <span>OAuth Providers</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('nests.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.nests') ? 'active' : '' }}">
                            <a href="{{ route('admin.nests') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                                </svg>
                                <span>Nests &amp; Eggs</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin || Auth::user()->hasAdminPermission('mounts.*'))
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.mounts') ? 'active' : '' }}">
                            <a href="{{ route('admin.mounts') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="3" y="4" width="18" height="16" rx="2"></rect>
                                    <line x1="3" y1="14" x2="21" y2="14"></line>
                                    <circle cx="17" cy="17" r="1" fill="currentColor"></circle>
                                    <line x1="7" y1="9" x2="13" y2="9"></line>
                                </svg>
                                <span>Mounts</span>
                            </a>
                        </li>
                        @endif
                        @if(Auth::user()->root_admin)
                        <li class="{{ starts_with(Route::currentRouteName() ?? '', 'admin.license') ? 'active' : '' }}">
                            <a href="{{ route('admin.license') }}">
                                <svg class="v-nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M15 7a2 2 0 0 1 2 2m4 0a6 6 0 0 1-7.743 5.743L11 17H9v2H7v2H4a1 1 0 0 1-1-1v-2.586a1 1 0 0 1 .293-.707l5.964-5.964A6 6 0 1 1 21 9z"></path>
                                </svg>
                                <span>License &amp; Activation</span>
                            </a>
                        </li>
                        @endif
                        <li id="adminSidebarEmpty" class="sidebar-empty-state" style="display: none;">
                            <span>No matching section</span>
                        </li>
                    </ul>
                </section>
                <div class="sidebar-footer-widget">
                    <div class="sidebar-status-meta">
                        <span class="sidebar-status-pulse"></span>
                        <span>Votion Core &middot; v{{ config('app.version') }}</span>
                    </div>
                </div>
            </aside>

            <div class="content-wrapper">
                <section class="content-header">
                    @yield('content-header')
                </section>
                <section class="content">
                    <div class="row">
                        <div class="col-xs-12">
                            @if (isset($errors) && count($errors) > 0)
                                <div class="alert alert-danger">
                                    <i class="fa fa-exclamation-triangle" style="margin-top: 2px;"></i>
                                    <div>
                                        <strong>There was an error validating the data provided:</strong>
                                        <ul style="margin: 4px 0 0 0; padding-left: 18px;">
                                            @foreach ($errors->all() as $error)
                                                <li>{{ $error }}</li>
                                            @endforeach
                                        </ul>
                                    </div>
                                </div>
                            @endif
                            @foreach (Alert::getMessages() as $type => $messages)
                                @foreach ($messages as $message)
                                    <div class="alert alert-{{ $type }} alert-dismissable" role="alert">
                                        <button type="button" class="close" data-dismiss="alert" aria-hidden="true">&times;</button>
                                        <i class="fa fa-info-circle" style="margin-top: 2px;"></i>
                                        <div>{{ $message }}</div>
                                    </div>
                                @endforeach
                            @endforeach
                        </div>
                    </div>
                    @yield('content')
                </section>
            </div>

            <footer class="main-footer">
                <div class="pull-right hidden-xs">
                    <span><i class="fa fa-fw fa-clock-o"></i> {{ round(microtime(true) - (defined('LARAVEL_START') ? LARAVEL_START : microtime(true)), 3) }}s</span>
                    <span style="margin: 0 8px; opacity: 0.35;">&bull;</span>
                    <span><i class="fa fa-fw fa-code"></i> PHP {{ phpversion() }}</span>
                    <span style="margin: 0 8px; opacity: 0.35;">&bull;</span>
                    <span><i class="fa fa-fw {{ $appIsGit ? 'fa-git' : 'fa-code-fork' }}"></i> {{ $appVersion }}</span>
                </div>
                <div>
                    <strong>{{ config('app.name', 'Lunar Panel') }}</strong> &middot; Admin Control Center
                </div>
            </footer>
        </div>

        @section('footer-scripts')
            <script src="/js/keyboard.polyfill.js" type="application/javascript"></script>
            <script>keyboardeventKeyPolyfill.polyfill();</script>

            {!! Theme::js('vendor/jquery/jquery.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/sweetalert/sweetalert.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/bootstrap/bootstrap.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/slimscroll/jquery.slimscroll.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/adminlte/app.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/bootstrap-notify/bootstrap-notify.min.js?t={cache-version}') !!}
            {!! Theme::js('vendor/select2/select2.full.min.js?t={cache-version}') !!}
            {!! Theme::js('js/admin/functions.js?t={cache-version}') !!}
            <script src="/js/autocomplete.js" type="application/javascript"></script>

            <script>
                $('#logoutButton').on('click', function (event) {
                    event.preventDefault();
                    swal({
                        title: 'Sign out of Admin?',
                        type: 'warning',
                        showCancelButton: true,
                        confirmButtonColor: '#e11d48',
                        confirmButtonText: 'Sign out'
                    }, function () {
                        $.ajax({
                            type: 'POST',
                            url: '{{ route('auth.logout') }}',
                            data: { _token: '{{ csrf_token() }}' },
                            complete: function () {
                                window.location.href = '{{ route('auth.login') }}';
                            }
                        });
                    });
                });
            </script>

            <script>
                $(function () {
                    $('[data-toggle="tooltip"]').tooltip();

                    // Live Theme Toggle synced with client SPA localStorage ('votion_theme')
                    function applyAdminTheme(theme) {
                        var t = (theme === 'gta6') ? 'gta6' : 'dark-latest';
                        document.documentElement.setAttribute('data-theme', t);
                        document.documentElement.classList.add('dark');
                        try { localStorage.setItem('votion_theme', t); } catch (e) {}
                        $('#admThemeLabel').text(t === 'gta6' ? 'Latest Panel' : 'Dark Latest');
                    }
                    var currentTheme = document.documentElement.getAttribute('data-theme') || 'dark-latest';
                    $('#admThemeLabel').text(currentTheme === 'gta6' ? 'Latest Panel' : 'Dark Latest');
                    $('#admThemeToggle').on('click', function () {
                        var cur = document.documentElement.getAttribute('data-theme');
                        applyAdminTheme(cur === 'gta6' ? 'dark-latest' : 'gta6');
                    });

                    // Decouple sidebar from legacy AdminLTE slimScroll
                    if (window.jQuery) {
                        if ($.fn.layout && $.fn.layout.Constuctor) {
                            $.fn.layout.Constuctor.prototype.fixSidebar = function () {
                                if (typeof $.fn.slimScroll !== 'undefined') {
                                    $('.sidebar').slimScroll({ destroy: true }).css('height', '');
                                }
                            };
                        }
                        if ($('body').data('lte.layout')) {
                            $('body').data('lte.layout').options.slimscroll = false;
                        }
                        if (typeof $.fn.slimScroll !== 'undefined') {
                            $('.sidebar').slimScroll({ destroy: true }).css('height', '');
                            if ($('.sidebar').parent().hasClass('slimScrollDiv')) {
                                $('.sidebar').unwrap();
                            }
                        }
                        $('.sidebar-menu').find('.caret, .pull-right-container, .fa-angle-left, .fa-angle-down').remove();
                    }

                    // Mobile drawer: close when tapping content area
                    $('.content-wrapper').on('click', function () {
                        if ($(window).width() <= 767 && $('body').hasClass('sidebar-open')) {
                            $('body').removeClass('sidebar-open');
                        }
                    });

                    // Live UTC Clock
                    function updateVotionClock() {
                        var el = document.getElementById('votionLiveClock');
                        if (!el) return;
                        var now = new Date();
                        el.textContent =
                            String(now.getUTCHours()).padStart(2, '0') + ':' +
                            String(now.getUTCMinutes()).padStart(2, '0') + ':' +
                            String(now.getUTCSeconds()).padStart(2, '0') + ' UTC';
                    }
                    setInterval(updateVotionClock, 1000);
                    updateVotionClock();

                    // Sidebar Search Filter (Ctrl+K or /)
                    function filterAdminSidebar(query) {
                        query = (query || '').toLowerCase().trim();
                        var $items = $('.sidebar-menu > li:not(.header):not(#adminSidebarEmpty)');
                        var $headers = $('.sidebar-menu > li.header');
                        var $empty = $('#adminSidebarEmpty');
                        var $clearBtn = $('#adminSidebarSearchClear');
                        var $badge = $('.sidebar-search-badge');

                        if (query.length > 0) {
                            $clearBtn.show();
                            $badge.hide();
                        } else {
                            $clearBtn.hide();
                            $badge.show();
                        }

                        if (!query) {
                            $items.show();
                            $headers.show();
                            $empty.hide();
                            return;
                        }

                        var visibleCount = 0;
                        $items.each(function () {
                            var match = $(this).find('span').text().toLowerCase().indexOf(query) !== -1;
                            $(this).toggle(match);
                            if (match) visibleCount++;
                        });

                        $headers.each(function () {
                            var hasVisible = $(this).nextUntil('.header', 'li:not(.header):not(#adminSidebarEmpty)').filter(':visible').length > 0;
                            $(this).toggle(hasVisible);
                        });

                        $empty.toggle(visibleCount === 0);
                    }

                    $('#adminSidebarSearch').on('input', function () {
                        filterAdminSidebar($(this).val());
                    });

                    $('#adminSidebarSearchClear').on('click', function () {
                        $('#adminSidebarSearch').val('').focus();
                        filterAdminSidebar('');
                    });

                    $(document).on('keydown', function (e) {
                        if (e.key === 'Escape' && $('#adminSidebarSearch').is(':focus')) {
                            $('#adminSidebarSearch').val('');
                            filterAdminSidebar('');
                            $('#adminSidebarSearch').blur();
                            return;
                        }
                        if ((e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !$(e.target).is('input, textarea, select')) {
                            e.preventDefault();
                            $('#adminSidebarSearch').focus().select();
                        }
                    });

                    if ($.fn.tooltip) {
                        $('.sidebar-menu > li > a').tooltip({
                            placement: 'right',
                            container: 'body',
                            trigger: 'hover',
                            title: function () {
                                if ($('body').hasClass('sidebar-collapse')) {
                                    return $(this).find('span').first().text().trim();
                                }
                                return '';
                            }
                        });
                    }

                    // ---------------------------------------------------------
                    // SMOOTH SLIDING TAB PILL INDICATOR (persists across pages!)
                    // ---------------------------------------------------------
                    function positionTabSlider($ul, $targetLi, animate) {
                        var $slider = $ul.children('.adm-tab-slider');
                        if (!$slider.length || !$targetLi || !$targetLi.length) return;
                        var ulRect = $ul[0].getBoundingClientRect();
                        var liRect = $targetLi[0].getBoundingClientRect();
                        var x = liRect.left - ulRect.left + $ul.scrollLeft();
                        var y = liRect.top - ulRect.top;
                        if (!animate) {
                            $slider.css('transition', 'none');
                        }
                        $slider.css({
                            transform: 'translate3d(' + x + 'px, 0, 0)',
                            top: y + 'px',
                            width: liRect.width + 'px',
                            height: liRect.height + 'px',
                            opacity: 1
                        });
                        if (!animate) {
                            void $slider[0].offsetWidth;
                            $slider.css('transition', '');
                        }
                    }

                    function getTabGroupKey(href) {
                        var path = href || window.location.pathname;
                        try { path = new URL(href, window.location.origin).pathname; } catch (e) {}
                        var parts = path.split('/').filter(Boolean);
                        if (parts[0] === 'admin' && parts[2] === 'view' && parts[3]) {
                            return parts.slice(0, 4).join('/');
                        }
                        return parts.slice(0, 2).join('/');
                    }

                    function initSlidingTabs() {
                        $('.nav-tabs-custom > .nav-tabs').each(function () {
                            var $ul = $(this);
                            if ($ul.hasClass('has-adm-slider')) return;
                            var $active = $ul.children('li.active').first();
                            if (!$active.length) return;

                            var $slider = $('<span class="adm-tab-slider" aria-hidden="true"></span>');
                            $ul.prepend($slider).addClass('has-adm-slider');

                            var groupKey = getTabGroupKey(window.location.pathname);
                            var prevRaw = null;
                            try { prevRaw = sessionStorage.getItem('adm_tab_prev'); } catch (e) {}
                            var animatedFromPrev = false;

                            if (prevRaw) {
                                try {
                                    var prev = JSON.parse(prevRaw);
                                    if (prev && prev.group === groupKey && typeof prev.left === 'number' && prev.width > 0) {
                                        $slider.css({
                                            transition: 'none',
                                            transform: 'translate3d(' + prev.left + 'px, 0, 0)',
                                            top: (prev.top || 4) + 'px',
                                            width: prev.width + 'px',
                                            height: (prev.height || $active.outerHeight()) + 'px',
                                            opacity: 1
                                        });
                                        void $slider[0].offsetWidth;
                                        $slider.css('transition', '');
                                        requestAnimationFrame(function () {
                                            positionTabSlider($ul, $active, true);
                                        });
                                        animatedFromPrev = true;
                                    }
                                    sessionStorage.removeItem('adm_tab_prev');
                                } catch (e) {}
                            }

                            if (!animatedFromPrev) {
                                positionTabSlider($ul, $active, false);
                            }

                            // Animate instantly when clicked (before browser swaps page OR switches BS tab)
                            $ul.children('li').children('a').on('click', function () {
                                var $link = $(this);
                                if ($link.attr('target') === '_blank') return;
                                var $li = $link.parent();
                                var ulRect = $ul[0].getBoundingClientRect();
                                var activeRect = $ul.children('li.active').first()[0];
                                var href = $link.attr('href') || '';

                                // Always save previous rect so next page glides smoothly if it's a route nav
                                if (activeRect && href && href.charAt(0) !== '#') {
                                    var aRect = activeRect.getBoundingClientRect();
                                    try {
                                        sessionStorage.setItem('adm_tab_prev', JSON.stringify({
                                            group: getTabGroupKey(href),
                                            left: aRect.left - ulRect.left + $ul.scrollLeft(),
                                            top: aRect.top - ulRect.top,
                                            width: aRect.width,
                                            height: aRect.height
                                        }));
                                    } catch (e) {}
                                    positionTabSlider($ul, $li, true);
                                    $ul.children('li').removeClass('active');
                                    $li.addClass('active');
                                } else {
                                    positionTabSlider($ul, $li, true);
                                }
                            });

                            // Keep synced on Bootstrap in-page tab switches
                            $ul.find('a[data-toggle="tab"]').on('shown.bs.tab', function () {
                                positionTabSlider($ul, $(this).parent(), true);
                            });
                        });
                    }

                    initSlidingTabs();

                    // Re-align sliding pill smoothly on window resize or font load
                    var tabResizeTimer;
                    $(window).on('resize', function () {
                        clearTimeout(tabResizeTimer);
                        tabResizeTimer = setTimeout(function () {
                            $('.nav-tabs-custom > .nav-tabs.has-adm-slider').each(function () {
                                positionTabSlider($(this), $(this).children('li.active').first(), false);
                            });
                        }, 60);
                    });
                    if (document.fonts && document.fonts.ready) {
                        document.fonts.ready.then(function () {
                            $('.nav-tabs-custom > .nav-tabs.has-adm-slider').each(function () {
                                positionTabSlider($(this), $(this).children('li.active').first(), false);
                            });
                        });
                    }

                    // ---------------------------------------------------------
                    // TOP SLIM ROUTE LOADING PROGRESS BAR
                    // ---------------------------------------------------------
                    var $bar = $('#admRouteProgress');
                    var barTimer;
                    function startRouteBar() {
                        clearTimeout(barTimer);
                        $bar.stop(true).css({ width: '0%', opacity: 1 }).addClass('is-active');
                        setTimeout(function () { $bar.css('width', '68%'); }, 15);
                        barTimer = setTimeout(function () { $bar.css('width', '88%'); }, 600);
                    }
                    $(document).on('click', 'a[href]', function (e) {
                        if (e.isDefaultPrevented() || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.which === 2) return;
                        var href = $(this).attr('href') || '';
                        var target = $(this).attr('target');
                        if (!href || href.charAt(0) === '#' || href.indexOf('javascript:') === 0 || target === '_blank' || $(this).attr('id') === 'logoutButton' || $(this).attr('data-toggle')) return;
                        startRouteBar();
                    });
                    $(document).on('submit', 'form', function (e) {
                        if (!e.isDefaultPrevented()) startRouteBar();
                    });
                    $(window).on('pageshow', function () {
                        clearTimeout(barTimer);
                        $bar.css({ width: '100%', opacity: 0 }).removeClass('is-active');
                    });
                });
            </script>
        @show
    </body>
</html>
