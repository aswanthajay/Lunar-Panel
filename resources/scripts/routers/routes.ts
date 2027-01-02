import React, { lazy } from 'react';
import ServerConsole from '@/components/server/console/ServerConsoleContainer';
import DatabasesContainer from '@/components/server/databases/DatabasesContainer';
import ScheduleContainer from '@/components/server/schedules/ScheduleContainer';
import UsersContainer from '@/components/server/users/UsersContainer';
import BackupContainer from '@/components/server/backups/BackupContainer';
import NetworkContainer from '@/components/server/network/NetworkContainer';
import CustomDomainsContainer from '@/components/server/domains/CustomDomainsContainer';
import SubdomainsContainer from '@/components/server/subdomains/SubdomainsContainer';
import StartupContainer from '@/components/server/startup/StartupContainer';
import FileManagerContainer from '@/components/server/files/FileManagerContainer';
import SettingsContainer from '@/components/server/settings/SettingsContainer';
import AccountOverviewContainer from '@/components/dashboard/AccountOverviewContainer';
import AccountApiContainer from '@/components/dashboard/AccountApiContainer';
import AccountSSHContainer from '@/components/dashboard/ssh/AccountSSHContainer';
import ActivityLogContainer from '@/components/dashboard/activity/ActivityLogContainer';
import AccountNotificationsContainer from '@/components/dashboard/AccountNotificationsContainer';
import ServerActivityLogContainer from '@/components/server/ServerActivityLogContainer';
import ServerNotesContainer from '@/components/server/notes/ServerNotesContainer';

// Each of the router files is already code split out appropriately — so
// all of the items above will only be loaded in when that router is loaded.
//
// These specific lazy loaded routes are to avoid loading in heavy screens
// for the server dashboard when they're only needed for specific instances.
const FileEditContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/files/FileEditContainer'));
const ScheduleEditContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/schedules/ScheduleEditContainer'));
const PluginsContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/PluginsContainer'));
const BedrockAddonsContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/BedrockAddonsContainer'));
const PlayerManagerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/PlayerManagerContainer'));
const WorldManagerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/WorldManagerContainer'));
const VersionManagerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/VersionManagerContainer'));
const PropertiesManagerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/PropertiesManagerContainer'));
const SparkProfilerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/minecraft/SparkProfilerContainer'));
const SAMPCompilerContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/samp/SAMPCompilerContainer'));
const FiveMArtifactsContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/fivem/FiveMArtifactsContainer'));
const FiveMResourcesContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/fivem/FiveMResourcesContainer'));
const FiveMCfgEditorContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/fivem/FiveMCfgEditorContainer'));
const FiveMSetupHubContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/fivem/FiveMSetupHubContainer'));
const VotionCodeContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/votion-code/VotionCodeContainer'));
const SftpTransferContainer = lazy(() => import(/* webpackPrefetch: true */ '@/components/server/transfer/SftpTransferContainer'));

interface RouteDefinition {
    path: string;
    // If undefined is passed this route is still rendered into the router itself
    // but no navigation link is displayed in the sub-navigation menu.
    name: string | undefined;
    component: React.ComponentType;
    exact?: boolean;
}

interface ServerRouteDefinition extends RouteDefinition {
    permission: string | string[] | null;
}

interface Routes {
    // All of the routes available under "/account"
    account: RouteDefinition[];
    // All of the routes available under "/server/:id"
    server: ServerRouteDefinition[];
}

export default {
    account: [
        {
            path: '/',
            name: 'Account',
            component: AccountOverviewContainer,
            exact: true,
        },
        {
            path: '/api',
            name: 'API Credentials',
            component: AccountApiContainer,
        },
        {
            path: '/ssh',
            name: 'SSH Keys',
            component: AccountSSHContainer,
        },
        {
            path: '/activity',
            name: 'Activity',
            component: ActivityLogContainer,
        },
        {
            path: '/notifications',
            name: 'Notifications',
            component: AccountNotificationsContainer,
        },
    ],
    server: [
        {
            path: '/',
            permission: null,
            name: 'Console',
            component: ServerConsole,
            exact: true,
        },
        {
            path: '/files',
            permission: 'file.*',
            name: 'Files',
            component: FileManagerContainer,
        },
        {
            path: '/files/:action(edit|new)',
            permission: 'file.*',
            name: undefined,
            component: FileEditContainer,
        },
        {
            path: '/databases',
            permission: 'database.*',
            name: 'Databases',
            component: DatabasesContainer,
        },
        {
            path: '/schedules',
            permission: 'schedule.*',
            name: 'Schedules',
            component: ScheduleContainer,
        },
        {
            path: '/schedules/:id',
            permission: 'schedule.*',
            name: undefined,
            component: ScheduleEditContainer,
        },
        {
            path: '/users',
            permission: 'user.*',
            name: 'Users',
            component: UsersContainer,
        },
        {
            path: '/backups',
            permission: 'backup.*',
            name: 'Backups',
            component: BackupContainer,
        },
        {
            path: '/network',
            permission: 'allocation.*',
            name: 'Network',
            component: NetworkContainer,
        },
        {
            path: '/domains',
            permission: 'allocation.*',
            name: 'Custom Domains',
            component: CustomDomainsContainer,
        },
        {
            path: '/subdomains',
            permission: 'allocation.*',
            name: 'Subdomains',
            component: SubdomainsContainer,
        },
        {
            path: '/startup',
            permission: 'startup.*',
            name: 'Startup',
            component: StartupContainer,
        },
        {
            path: '/settings',
            permission: ['settings.*', 'file.sftp'],
            name: 'Settings',
            component: SettingsContainer,
        },
        {
            path: '/activity',
            permission: 'activity.*',
            name: 'Activity',
            component: ServerActivityLogContainer,
        },
        {
            path: '/notes',
            permission: null,
            name: 'Notes & Scratchpad',
            component: ServerNotesContainer,
        },
        {
            path: '/plugins',
            permission: 'file.*',
            name: 'Plugins & Mods',
            component: PluginsContainer,
        },
        {
            path: '/minecraft/plugins',
            permission: 'file.*',
            name: undefined,
            component: PluginsContainer,
        },
        {
            path: '/addons',
            permission: 'file.*',
            name: 'Bedrock Addons',
            component: BedrockAddonsContainer,
        },
        {
            path: '/minecraft/addons',
            permission: 'file.*',
            name: undefined,
            component: BedrockAddonsContainer,
        },
        {
            path: '/players',
            permission: 'control.console',
            name: 'Player Manager',
            component: PlayerManagerContainer,
        },
        {
            path: '/minecraft/players',
            permission: 'control.console',
            name: undefined,
            component: PlayerManagerContainer,
        },
        {
            path: '/worlds',
            permission: 'file.*',
            name: 'World Manager',
            component: WorldManagerContainer,
        },
        {
            path: '/minecraft/worlds',
            permission: 'file.*',
            name: undefined,
            component: WorldManagerContainer,
        },
        {
            path: '/versions',
            permission: 'file.*',
            name: 'Server JAR / Versions',
            component: VersionManagerContainer,
        },
        {
            path: '/minecraft/versions',
            permission: 'file.*',
            name: undefined,
            component: VersionManagerContainer,
        },
        {
            path: '/properties',
            permission: 'file.*',
            name: 'Server Properties',
            component: PropertiesManagerContainer,
        },
        {
            path: '/minecraft/properties',
            permission: 'file.*',
            name: undefined,
            component: PropertiesManagerContainer,
        },
        {
            path: '/spark',
            permission: 'control.console',
            name: 'Spark Profiler',
            component: SparkProfilerContainer,
        },
        {
            path: '/minecraft/spark',
            permission: 'control.console',
            name: undefined,
            component: SparkProfilerContainer,
        },
        {
            path: '/fivem/setup',
            permission: 'file.*',
            name: undefined,
            component: FiveMSetupHubContainer,
        },
        {
            path: '/fivem/artifacts',
            permission: 'file.*',
            name: undefined,
            component: FiveMArtifactsContainer,
        },
        {
            path: '/fivem/resources',
            permission: 'file.*',
            name: undefined,
            component: FiveMResourcesContainer,
        },
        {
            path: '/fivem/cfg',
            permission: 'file.*',
            name: undefined,
            component: FiveMCfgEditorContainer,
        },
        {
            path: '/samp/compiler',
            permission: 'file.*',
            name: 'Pawn Compiler',
            component: SAMPCompilerContainer,
        },
        {
            path: '/votion-code',
            permission: 'file.*',
            name: undefined,
            component: VotionCodeContainer,
        },
        {
            path: '/transfer',
            permission: 'file.*',
            name: 'SFTP Transfer',
            component: SftpTransferContainer,
        },
    ],
} as Routes;
