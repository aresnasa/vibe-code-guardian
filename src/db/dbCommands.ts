/**
 * Database Commands Registration
 * Registers all database-related VS Code commands
 */

import * as vscode from 'vscode';
import { DatabaseManager } from './databaseManager';
import { DatabaseTreeProvider, DbTreeItem } from './dbTreeProvider';
import { DbQueryWebview } from './dbQueryWebview';
import { DatabaseType, DATABASE_TYPE_META, CliToolInfo } from './types';

export function registerDbCommands(
    context: vscode.ExtensionContext,
    dbManager: DatabaseManager,
    dbTreeProvider: DatabaseTreeProvider
): void {
    const queryWebview = new DbQueryWebview(dbManager);
    context.subscriptions.push({ dispose: () => queryWebview.dispose() });

    // Add Database Connection
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.addConnection', async () => {
            // Step 1: Choose database type
            const dbTypes = Object.values(DATABASE_TYPE_META);
            const selectedType = await vscode.window.showQuickPick(
                dbTypes.map(meta => ({
                    label: `${meta.icon} ${meta.label}`,
                    description: meta.description,
                    detail: `Default port: ${meta.defaultPort} · CLI: ${meta.cliTool}`,
                    meta
                })),
                { placeHolder: 'Select database type', title: 'Add Database Connection' }
            );
            if (!selectedType) { return; }

            const meta = selectedType.meta;

            // Step 2: Connection name
            const name = await vscode.window.showInputBox({
                prompt: 'Connection name',
                value: `${meta.label} Connection`,
                placeHolder: 'e.g., Production MySQL'
            });
            if (!name) { return; }

            // Step 3: Host
            const host = await vscode.window.showInputBox({
                prompt: 'Host address',
                value: 'localhost',
                placeHolder: 'e.g., localhost or 192.168.1.100'
            });
            if (!host) { return; }

            // Step 4: Port
            const portStr = await vscode.window.showInputBox({
                prompt: 'Port number',
                value: String(meta.defaultPort),
                placeHolder: String(meta.defaultPort)
            });
            if (!portStr) { return; }
            const port = parseInt(portStr, 10);
            if (isNaN(port)) {
                vscode.window.showErrorMessage('Invalid port number');
                return;
            }

            // Step 5: Username
            const username = await vscode.window.showInputBox({
                prompt: 'Username (optional for some databases)',
                value: meta.type === 'redis' ? '' : (meta.type === 'clickhouse' ? 'default' : 'root'),
                placeHolder: 'Username'
            });

            // Step 6: Password
            const password = await vscode.window.showInputBox({
                prompt: 'Password (leave empty if none)',
                password: true,
                placeHolder: 'Password'
            });

            // Step 7: Default database
            const database = await vscode.window.showInputBox({
                prompt: 'Default database (optional)',
                placeHolder: meta.type === 'redis' ? 'DB index (0-15)' : 'Database name'
            });

            // Add connection
            try {
                const conn = await dbManager.addConnection({
                    name,
                    type: meta.type,
                    host,
                    port,
                    username: username || undefined,
                    password: password || undefined,
                    database: database || undefined
                });

                vscode.window.showInformationMessage(`✅ Database connection "${name}" added`);

                // Offer to test connection
                const testNow = await vscode.window.showInformationMessage(
                    'Test the connection now?',
                    'Test Now',
                    'Later'
                );
                if (testNow === 'Test Now') {
                    await vscode.commands.executeCommand('vibeCodeGuardian.db.connect', conn.id);
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to add connection: ${error}`);
            }
        })
    );

    // Connect to Database
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.connect', async (item?: DbTreeItem | string) => {
            const connectionId = typeof item === 'string' ? item : item?.connectionId;
            if (!connectionId) {
                vscode.window.showWarningMessage('Please select a connection to connect');
                return;
            }

            const conn = dbManager.getConnection(connectionId);
            if (!conn) { return; }

            if (conn.status === 'connected') {
                vscode.window.showInformationMessage(`Already connected to "${conn.name}"`);
                return;
            }

            vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: `Connecting to ${conn.name}...`,
                cancellable: false
            }, async () => {
                const success = await dbManager.connect(connectionId);
                if (success) {
                    vscode.window.showInformationMessage(`🟢 Connected to ${conn.name}`);
                } else {
                    vscode.window.showErrorMessage(`🔴 Failed to connect to ${conn.name}. Check your connection settings and ensure the CLI tool is installed.`);
                }
            });
        })
    );

    // Disconnect from Database
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.disconnect', async (item?: DbTreeItem | string) => {
            const connectionId = typeof item === 'string' ? item : item?.connectionId;
            if (!connectionId) { return; }

            await dbManager.disconnect(connectionId);
            const conn = dbManager.getConnection(connectionId);
            if (conn) {
                vscode.window.showInformationMessage(`Disconnected from ${conn.name}`);
            }
        })
    );

    // Remove Database Connection
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.removeConnection', async (item?: DbTreeItem | string) => {
            const connectionId = typeof item === 'string' ? item : item?.connectionId;
            if (!connectionId) { return; }

            const conn = dbManager.getConnection(connectionId);
            if (!conn) { return; }

            const confirm = await vscode.window.showWarningMessage(
                `Remove connection "${conn.name}"?`,
                { modal: true },
                'Remove',
                'Cancel'
            );

            if (confirm === 'Remove') {
                await dbManager.removeConnection(connectionId);
                vscode.window.showInformationMessage(`🗑️ Connection "${conn.name}" removed`);
            }
        })
    );

    // Edit Database Connection
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.editConnection', async (item?: DbTreeItem | string) => {
            const connectionId = typeof item === 'string' ? item : item?.connectionId;
            if (!connectionId) { return; }

            const conn = dbManager.getConnection(connectionId);
            if (!conn) { return; }

            const meta = DATABASE_TYPE_META[conn.type];
            const fields = [
                { key: 'name', label: 'Name', value: conn.name },
                { key: 'host', label: 'Host', value: conn.host },
                { key: 'port', label: 'Port', value: String(conn.port) },
                { key: 'username', label: 'Username', value: conn.username || '' },
                { key: 'database', label: 'Database', value: conn.database || '' }
            ];

            const selected = await vscode.window.showQuickPick(
                fields.map(f => ({
                    label: `${f.label}: ${f.value}`,
                    key: f.key
                })),
                { placeHolder: 'Select field to edit' }
            );

            if (!selected) { return; }

            const field = fields.find(f => f.key === selected.key)!;
            const newValue = await vscode.window.showInputBox({
                prompt: `Edit ${field.label}`,
                value: field.value
            });

            if (newValue === undefined) { return; }

            const updates: Record<string, unknown> = {};
            if (selected.key === 'port') {
                updates.port = parseInt(newValue, 10);
            } else {
                updates[selected.key] = newValue || undefined;
            }

            await dbManager.updateConnection(connectionId, updates);
            vscode.window.showInformationMessage(`✅ Updated ${field.label}`);
        })
    );

    // Test Connection
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.testConnection', async (item?: DbTreeItem | string) => {
            const connectionId = typeof item === 'string' ? item : item?.connectionId;
            if (!connectionId) { return; }

            const conn = dbManager.getConnection(connectionId);
            if (!conn) { return; }

            const meta = DATABASE_TYPE_META[conn.type];
            vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: `Testing connection to ${conn.name}...`,
                cancellable: false
            }, async () => {
                const success = await dbManager.testConnection(connectionId);
                if (success) {
                    vscode.window.showInformationMessage(`✅ Connection to ${conn.name} (${meta.label}) successful!`);
                } else {
                    vscode.window.showErrorMessage(`❌ Connection to ${conn.name} failed. Check settings and ensure ${meta.cliTool} is installed.`);
                }
            });
        })
    );

    // Execute Query
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.executeQuery', async (item?: DbTreeItem | string) => {
            let connectionId: string | undefined;
            let database: string | undefined;

            if (typeof item === 'string') {
                connectionId = item;
            } else if (item) {
                connectionId = item.connectionId;
                database = item.databaseName;
            }

            if (!connectionId) {
                // Let user pick from connected databases
                const connections = dbManager.getConnections().filter(c => c.status === 'connected');
                if (connections.length === 0) {
                    vscode.window.showWarningMessage('No active connections. Please connect to a database first.');
                    return;
                }
                const selected = await vscode.window.showQuickPick(
                    connections.map(c => ({
                        label: `${DATABASE_TYPE_META[c.type].icon} ${c.name}`,
                        description: `${c.host}:${c.port}`,
                        connectionId: c.id
                    })),
                    { placeHolder: 'Select a connection to query' }
                );
                if (!selected) { return; }
                connectionId = selected.connectionId;
            }

            const conn = dbManager.getConnection(connectionId);
            if (!conn) { return; }

            if (conn.status !== 'connected') {
                const connect = await vscode.window.showWarningMessage(
                    'Not connected. Connect first?',
                    'Connect',
                    'Cancel'
                );
                if (connect === 'Connect') {
                    const success = await dbManager.connect(connectionId);
                    if (!success) { return; }
                } else {
                    return;
                }
            }

            queryWebview.show(connectionId, database);
        })
    );

    // Quick Query (inline input)
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.quickQuery', async (item?: DbTreeItem) => {
            if (!item?.connectionId) { return; }

            const query = await vscode.window.showInputBox({
                prompt: 'Enter query',
                placeHolder: 'SELECT * FROM table_name LIMIT 10'
            });
            if (!query) { return; }

            try {
                const result = await dbManager.executeQuery(item.connectionId, query, item.databaseName);
                if (result.error) {
                    vscode.window.showErrorMessage(`Query error: ${result.error}`);
                } else if (result.rows && result.rows.length > 0) {
                    // Show in output channel
                    const outputChannel = vscode.window.createOutputChannel('DB Query Result');
                    const columns = result.columns || Object.keys(result.rows[0]);
                    const header = columns.join('\t');
                    const rows = result.rows.map(r => columns.map(c => String(r[c] ?? 'NULL')).join('\t')).join('\n');
                    outputChannel.appendLine(`${header}\n${rows}`);
                    outputChannel.appendLine(`\n--- ${result.rowCount ?? result.rows.length} rows in ${result.executionTime}ms ---`);
                    outputChannel.show(true);
                } else {
                    vscode.window.showInformationMessage(`Query executed in ${result.executionTime}ms. No results returned.`);
                }
            } catch (error) {
                vscode.window.showErrorMessage(`Query failed: ${error}`);
            }
        })
    );

    // Refresh Database Tree
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.refresh', () => {
            dbTreeProvider.refresh();
        })
    );

    // Check CLI Tools
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.checkCliTools', async () => {
            const tools = await dbManager.checkCliTools();
            const items = tools.map(tool => ({
                label: tool.available ? `✅ ${tool.name}` : `❌ ${tool.name}`,
                description: tool.version || '',
                detail: tool.available
                    ? `Path: ${tool.path || 'N/A'}${tool.version ? ` · Version: ${tool.version}` : ''}`
                    : 'Not found - install to enable this database type'
            }));

            await vscode.window.showQuickPick(items, {
                placeHolder: 'Database CLI Tools Availability',
                title: 'Database CLI Tools Check'
            });
        })
    );

    // Copy Connection String
    context.subscriptions.push(
        vscode.commands.registerCommand('vibeCodeGuardian.db.copyConnectionString', async (item?: DbTreeItem) => {
            if (!item?.connectionId) { return; }
            const conn = dbManager.getConnection(item.connectionId);
            if (!conn) { return; }

            const connectionString = buildConnectionString(conn);
            await vscode.env.clipboard.writeText(connectionString);
            vscode.window.showInformationMessage(`📋 Connection string copied to clipboard`);
        })
    );
}

function buildConnectionString(conn: import('./types').DatabaseConnection): string {
    switch (conn.type) {
        case 'mysql':
        case 'doris':
            return `mysql://${conn.username || 'root'}${conn.password ? ':***' : ''}@${conn.host}:${conn.port}/${conn.database || ''}`;
        case 'postgresql':
            return `postgresql://${conn.username || 'postgres'}${conn.password ? ':***' : ''}@${conn.host}:${conn.port}/${conn.database || ''}`;
        case 'redis':
            return `redis://${conn.password ? ':***@' : ''}${conn.host}:${conn.port}/${conn.database || '0'}`;
        case 'mongodb':
            return `mongodb://${conn.username || ''}${conn.password ? ':***' : ''}@${conn.host}:${conn.port}/${conn.database || 'admin'}`;
        case 'kafka':
            return `${conn.host}:${conn.port}`;
        case 'cassandra':
            return `cassandra://${conn.username || ''}@${conn.host}:${conn.port}/${conn.database || ''}`;
        case 'clickhouse':
            return `clickhouse://${conn.username || 'default'}${conn.password ? ':***' : ''}@${conn.host}:${conn.port}/${conn.database || ''}`;
        default:
            return `${conn.host}:${conn.port}`;
    }
}