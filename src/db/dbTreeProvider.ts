/**
 * Database Explorer Tree View Provider
 * Shows database connections, databases, and tables in the sidebar
 */

import * as vscode from 'vscode';
import { DatabaseManager } from './databaseManager';
import { DatabaseConnection, DatabaseType, DATABASE_TYPE_META, ConnectionStatus } from './types';

/** Tree item types for context menu routing */
export type DbTreeItemType = 'connection' | 'database' | 'table' | 'column' | 'connections-group' | 'empty';

export class DbTreeItem extends vscode.TreeItem {
    constructor(
        public readonly item_type: DbTreeItemType,
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly connectionId?: string,
        public readonly databaseName?: string,
        public readonly tableName?: string,
        public readonly columnName?: string
    ) {
        super(label, collapsibleState);
    }
}

export class DatabaseTreeProvider implements vscode.TreeDataProvider<DbTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<DbTreeItem | undefined | null>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(private dbManager: DatabaseManager) {
        this.dbManager.onDidChangeTreeData(() => this.refresh());
    }

    refresh(): void {
        this._onDidChangeTreeData.fire(undefined);
    }

    getTreeItem(element: DbTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: DbTreeItem): Promise<DbTreeItem[]> {
        if (!element) {
            // Root level: show all connections
            return this.getConnectionItems();
        }

        switch (element.item_type) {
            case 'connection':
                return this.getDatabaseItems(element.connectionId!);
            case 'database':
                return this.getTableItems(element.connectionId!, element.databaseName!);
            case 'table':
                return this.getColumnItems(element.connectionId!, element.databaseName!, element.tableName!);
            default:
                return [];
        }
    }

    private getConnectionItems(): DbTreeItem[] {
        const connections = this.dbManager.getConnections();

        if (connections.length === 0) {
            return [new DbTreeItem(
                'empty',
                'No database connections',
                vscode.TreeItemCollapsibleState.None
            )];
        }

        return connections.map(conn => {
            const meta = DATABASE_TYPE_META[conn.type];
            const statusIcon = this.getStatusIcon(conn.status);
            const item = new DbTreeItem(
                'connection',
                `${statusIcon} ${conn.name}`,
                conn.status === 'connected'
                    ? vscode.TreeItemCollapsibleState.Collapsed
                    : vscode.TreeItemCollapsibleState.None,
                conn.id
            );
            item.description = `${meta.label} · ${conn.host}:${conn.port}`;
            item.tooltip = `${meta.label} - ${conn.host}:${conn.port}${conn.database ? ` · ${conn.database}` : ''}\nStatus: ${conn.status}${conn.lastConnected ? `\nLast connected: ${new Date(conn.lastConnected).toLocaleString()}` : ''}`;
            item.iconPath = new vscode.ThemeIcon(this.getDatabaseIcon(conn.type));
            item.contextValue = conn.status === 'connected' ? 'db-connected' : 'db-disconnected';
            return item;
        });
    }

    private async getDatabaseItems(connectionId: string): Promise<DbTreeItem[]> {
        const conn = this.dbManager.getConnection(connectionId);
        if (!conn || conn.status !== 'connected') {
            return [];
        }

        try {
            const databases = await this.dbManager.listDatabases(connectionId);
            return databases.map(db => {
                const item = new DbTreeItem(
                    'database',
                    `📦 ${db.name}`,
                    vscode.TreeItemCollapsibleState.Collapsed,
                    connectionId,
                    db.name
                );
                item.description = db.type;
                item.tooltip = `${db.name} (${db.type})`;
                item.iconPath = new vscode.ThemeIcon('database');
                item.contextValue = 'db-database';
                return item;
            });
        } catch (error) {
            return [new DbTreeItem(
                'empty',
                `Error: ${(error as Error).message}`,
                vscode.TreeItemCollapsibleState.None
            )];
        }
    }

    private async getTableItems(connectionId: string, databaseName: string): Promise<DbTreeItem[]> {
        try {
            const tables = await this.dbManager.listTables(connectionId, databaseName);
            return tables.map(table => {
                const typeIcon = this.getTableTypeIcon(table.type);
                const item = new DbTreeItem(
                    'table',
                    `${typeIcon} ${table.name}`,
                    vscode.TreeItemCollapsibleState.Collapsed,
                    connectionId,
                    databaseName,
                    table.name
                );
                item.description = table.rowCount !== undefined ? `${table.rowCount} rows` : table.type;
                item.tooltip = `${table.name} (${table.type})${table.schema ? ` · Schema: ${table.schema}` : ''}`;
                item.iconPath = new vscode.ThemeIcon(this.getTableIcon(table.type));
                item.contextValue = 'db-table';
                return item;
            });
        } catch (error) {
            return [new DbTreeItem(
                'empty',
                `Error: ${(error as Error).message}`,
                vscode.TreeItemCollapsibleState.None
            )];
        }
    }

    private async getColumnItems(connectionId: string, databaseName: string, tableName: string): Promise<DbTreeItem[]> {
        try {
            const columns = await this.dbManager.describeTable(connectionId, databaseName, tableName);
            if (columns.length === 0) {
                return [new DbTreeItem(
                    'empty',
                    'Column info not available for this type',
                    vscode.TreeItemCollapsibleState.None
                )];
            }
            return columns.map(col => {
                const pkIcon = col.isPrimaryKey ? '🔑 ' : '';
                const item = new DbTreeItem(
                    'column',
                    `${pkIcon}${col.name}`,
                    vscode.TreeItemCollapsibleState.None,
                    connectionId,
                    databaseName,
                    tableName,
                    col.name
                );
                item.description = `${col.type}${col.nullable ? '' : ' NOT NULL'}`;
                item.tooltip = `${col.name}: ${col.type}\nNullable: ${col.nullable}${col.defaultValue ? `\nDefault: ${col.defaultValue}` : ''}${col.isPrimaryKey ? '\nPrimary Key' : ''}`;
                item.iconPath = new vscode.ThemeIcon(col.isPrimaryKey ? 'key' : 'symbol-field');
                item.contextValue = 'db-column';
                return item;
            });
        } catch (error) {
            return [new DbTreeItem(
                'empty',
                `Error: ${(error as Error).message}`,
                vscode.TreeItemCollapsibleState.None
            )];
        }
    }

    private getStatusIcon(status: ConnectionStatus): string {
        switch (status) {
            case 'connected': return '🟢';
            case 'connecting': return '🟡';
            case 'error': return '🔴';
            case 'disconnected': return '⚪';
        }
    }

    private getDatabaseIcon(type: DatabaseType): string {
        const iconMap: Record<DatabaseType, string> = {
            mysql: 'server',
            postgresql: 'server',
            redis: 'key',
            mongodb: 'leaf',
            kafka: 'graph-line',
            cassandra: 'eye',
            clickhouse: 'zap',
            doris: 'server'
        };
        return iconMap[type] || 'database';
    }

    private getTableTypeIcon(type: string): string {
        switch (type) {
            case 'view': return '👁️';
            case 'collection': return '📄';
            case 'topic': return '📨';
            default: return '📋';
        }
    }

    private getTableIcon(type: string): string {
        switch (type) {
            case 'view': return 'eye';
            case 'collection': return 'file';
            case 'topic': return 'mail';
            default: return 'table';
        }
    }
}