"use strict";
/**
 * Database Explorer Tree View Provider
 * Shows database connections, databases, and tables in the sidebar
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseTreeProvider = exports.DbTreeItem = void 0;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
class DbTreeItem extends vscode.TreeItem {
    item_type;
    label;
    collapsibleState;
    connectionId;
    databaseName;
    tableName;
    columnName;
    constructor(item_type, label, collapsibleState, connectionId, databaseName, tableName, columnName) {
        super(label, collapsibleState);
        this.item_type = item_type;
        this.label = label;
        this.collapsibleState = collapsibleState;
        this.connectionId = connectionId;
        this.databaseName = databaseName;
        this.tableName = tableName;
        this.columnName = columnName;
    }
}
exports.DbTreeItem = DbTreeItem;
class DatabaseTreeProvider {
    dbManager;
    _onDidChangeTreeData = new vscode.EventEmitter();
    onDidChangeTreeData = this._onDidChangeTreeData.event;
    constructor(dbManager) {
        this.dbManager = dbManager;
        this.dbManager.onDidChangeTreeData(() => this.refresh());
    }
    refresh() {
        this._onDidChangeTreeData.fire(undefined);
    }
    getTreeItem(element) {
        return element;
    }
    async getChildren(element) {
        if (!element) {
            // Root level: show all connections
            return this.getConnectionItems();
        }
        switch (element.item_type) {
            case 'connection':
                return this.getDatabaseItems(element.connectionId);
            case 'database':
                return this.getTableItems(element.connectionId, element.databaseName);
            case 'table':
                return this.getColumnItems(element.connectionId, element.databaseName, element.tableName);
            default:
                return [];
        }
    }
    getConnectionItems() {
        const connections = this.dbManager.getConnections();
        if (connections.length === 0) {
            return [new DbTreeItem('empty', 'No database connections', vscode.TreeItemCollapsibleState.None)];
        }
        return connections.map(conn => {
            const meta = types_1.DATABASE_TYPE_META[conn.type];
            const statusIcon = this.getStatusIcon(conn.status);
            const item = new DbTreeItem('connection', `${statusIcon} ${conn.name}`, conn.status === 'connected'
                ? vscode.TreeItemCollapsibleState.Collapsed
                : vscode.TreeItemCollapsibleState.None, conn.id);
            item.description = `${meta.label} · ${conn.host}:${conn.port}`;
            item.tooltip = `${meta.label} - ${conn.host}:${conn.port}${conn.database ? ` · ${conn.database}` : ''}\nStatus: ${conn.status}${conn.lastConnected ? `\nLast connected: ${new Date(conn.lastConnected).toLocaleString()}` : ''}`;
            item.iconPath = new vscode.ThemeIcon(this.getDatabaseIcon(conn.type));
            item.contextValue = conn.status === 'connected' ? 'db-connected' : 'db-disconnected';
            return item;
        });
    }
    async getDatabaseItems(connectionId) {
        const conn = this.dbManager.getConnection(connectionId);
        if (!conn || conn.status !== 'connected') {
            return [];
        }
        try {
            const databases = await this.dbManager.listDatabases(connectionId);
            return databases.map(db => {
                const item = new DbTreeItem('database', `📦 ${db.name}`, vscode.TreeItemCollapsibleState.Collapsed, connectionId, db.name);
                item.description = db.type;
                item.tooltip = `${db.name} (${db.type})`;
                item.iconPath = new vscode.ThemeIcon('database');
                item.contextValue = 'db-database';
                return item;
            });
        }
        catch (error) {
            return [new DbTreeItem('empty', `Error: ${error.message}`, vscode.TreeItemCollapsibleState.None)];
        }
    }
    async getTableItems(connectionId, databaseName) {
        try {
            const tables = await this.dbManager.listTables(connectionId, databaseName);
            return tables.map(table => {
                const typeIcon = this.getTableTypeIcon(table.type);
                const item = new DbTreeItem('table', `${typeIcon} ${table.name}`, vscode.TreeItemCollapsibleState.Collapsed, connectionId, databaseName, table.name);
                item.description = table.rowCount !== undefined ? `${table.rowCount} rows` : table.type;
                item.tooltip = `${table.name} (${table.type})${table.schema ? ` · Schema: ${table.schema}` : ''}`;
                item.iconPath = new vscode.ThemeIcon(this.getTableIcon(table.type));
                item.contextValue = 'db-table';
                return item;
            });
        }
        catch (error) {
            return [new DbTreeItem('empty', `Error: ${error.message}`, vscode.TreeItemCollapsibleState.None)];
        }
    }
    async getColumnItems(connectionId, databaseName, tableName) {
        try {
            const columns = await this.dbManager.describeTable(connectionId, databaseName, tableName);
            if (columns.length === 0) {
                return [new DbTreeItem('empty', 'Column info not available for this type', vscode.TreeItemCollapsibleState.None)];
            }
            return columns.map(col => {
                const pkIcon = col.isPrimaryKey ? '🔑 ' : '';
                const item = new DbTreeItem('column', `${pkIcon}${col.name}`, vscode.TreeItemCollapsibleState.None, connectionId, databaseName, tableName, col.name);
                item.description = `${col.type}${col.nullable ? '' : ' NOT NULL'}`;
                item.tooltip = `${col.name}: ${col.type}\nNullable: ${col.nullable}${col.defaultValue ? `\nDefault: ${col.defaultValue}` : ''}${col.isPrimaryKey ? '\nPrimary Key' : ''}`;
                item.iconPath = new vscode.ThemeIcon(col.isPrimaryKey ? 'key' : 'symbol-field');
                item.contextValue = 'db-column';
                return item;
            });
        }
        catch (error) {
            return [new DbTreeItem('empty', `Error: ${error.message}`, vscode.TreeItemCollapsibleState.None)];
        }
    }
    getStatusIcon(status) {
        switch (status) {
            case 'connected': return '🟢';
            case 'connecting': return '🟡';
            case 'error': return '🔴';
            case 'disconnected': return '⚪';
        }
    }
    getDatabaseIcon(type) {
        const iconMap = {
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
    getTableTypeIcon(type) {
        switch (type) {
            case 'view': return '👁️';
            case 'collection': return '📄';
            case 'topic': return '📨';
            default: return '📋';
        }
    }
    getTableIcon(type) {
        switch (type) {
            case 'view': return 'eye';
            case 'collection': return 'file';
            case 'topic': return 'mail';
            default: return 'table';
        }
    }
}
exports.DatabaseTreeProvider = DatabaseTreeProvider;
//# sourceMappingURL=dbTreeProvider.js.map