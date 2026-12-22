import React, { useState, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faDatabase,
    faEye,
    faEyeSlash,
    faTrashAlt,
    faFileExport,
    faFileImport,
    faExternalLinkAlt,
    faSpinner,
    faKey,
    faTerminal,
    faCode,
    faCopy,
    faCheck,
} from '@fortawesome/free-solid-svg-icons';
import Modal from '@/components/elements/Modal';
import { Form, Formik, FormikHelpers } from 'formik';
import Field from '@/components/elements/Field';
import { object, string } from 'yup';
import FlashMessageRender from '@/components/FlashMessageRender';
import { ServerContext } from '@/state/server';
import deleteServerDatabase from '@/api/server/databases/deleteServerDatabase';
import { httpErrorToHuman } from '@/api/http';
import RotatePasswordButton from '@/components/server/databases/RotatePasswordButton';
import Can from '@/components/elements/Can';
import { ServerDatabase } from '@/api/server/databases/getServerDatabases';
import useFlash from '@/plugins/useFlash';
import Button from '@/components/elements/Button';
import { exportDatabase, getPhpMyAdminUrl, getDatabaseStats, DatabaseStatsResponse } from '@/api/server/databases/databaseManagement';
import ImportDatabaseModal from '@/components/server/databases/ImportDatabaseModal';
import { SqlConsoleModal } from '@/components/server/databases/SqlConsoleModal';
import { ConnectionCheatSheetModal } from '@/components/server/databases/ConnectionCheatSheetModal';
import { trackRecentDownload } from '@/helpers';

interface Props {
    database: ServerDatabase;
    className?: string;
    defaultExpanded?: boolean;
}

export default ({ database, className, defaultExpanded = true }: Props) => {
    const server = ServerContext.useStoreState((state) => state.server.data);
    const uuid = server?.uuid || '';
    const { addError, addFlash, clearFlashes } = useFlash();

    const [deleteModalVisible, setDeleteModalVisible] = useState(false);
    const [importVisible, setImportVisible] = useState(false);
    const [sqlConsoleVisible, setSqlConsoleVisible] = useState(false);
    const [cheatSheetVisible, setCheatSheetVisible] = useState(false);

    const [isExporting, setIsExporting] = useState(false);
    const [isPmaLoading, setIsPmaLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [expanded, setExpanded] = useState<boolean>(defaultExpanded);

    const [stats, setStats] = useState<DatabaseStatsResponse | null>(null);
    const [statsLoading, setStatsLoading] = useState(true);

    const appendDatabase = ServerContext.useStoreActions((actions) => actions.databases.appendDatabase);
    const removeDatabase = ServerContext.useStoreActions((actions) => actions.databases.removeDatabase);

    useEffect(() => {
        let isMounted = true;
        setStatsLoading(true);
        getDatabaseStats(uuid, database.id)
            .then((res) => {
                if (isMounted) setStats(res);
            })
            .catch((err) => {
                console.warn('Database stats fetch warning:', err);
            })
            .finally(() => {
                if (isMounted) setStatsLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [uuid, database.id]);

    const handleCopy = (text: string, key: string) => {
        navigator.clipboard.writeText(text);
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 2000);
    };

    const handleExport = () => {
        setIsExporting(true);
        clearFlashes('databases');
        trackRecentDownload({
            name: `${database.name}_${new Date().toISOString().slice(0, 10)}.sql`,
            type: 'database',
            size: stats?.size_bytes || 4.2 * 1024 * 1024,
            serverName: server?.name,
            serverId: server?.id,
            serverUuid: server?.uuid,
            serverNode: server?.node,
        });
        exportDatabase(uuid, database.id, database.name)
            .then(() => {
                addFlash({
                    key: 'databases',
                    type: 'success',
                    message: `Exported SQL dump for ${database.name} successfully.`,
                });
            })
            .catch((error) => {
                console.error(error);
                addFlash({
                    key: 'databases',
                    type: 'error',
                    message: `Failed to export database: ${httpErrorToHuman(error)}`,
                });
            })
            .finally(() => setIsExporting(false));
    };

    const handlePma = () => {
        setIsPmaLoading(true);
        clearFlashes('databases');

        // Pre-open window synchronously to prevent browser popup blockers from suppressing it
        const pmaWindow = window.open('about:blank', '_blank');

        getPhpMyAdminUrl(uuid, database.id)
            .then((res) => {
                if (!res.installed) {
                    if (pmaWindow) pmaWindow.close();
                    addFlash({
                        key: 'databases',
                        type: 'warning',
                        title: 'phpMyAdmin Setup Required',
                        message: res.message || 'phpMyAdmin is not installed yet.',
                    });
                } else if (res.url) {
                    if (pmaWindow) {
                        pmaWindow.location.href = res.url;
                    } else {
                        window.open(res.url, '_blank');
                    }
                } else {
                    if (pmaWindow) {
                        pmaWindow.location.href = '/pma/';
                    }
                }
            })
            .catch((error) => {
                console.error(error);
                // Fallback: If SSO token failed, navigate opened tab to /pma/ so user still accesses phpMyAdmin
                if (pmaWindow) {
                    pmaWindow.location.href = '/pma/';
                }
                addFlash({
                    key: 'databases',
                    type: 'info',
                    message: 'Opened phpMyAdmin directly. You can log in using your database credentials.',
                });
            })
            .finally(() => setIsPmaLoading(false));
    };

    const schema = object().shape({
        confirm: string()
            .required('The database name must be provided.')
            .oneOf([database.name.split('_', 2)[1], database.name], 'The database name must be provided.'),
    });

    const submit = (values: { confirm: string }, { setSubmitting }: FormikHelpers<{ confirm: string }>) => {
        clearFlashes();
        deleteServerDatabase(uuid, database.id)
            .then(() => {
                setDeleteModalVisible(false);
                setTimeout(() => removeDatabase(database.id), 150);
            })
            .catch((error) => {
                console.error(error);
                setSubmitting(false);
                addError({ key: 'database:delete', message: httpErrorToHuman(error) });
            });
    };

    return (
        <>
            {/* Delete Modal */}
            <Formik onSubmit={submit} initialValues={{ confirm: '' }} validationSchema={schema} isInitialValid={false}>
                {({ isSubmitting, isValid, resetForm }) => (
                    <Modal
                        visible={deleteModalVisible}
                        dismissable={!isSubmitting}
                        showSpinnerOverlay={isSubmitting}
                        onDismissed={() => {
                            setDeleteModalVisible(false);
                            resetForm();
                        }}
                    >
                        <FlashMessageRender byKey={'database:delete'} className="mb-4" />
                        <h2 className="text-xl font-medium text-white mb-2">Confirm Database Deletion</h2>
                        <p className="text-xs text-neutral-400 leading-relaxed">
                            Deleting a database is an irreversible action. This will permanently delete{' '}
                            <strong className="text-white font-mono">{database.name}</strong> and purge all associated tables and records.
                        </p>
                        <Form className="m-0 mt-4">
                            <Field
                                type={'text'}
                                id={'confirm_name'}
                                name={'confirm'}
                                label={'Confirm Database Name'}
                                description={'Enter the database name to confirm deletion.'}
                            />
                            <div className="mt-6 flex items-center justify-end gap-2">
                                <Button type={'button'} isSecondary onClick={() => setDeleteModalVisible(false)}>
                                    Cancel
                                </Button>
                                <Button type={'submit'} color={'red'} disabled={!isValid}>
                                    Delete Database
                                </Button>
                            </div>
                        </Form>
                    </Modal>
                )}
            </Formik>

            {/* SQL Console Modal */}
            <SqlConsoleModal
                database={database}
                visible={sqlConsoleVisible}
                onDismissed={() => setSqlConsoleVisible(false)}
            />

            {/* Connection Cheat Sheet Modal */}
            <ConnectionCheatSheetModal
                database={database}
                visible={cheatSheetVisible}
                onDismissed={() => setCheatSheetVisible(false)}
            />

            {/* Import Modal */}
            <ImportDatabaseModal
                database={database}
                visible={importVisible}
                onDismissed={() => setImportVisible(false)}
            />

            {/* Luxury Database Card */}
            <div className={`gta-db-card p-4 rounded-xl border border-[#1F1F1F] bg-[#050505] hover:border-neutral-700/60 transition-all duration-200 mb-4 shadow-sm ${className || ''}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Left: DB Name, Health & Info */}
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="gta-db-icon-box w-10 h-10 rounded-full bg-[#0F0F0F] border border-[#1F1F1F] flex items-center justify-center text-emerald-400 shrink-0">
                            <FontAwesomeIcon icon={faDatabase} className="text-base" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-2">
                                <span className="gta-db-name text-lg font-extrabold text-white tracking-tight truncate">
                                    {database.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => handleCopy(database.name, 'name')}
                                    className="gta-db-icon-btn text-neutral-400 hover:text-white w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer"
                                    title="Copy database name"
                                >
                                    <FontAwesomeIcon icon={copiedKey === 'name' ? faCheck : faCopy} className={copiedKey === 'name' ? 'text-emerald-400 text-xs' : 'text-xs'} />
                                </button>

                                {stats && stats.table_count > 0 && (
                                    <>
                                        <span className="gta-db-badge text-[11px] font-mono text-neutral-400 bg-[#0A0A0A] px-2.5 py-0.5 rounded-full border border-[#141414]">
                                            {stats.table_count} tables
                                        </span>
                                        <span className="gta-db-badge text-[11px] font-mono text-neutral-400 bg-[#0A0A0A] px-2.5 py-0.5 rounded-full border border-[#141414]">
                                            {stats.size_human}
                                        </span>
                                    </>
                                )}
                            </div>

                            {expanded && (
                                <p className="text-xs text-[#9b93b8] mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                                    <span>Engine: <strong className="text-[#f1eef8] font-mono">{stats?.version || 'MySQL / MariaDB'}</strong></span>
                                    <span>Host: <strong className="text-[#f1eef8] font-mono">{database.connectionString}</strong></span>
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Collapsed Right Actions */}
                    {!expanded && (
                        <div className="gta-db-actions flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => setSqlConsoleVisible(true)}
                                className="gta-db-sql-btn px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                                title="Interactive SQL Console"
                            >
                                <FontAwesomeIcon icon={faTerminal} className="text-[11px]" />
                                <span>SQL Console</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setExpanded(true)}
                                className="px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                            >
                                <span>Show details</span>
                                <span className="text-[10px]">▾</span>
                            </button>
                        </div>
                    )}
                </div>

                {expanded && (
                    <>
                        {/* Unified Connection Parameters Well */}
                        <div className="gta-db-well-group mt-4 p-4 rounded-2xl bg-[#0A0A0A] border border-[#141414] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
                            {/* Endpoint */}
                            <div
                                onClick={() => handleCopy(database.connectionString, 'endpoint')}
                                className="group flex flex-col cursor-pointer min-w-0"
                                title="Click to copy endpoint"
                            >
                                <span className="text-[10px] uppercase text-[#7f7699] font-sans font-semibold tracking-wider flex items-center justify-between">
                                    Endpoint
                                    <FontAwesomeIcon icon={copiedKey === 'endpoint' ? faCheck : faCopy} className={copiedKey === 'endpoint' ? 'text-emerald-400' : 'opacity-0 group-hover:opacity-100 text-[#a89fc0] transition-opacity'} />
                                </span>
                                <span className="text-[#f1eef8] mt-1.5 truncate">{database.connectionString}</span>
                            </div>

                            {/* Username */}
                            <div
                                onClick={() => handleCopy(database.username, 'username')}
                                className="group flex flex-col cursor-pointer min-w-0"
                                title="Click to copy username"
                            >
                                <span className="text-[10px] uppercase text-[#7f7699] font-sans font-semibold tracking-wider flex items-center justify-between">
                                    Username
                                    <FontAwesomeIcon icon={copiedKey === 'username' ? faCheck : faCopy} className={copiedKey === 'username' ? 'text-emerald-400' : 'opacity-0 group-hover:opacity-100 text-[#a89fc0] transition-opacity'} />
                                </span>
                                <span className="text-[#f1eef8] mt-1.5 truncate">{database.username}</span>
                            </div>

                            {/* Password with inline toggle and copy */}
                            <Can action={'database.view_password'}>
                                <div className="flex flex-col min-w-0">
                                    <span className="text-[10px] uppercase text-[#7f7699] font-sans font-semibold tracking-wider">
                                        Password
                                    </span>
                                    <div className="mt-1 flex items-center justify-between gap-2">
                                        <span className="text-[#f1eef8] truncate select-all">
                                            {showPassword ? database.password : '••••••••••••'}
                                        </span>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                className="gta-db-icon-btn text-[#a89fc0] hover:text-white w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer"
                                                title={showPassword ? 'Hide password' : 'Show password'}
                                            >
                                                <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} className="text-xs" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy(database.password || '', 'password')}
                                                className="gta-db-icon-btn text-[#a89fc0] hover:text-white w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer"
                                                title="Copy password"
                                            >
                                                <FontAwesomeIcon icon={copiedKey === 'password' ? faCheck : faCopy} className={copiedKey === 'password' ? 'text-emerald-400 text-xs' : 'text-xs'} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </Can>

                            {/* Connections From */}
                            <div className="flex flex-col min-w-0">
                                <span className="text-[10px] uppercase text-[#7f7699] font-sans font-semibold tracking-wider">
                                    Connections From
                                </span>
                                <span className="text-[#f1eef8] mt-1.5 truncate">
                                    {database.allowConnectionsFrom === '%' ? '% (Any host)' : database.allowConnectionsFrom}
                                </span>
                            </div>
                        </div>

                        {/* Bottom Actions Row */}
                        <div className="gta-db-actions mt-4 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSqlConsoleVisible(true)}
                                    className="gta-db-sql-btn px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
                                    title="Interactive SQL Console"
                                >
                                    <FontAwesomeIcon icon={faTerminal} className="text-[11px]" />
                                    <span>SQL Console</span>
                                </button>

                                <Button
                                    type="button"
                                    isSecondary
                                    size="small"
                                    onClick={() => setCheatSheetVisible(true)}
                                    title="Developer Connection Snippets (.env, Prisma, Python, JDBC)"
                                >
                                    <FontAwesomeIcon icon={faCode} className="mr-1.5 text-[#a89fc0]" />
                                    <span className="text-xs">Connect</span>
                                </Button>

                                <Button
                                    type="button"
                                    isSecondary
                                    size="small"
                                    disabled={isExporting}
                                    onClick={handleExport}
                                    title="Export .sql dump"
                                >
                                    <FontAwesomeIcon icon={isExporting ? faSpinner : faFileExport} spin={isExporting} className="mr-1.5 text-[#a89fc0]" />
                                    <span className="text-xs">Export</span>
                                </Button>

                                <Can action={'database.create'}>
                                    <Button
                                        type="button"
                                        isSecondary
                                        size="small"
                                        onClick={() => setImportVisible(true)}
                                        title="Import .sql or .sql.gz dump"
                                    >
                                        <FontAwesomeIcon icon={faFileImport} className="mr-1.5 text-[#a89fc0]" />
                                        <span className="text-xs">Import</span>
                                    </Button>
                                </Can>

                                <Button
                                    type="button"
                                    isSecondary
                                    size="small"
                                    disabled={isPmaLoading}
                                    onClick={handlePma}
                                    title="Single-Sign-On to phpMyAdmin"
                                >
                                    <span className="text-xs mr-1.5">phpMyAdmin</span>
                                    <FontAwesomeIcon icon={isPmaLoading ? faSpinner : faExternalLinkAlt} spin={isPmaLoading} className="text-[11px] text-[#a89fc0]" />
                                </Button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <Can action={'database.update'}>
                                    <RotatePasswordButton databaseId={database.id} onUpdate={appendDatabase} />
                                </Can>

                                <Can action={'database.delete'}>
                                    <button
                                        type="button"
                                        onClick={() => setDeleteModalVisible(true)}
                                        className="gta-db-delete-btn px-3.5 py-1.5 rounded-full font-semibold text-xs text-rose-400 hover:text-rose-300 transition-colors cursor-pointer flex items-center gap-1.5 select-none"
                                        title="Delete Database"
                                    >
                                        <FontAwesomeIcon icon={faTrashAlt} className="text-xs" />
                                        <span>Delete</span>
                                    </button>
                                </Can>

                                <button
                                    type="button"
                                    onClick={() => setExpanded(false)}
                                    className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer transition-all"
                                    title="Collapse details"
                                >
                                    <span className="text-[10px]">▴</span>
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </>
    );
};
