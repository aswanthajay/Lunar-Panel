<?php

use Illuminate\Support\Facades\Route;
use Pterodactyl\Http\Controllers\Admin;
use Pterodactyl\Http\Middleware\Admin\Servers\ServerInstalled;

Route::get('/', [Admin\BaseController::class, 'index'])
    ->middleware('admin.permission:admin.overview')
    ->name('admin.index');

/*
|--------------------------------------------------------------------------
| Location Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/api
|
*/
Route::group(['prefix' => 'api', 'middleware' => ['admin.permission:admin.api']], function () {
    Route::get('/', [Admin\ApiController::class, 'index'])->name('admin.api.index');
    Route::get('/new', [Admin\ApiController::class, 'create'])->name('admin.api.new');

    Route::post('/new', [Admin\ApiController::class, 'store']);

    Route::delete('/revoke/{identifier}', [Admin\ApiController::class, 'delete'])->name('admin.api.delete');
});

/*
|--------------------------------------------------------------------------
| Location Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/locations
|
*/
Route::group(['prefix' => 'locations', 'middleware' => ['admin.permission:locations.view,locations.manage']], function () {
    Route::get('/', [Admin\LocationController::class, 'index'])->name('admin.locations');
    Route::get('/view/{location:id}', [Admin\LocationController::class, 'view'])->name('admin.locations.view');

    Route::post('/', [Admin\LocationController::class, 'create'])->middleware('admin.permission:locations.manage');
    Route::patch('/view/{location:id}', [Admin\LocationController::class, 'update'])->middleware('admin.permission:locations.manage');
});

/*
|--------------------------------------------------------------------------
| Database Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/databases
|
*/
Route::group(['prefix' => 'databases', 'middleware' => ['admin.permission:databases.view,databases.manage']], function () {
    Route::get('/', [Admin\DatabaseController::class, 'index'])->name('admin.databases');
    Route::get('/view/{host:id}', [Admin\DatabaseController::class, 'view'])->name('admin.databases.view');

    Route::post('/', [Admin\DatabaseController::class, 'create'])->middleware('admin.permission:databases.manage');
    Route::patch('/view/{host:id}', [Admin\DatabaseController::class, 'update'])->middleware('admin.permission:databases.manage');
    Route::delete('/view/{host:id}', [Admin\DatabaseController::class, 'delete'])->middleware('admin.permission:databases.manage');
});

/*
|--------------------------------------------------------------------------
| Subdomains Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/subdomains
|
*/
Route::group(['prefix' => 'subdomains', 'middleware' => ['admin.permission:subdomains.manage']], function () {
    Route::get('/', [Admin\SubdomainsController::class, 'index'])->name('admin.subdomains');
    Route::post('/accounts', [Admin\SubdomainsController::class, 'storeAccount'])->name('admin.subdomains.accounts.store');
    Route::delete('/accounts/{account}', [Admin\SubdomainsController::class, 'deleteAccount'])->name('admin.subdomains.accounts.delete');
    Route::post('/domains', [Admin\SubdomainsController::class, 'storeDomain'])->name('admin.subdomains.domains.store');
    Route::post('/domains/{subdomain_domain}/toggle', [Admin\SubdomainsController::class, 'toggleDomain'])->name('admin.subdomains.domains.toggle');
    Route::delete('/domains/{subdomain_domain}', [Admin\SubdomainsController::class, 'deleteDomain'])->name('admin.subdomains.domains.delete');
});

/*
|--------------------------------------------------------------------------
| Settings Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/settings
|
*/
Route::group(['prefix' => 'settings', 'middleware' => ['admin.permission:admin.settings']], function () {
    Route::get('/', [Admin\Settings\IndexController::class, 'index'])->name('admin.settings');
    Route::get('/mail', [Admin\Settings\MailController::class, 'index'])->name('admin.settings.mail');
    Route::get('/advanced', [Admin\Settings\AdvancedController::class, 'index'])->name('admin.settings.advanced');

    Route::post('/mail/test', [Admin\Settings\MailController::class, 'test'])->name('admin.settings.mail.test');

    Route::patch('/', [Admin\Settings\IndexController::class, 'update']);
    Route::patch('/mail', [Admin\Settings\MailController::class, 'update']);
    Route::patch('/advanced', [Admin\Settings\AdvancedController::class, 'update']);
});

/*
|--------------------------------------------------------------------------
| User Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/users
|
*/
Route::group(['prefix' => 'users', 'middleware' => ['admin.permission:users.view,users.create,users.edit,users.delete']], function () {
    Route::get('/', [Admin\UserController::class, 'index'])->name('admin.users');
    Route::get('/accounts.json', [Admin\UserController::class, 'json'])->name('admin.users.json');
    Route::get('/new', [Admin\UserController::class, 'create'])->name('admin.users.new')->middleware('admin.permission:users.create');
    Route::get('/view/{user:id}', [Admin\UserController::class, 'view'])->name('admin.users.view');

    Route::post('/new', [Admin\UserController::class, 'store'])->middleware('admin.permission:users.create');

    Route::patch('/view/{user:id}', [Admin\UserController::class, 'update'])->middleware('admin.permission:users.edit');
    Route::delete('/view/{user:id}', [Admin\UserController::class, 'delete'])->middleware('admin.permission:users.delete');
});

/*
|--------------------------------------------------------------------------
| Server Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/servers
|
*/
Route::group(['prefix' => 'servers', 'middleware' => ['admin.permission:servers.view,servers.view_details,servers.manage,servers.create,servers.edit_build,servers.edit_startup,servers.database,servers.delete']], function () {
    Route::get('/', [Admin\Servers\ServerController::class, 'index'])->name('admin.servers');
    Route::get('/new', [Admin\Servers\CreateServerController::class, 'index'])->name('admin.servers.new')->middleware('admin.permission:servers.create');
    Route::get('/view/{server:id}', [Admin\Servers\ServerViewController::class, 'index'])->name('admin.servers.view');

    Route::group(['middleware' => [ServerInstalled::class]], function () {
        Route::get('/view/{server:id}/details', [Admin\Servers\ServerViewController::class, 'details'])->name('admin.servers.view.details');
        Route::get('/view/{server:id}/build', [Admin\Servers\ServerViewController::class, 'build'])->name('admin.servers.view.build');
        Route::get('/view/{server:id}/startup', [Admin\Servers\ServerViewController::class, 'startup'])->name('admin.servers.view.startup');
        Route::get('/view/{server:id}/database', [Admin\Servers\ServerViewController::class, 'database'])->name('admin.servers.view.database');
        Route::get('/view/{server:id}/mounts', [Admin\Servers\ServerViewController::class, 'mounts'])->name('admin.servers.view.mounts');
    });

    Route::get('/view/{server:id}/manage', [Admin\Servers\ServerViewController::class, 'manage'])->name('admin.servers.view.manage');
    Route::get('/view/{server:id}/delete', [Admin\Servers\ServerViewController::class, 'delete'])->name('admin.servers.view.delete');

    Route::post('/new', [Admin\Servers\CreateServerController::class, 'store'])->middleware('admin.permission:servers.create');
    Route::post('/new/allocations', [Admin\Servers\CreateServerController::class, 'createAllocation'])
        ->name('admin.servers.new.allocations')
        ->middleware(['admin.permission:servers.create', 'admin.permission:allocations.manage']);
    Route::post('/bulk-action', [Admin\Servers\ServerController::class, 'bulkAction'])
        ->name('admin.servers.bulk-action')
        ->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/quick-suspend', [Admin\Servers\ServerController::class, 'quickSuspend'])
        ->name('admin.servers.quick-suspend')
        ->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/build', [Admin\ServersController::class, 'updateBuild'])->middleware('admin.permission:servers.edit_build');
    Route::post('/view/{server:id}/build/allocations', [Admin\ServersController::class, 'createBuildAllocation'])
        ->name('admin.servers.view.build.allocations')
        ->middleware(['admin.permission:servers.edit_build', 'admin.permission:allocations.manage']);
    Route::post('/view/{server:id}/startup', [Admin\ServersController::class, 'saveStartup'])->middleware('admin.permission:servers.edit_startup');
    Route::post('/view/{server:id}/database', [Admin\ServersController::class, 'newDatabase'])->middleware('admin.permission:servers.database');
    Route::post('/view/{server:id}/mounts', [Admin\ServersController::class, 'addMount'])->name('admin.servers.view.mounts.store')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/manage/toggle', [Admin\ServersController::class, 'toggleInstall'])->name('admin.servers.view.manage.toggle')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/manage/suspension', [Admin\ServersController::class, 'manageSuspension'])->name('admin.servers.view.manage.suspension')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/manage/reinstall', [Admin\ServersController::class, 'reinstallServer'])->name('admin.servers.view.manage.reinstall')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/manage/transfer', [Admin\Servers\ServerTransferController::class, 'transfer'])->name('admin.servers.view.manage.transfer')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/manage/transfer/cleanup', [Admin\Servers\ServerTransferController::class, 'cleanupOldNode'])->name('admin.servers.view.manage.transfer.cleanup')->middleware('admin.permission:servers.manage');
    Route::post('/view/{server:id}/delete', [Admin\ServersController::class, 'delete'])->middleware('admin.permission:servers.delete');

    Route::patch('/view/{server:id}/details', [Admin\ServersController::class, 'setDetails'])->middleware('admin.permission:servers.manage');
    Route::patch('/view/{server:id}/database', [Admin\ServersController::class, 'resetDatabasePassword'])->middleware('admin.permission:servers.database');

    Route::delete('/view/{server:id}/database/{database:id}/delete', [Admin\ServersController::class, 'deleteDatabase'])->name('admin.servers.view.database.delete')->middleware('admin.permission:servers.database');
    Route::delete('/view/{server:id}/mounts/{mount:id}', [Admin\ServersController::class, 'deleteMount'])
        ->name('admin.servers.view.mounts.delete')->middleware('admin.permission:servers.manage');
});

/*
|--------------------------------------------------------------------------
| Node Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/nodes
|
*/
Route::group(['prefix' => 'nodes', 'middleware' => ['admin.permission:nodes.view,nodes.create,nodes.edit,nodes.delete,allocations.manage']], function () {
    Route::get('/', [Admin\Nodes\NodeController::class, 'index'])->name('admin.nodes');
    Route::get('/new', [Admin\NodesController::class, 'create'])->name('admin.nodes.new')->middleware('admin.permission:nodes.create');
    Route::get('/view/{node:id}', [Admin\Nodes\NodeViewController::class, 'index'])->name('admin.nodes.view');
    Route::get('/view/{node:id}/settings', [Admin\Nodes\NodeViewController::class, 'settings'])->name('admin.nodes.view.settings');
    Route::get('/view/{node:id}/configuration', [Admin\Nodes\NodeViewController::class, 'configuration'])->name('admin.nodes.view.configuration');
    Route::get('/view/{node:id}/allocation', [Admin\Nodes\NodeViewController::class, 'allocations'])->name('admin.nodes.view.allocation');
    Route::get('/view/{node:id}/servers', [Admin\Nodes\NodeViewController::class, 'servers'])->name('admin.nodes.view.servers');
    Route::get('/view/{node:id}/system-information', Admin\Nodes\SystemInformationController::class);

    Route::post('/new', [Admin\NodesController::class, 'store'])->middleware('admin.permission:nodes.create');
    Route::post('/view/{node:id}/allocation', [Admin\NodesController::class, 'createAllocation'])->middleware('admin.permission:allocations.manage');
    Route::post('/view/{node:id}/allocation/remove', [Admin\NodesController::class, 'allocationRemoveBlock'])->name('admin.nodes.view.allocation.removeBlock')->middleware('admin.permission:allocations.manage');
    Route::post('/view/{node:id}/allocation/alias', [Admin\NodesController::class, 'allocationSetAlias'])->name('admin.nodes.view.allocation.setAlias')->middleware('admin.permission:allocations.manage');
    Route::post('/view/{node:id}/settings/token', Admin\NodeAutoDeployController::class)->name('admin.nodes.view.configuration.token')->middleware('admin.permission:nodes.edit');

    Route::patch('/view/{node:id}/settings', [Admin\NodesController::class, 'updateSettings'])->middleware('admin.permission:nodes.edit');

    Route::delete('/view/{node:id}/delete', [Admin\NodesController::class, 'delete'])->name('admin.nodes.view.delete')->middleware('admin.permission:nodes.delete');
    Route::delete('/view/{node:id}/allocation/remove/{allocation:id}', [Admin\NodesController::class, 'allocationRemoveSingle'])->name('admin.nodes.view.allocation.removeSingle')->middleware('admin.permission:allocations.manage');
    Route::delete('/view/{node:id}/allocations', [Admin\NodesController::class, 'allocationRemoveMultiple'])->name('admin.nodes.view.allocation.removeMultiple')->middleware('admin.permission:allocations.manage');
});

/*
|--------------------------------------------------------------------------
| Mount Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/mounts
|
*/
Route::group(['prefix' => 'mounts', 'middleware' => ['admin.permission:mounts.view,mounts.manage']], function () {
    Route::get('/', [Admin\MountController::class, 'index'])->name('admin.mounts');
    Route::get('/view/{mount:id}', [Admin\MountController::class, 'view'])->name('admin.mounts.view');

    Route::post('/', [Admin\MountController::class, 'create'])->middleware('admin.permission:mounts.manage');
    Route::post('/{mount:id}/eggs', [Admin\MountController::class, 'addEggs'])->name('admin.mounts.eggs')->middleware('admin.permission:mounts.manage');
    Route::post('/{mount:id}/nodes', [Admin\MountController::class, 'addNodes'])->name('admin.mounts.nodes')->middleware('admin.permission:mounts.manage');

    Route::patch('/view/{mount:id}', [Admin\MountController::class, 'update'])->middleware('admin.permission:mounts.manage');

    Route::delete('/{mount:id}/eggs/{egg_id}', [Admin\MountController::class, 'deleteEgg'])->middleware('admin.permission:mounts.manage');
    Route::delete('/{mount:id}/nodes/{node_id}', [Admin\MountController::class, 'deleteNode'])->middleware('admin.permission:mounts.manage');
});

/*
|--------------------------------------------------------------------------
| Nest Controller Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/nests
|
*/
Route::group(['prefix' => 'nests', 'middleware' => ['admin.permission:nests.view,nests.manage']], function () {
    Route::get('/', [Admin\Nests\NestController::class, 'index'])->name('admin.nests');
    Route::get('/new', [Admin\Nests\NestController::class, 'create'])->name('admin.nests.new')->middleware('admin.permission:nests.manage');
    Route::get('/view/{nest:id}', [Admin\Nests\NestController::class, 'view'])->name('admin.nests.view');
    Route::get('/egg/new', [Admin\Nests\EggController::class, 'create'])->name('admin.nests.egg.new')->middleware('admin.permission:nests.manage');
    Route::get('/egg/{egg:id}', [Admin\Nests\EggController::class, 'view'])->name('admin.nests.egg.view');
    Route::get('/egg/{egg:id}/export', [Admin\Nests\EggShareController::class, 'export'])->name('admin.nests.egg.export');
    Route::get('/egg/{egg:id}/variables', [Admin\Nests\EggVariableController::class, 'view'])->name('admin.nests.egg.variables');
    Route::get('/egg/{egg:id}/scripts', [Admin\Nests\EggScriptController::class, 'index'])->name('admin.nests.egg.scripts');

    Route::post('/new', [Admin\Nests\NestController::class, 'store'])->middleware('admin.permission:nests.manage');
    Route::post('/import', [Admin\Nests\EggShareController::class, 'import'])->name('admin.nests.egg.import')->middleware('admin.permission:nests.manage');
    Route::post('/egg/new', [Admin\Nests\EggController::class, 'store'])->middleware('admin.permission:nests.manage');
    Route::post('/egg/{egg:id}/variables', [Admin\Nests\EggVariableController::class, 'store'])->middleware('admin.permission:nests.manage');

    Route::put('/egg/{egg:id}', [Admin\Nests\EggShareController::class, 'update'])->middleware('admin.permission:nests.manage');

    Route::patch('/view/{nest:id}', [Admin\Nests\NestController::class, 'update'])->middleware('admin.permission:nests.manage');
    Route::patch('/egg/{egg:id}', [Admin\Nests\EggController::class, 'update'])->middleware('admin.permission:nests.manage');
    Route::patch('/egg/{egg:id}/scripts', [Admin\Nests\EggScriptController::class, 'update'])->middleware('admin.permission:nests.manage');
    Route::patch('/egg/{egg:id}/variables/{variable:id}', [Admin\Nests\EggVariableController::class, 'update'])->name('admin.nests.egg.variables.edit')->middleware('admin.permission:nests.manage');

    Route::delete('/view/{nest:id}', [Admin\Nests\NestController::class, 'destroy'])->middleware('admin.permission:nests.manage');
    Route::delete('/egg/{egg:id}', [Admin\Nests\EggController::class, 'destroy'])->middleware('admin.permission:nests.manage');
    Route::delete('/egg/{egg:id}/variables/{variable:id}', [Admin\Nests\EggVariableController::class, 'destroy'])->middleware('admin.permission:nests.manage');
});

/*
|--------------------------------------------------------------------------
| Transferred Backups & Orphan Containers Cleanup Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/cleanup
|
*/
Route::group(['prefix' => 'cleanup', 'middleware' => ['admin.permission:servers.delete']], function () {
    Route::get('/', [Admin\CleanupController::class, 'index'])->name('admin.cleanup');
    Route::post('/transfers/delete', [Admin\CleanupController::class, 'deleteTransfers'])->name('admin.cleanup.transfers.delete');
    Route::post('/transfers/archive-stale', [Admin\CleanupController::class, 'archiveStaleTransfers'])->name('admin.cleanup.transfers.archive-stale');
    Route::post('/scan', [Admin\CleanupController::class, 'scanNodes'])->name('admin.cleanup.scan');
    Route::post('/orphans/delete', [Admin\CleanupController::class, 'deleteOrphans'])->name('admin.cleanup.orphans.delete');
});

/*
|--------------------------------------------------------------------------
| Node IP & Allocation Manager Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/ip-manager
|
*/
Route::group(['prefix' => 'ip-manager', 'middleware' => ['admin.permission:allocations.manage']], function () {
    Route::get('/', [Admin\IpManagerController::class, 'index'])->name('admin.ip-manager');
    Route::post('/migrate', [Admin\IpManagerController::class, 'migrate'])->name('admin.ip-manager.migrate');
    Route::post('/delete-abandoned', [Admin\IpManagerController::class, 'deleteAbandoned'])->name('admin.ip-manager.delete-abandoned');
    Route::post('/purge-ip', [Admin\IpManagerController::class, 'purgeIp'])->name('admin.ip-manager.purge-ip');
    Route::post('/sync', [Admin\IpManagerController::class, 'sync'])->name('admin.ip-manager.sync');
    Route::post('/clean-orphans', [Admin\IpManagerController::class, 'cleanOrphans'])->name('admin.ip-manager.clean-orphans');
});

/*
|--------------------------------------------------------------------------
| Abandoned Offline Node Deleter & Revert Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/nodes/abandoned
|
*/
Route::group(['prefix' => 'nodes/abandoned', 'middleware' => ['admin.permission:nodes.delete']], function () {
    Route::get('/{node:id}/check-offline', [Admin\AbandonedNodeController::class, 'checkStatus'])->name('admin.nodes.abandoned.check');
    Route::post('/{node:id}/destroy', [Admin\AbandonedNodeController::class, 'destroy'])->name('admin.nodes.abandoned.destroy');
    Route::post('/revert', [Admin\AbandonedNodeController::class, 'revert'])->name('admin.nodes.abandoned.revert');
    Route::get('/backup/{filename}', [Admin\AbandonedNodeController::class, 'downloadBackup'])->name('admin.nodes.abandoned.download');
});

/*
|--------------------------------------------------------------------------
| License & Activation Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/license
|
*/
Route::group(['prefix' => 'license', 'middleware' => ['admin.permission:admin.license']], function () {
    Route::get('/', [Admin\LicenseController::class, 'index'])->name('admin.license');
    Route::post('/', [Admin\LicenseController::class, 'update'])->name('admin.license.update');
    Route::post('/refresh', [Admin\LicenseController::class, 'refresh'])->name('admin.license.refresh');
});

/*
|--------------------------------------------------------------------------
| Google Drive Backup Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/gdrive
|
*/
Route::group(['prefix' => 'gdrive', 'middleware' => ['admin.permission:gdrive.manage']], function () {
    Route::get('/', [Admin\GoogleDriveController::class, 'index'])->name('admin.gdrive');
    Route::post('/', [Admin\GoogleDriveController::class, 'update'])->name('admin.gdrive.update');
    Route::post('/test', [Admin\GoogleDriveController::class, 'test'])->name('admin.gdrive.test');
    Route::post('/sync/{backup}', [Admin\GoogleDriveController::class, 'sync'])->name('admin.gdrive.sync');
    Route::delete('/{gdriveBackup}', [Admin\GoogleDriveController::class, 'destroy'])->name('admin.gdrive.delete');
    Route::post('/prune', [Admin\GoogleDriveController::class, 'prune'])->name('admin.gdrive.prune');
    Route::post('/migrate', [Admin\GoogleDriveController::class, 'migrateDb'])->name('admin.gdrive.migrate');
});

/*
|--------------------------------------------------------------------------
| Authentik SSO Configuration Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/authentik
|
*/
Route::group(['prefix' => 'authentik', 'middleware' => ['admin.permission:authentik.manage']], function () {
    Route::get('/', [Admin\AuthentikController::class, 'index'])->name('admin.authentik');
    Route::post('/', [Admin\AuthentikController::class, 'update'])->name('admin.authentik.update');
    Route::post('/test', [Admin\AuthentikController::class, 'test'])->name('admin.authentik.test');
});

/*
|--------------------------------------------------------------------------
| OAuth 2.0 Server & Inbound Provider Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/oauth
|
*/
Route::group(['prefix' => 'oauth', 'middleware' => ['admin.permission:oauth.manage']], function () {
    // OAuth 2.0 Server Client Applications
    Route::get('/apps', [Admin\OAuthAppController::class, 'index'])->name('admin.oauth.apps');
    Route::post('/apps', [Admin\OAuthAppController::class, 'store'])->name('admin.oauth.apps.store');
    Route::match(['PUT', 'PATCH'], '/apps/{client}', [Admin\OAuthAppController::class, 'update'])->name('admin.oauth.apps.update');
    Route::post('/apps/{client}/regenerate', [Admin\OAuthAppController::class, 'regenerateSecret'])->name('admin.oauth.apps.regenerate');
    Route::delete('/apps/{client}', [Admin\OAuthAppController::class, 'destroy'])->name('admin.oauth.apps.delete');

    // Inbound Social & Enterprise Providers
    Route::get('/providers', [Admin\OAuthProviderController::class, 'index'])->name('admin.oauth.providers');
    Route::post('/providers/{provider}', [Admin\OAuthProviderController::class, 'update'])->name('admin.oauth.providers.update');
});

/*
|--------------------------------------------------------------------------
| Roles & Staff Management Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/roles
|
*/
Route::group(['prefix' => 'roles', 'middleware' => ['admin.permission:roles.manage']], function () {
    Route::get('/', [Admin\RoleController::class, 'index'])->name('admin.roles');
    Route::post('/store', [Admin\RoleController::class, 'storeRole'])->name('admin.roles.store');
    Route::put('/{role}', [Admin\RoleController::class, 'updateRole'])->name('admin.roles.update');
    Route::delete('/{role}', [Admin\RoleController::class, 'destroyRole'])->name('admin.roles.delete');
    Route::post('/reset-presets', [Admin\RoleController::class, 'resetPresets'])->name('admin.roles.reset');
    Route::post('/assign-staff', [Admin\RoleController::class, 'assignStaff'])->name('admin.roles.staff.assign');
    Route::delete('/staff/{staff}', [Admin\RoleController::class, 'removeStaff'])->name('admin.roles.staff.remove');
    Route::post('/staff/{staff}/toggle', [Admin\RoleController::class, 'toggleStaffStatus'])->name('admin.roles.staff.toggle');
});

/*
|--------------------------------------------------------------------------
| Lunar Shield XDP & Proxy Control Routes
|--------------------------------------------------------------------------
|
| Endpoint: /admin/lunar-shield
|
*/
Route::group(['prefix' => 'lunar-shield', 'middleware' => ['admin.permission:nodes.view,nodes.manage']], function () {
    Route::get('/', [Admin\LunarShieldController::class, 'index'])->name('admin.lunar-shield');
    Route::get('/status', [Admin\LunarShieldController::class, 'status'])->name('admin.lunar-shield.status');
    Route::post('/fail-open', [Admin\LunarShieldController::class, 'toggleFailOpen'])->name('admin.lunar-shield.fail-open');
    Route::post('/deploy-bundle', [Admin\LunarShieldController::class, 'generateBundle'])->name('admin.lunar-shield.deploy-bundle');
    Route::post('/install-link', [Admin\LunarShieldController::class, 'createInstallLink'])->name('admin.lunar-shield.install-link');
    Route::post('/provision', [Admin\LunarShieldController::class, 'provisionMesh'])->name('admin.lunar-shield.provision');
    Route::post('/profiles', [Admin\LunarShieldController::class, 'saveProfile'])->name('admin.lunar-shield.profiles.save');
    Route::post('/profiles/{profileId}/activate', [Admin\LunarShieldController::class, 'activateProfile'])->name('admin.lunar-shield.profiles.activate');
    Route::delete('/profiles/{profileId}', [Admin\LunarShieldController::class, 'deleteProfile'])->name('admin.lunar-shield.profiles.delete');
});
