/**
 * Database Manager
 * Manages database connections, persistence, and operations
 */

import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { DatabaseConnection, DatabaseType, ConnectionStatus, QueryResult, DatabaseInfo, TableInfo, ColumnInfo, CliToolInfo, DATABASE_TYPE_META } from './types';
import { DatabaseConnector, checkAllCliTools, RedisConnector, KafkaConnector } from './cliConnector';
import { ImportedConnection, ParseResult, ConfigFileFormat, parseConfig, detectFormat, exportToJson, exportToYaml, exportToCsv } from './configParser';

const CONNECTIONS_KEY = 'vibeCodeGuardian.db.connections';

export class DatabaseManager {
    private connections: Map<string, DatabaseConnection> = new Map();
    private context: vscode.ExtensionContext;
    private _onDidChangeConnections = new vscode.EventEmitter<void>();
    readonly onDidChangeConnections = this._onDidChangeConnections.event;
    private _onDidChangeTreeData = new vscode.EventEmitter<void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.loadConnections();
    }

    /** Load saved connections from persistent storage */
    private loadConnections(): void {
        try {
            const saved = this.context.globalState.get<DatabaseConnection[]>(CONNECTIONS_KEY, []);
            for (const conn of saved) {
                conn.status = 'disconnected';
                this.connections.set(conn.id, conn);
            }
        } catch (error) {
            console.error('Failed to load database connections:', error);
        }
    }

    /** Save connections to persistent storage */
    private async saveConnections(): Promise<void> {
        const saved = Array.from(this.connections.values());
        await this.context.globalState.update(CONNECTIONS_KEY, saved);
    }

    /** Generate unique ID for a connection */
    private generateId(): string {
        return crypto.randomUUID();
    }

    /** Get all connections */
    getConnections(): DatabaseConnection[] {
        return Array.from(this.connections.values());
    }

    /** Get a specific connection by ID */
    getConnection(id: string): DatabaseConnection | undefined {
        return this.connections.get(id);
    }

    /** Add a new database connection */
    async addConnection(conn: Omit<DatabaseConnection, 'id' | 'status' | 'createdAt'>): Promise<DatabaseConnection> {
        const connection: DatabaseConnection = {
            ...conn,
            id: this.generateId(),
            status: 'disconnected',
            createdAt: Date.now()
        };
        this.connections.set(connection.id, connection);
        await this.saveConnections();
        this._onDidChangeConnections.fire();
        this._onDidChangeTreeData.fire();
        return connection;
    }

    /** Update an existing connection */
    async updateConnection(id: string, updates: Partial<DatabaseConnection>): Promise<boolean> {
        const conn = this.connections.get(id);
        if (!conn) { return false; }

        Object.assign(conn, updates, { id }); // Ensure ID is not overwritten
        await this.saveConnections();
        this._onDidChangeConnections.fire();
        this._onDidChangeTreeData.fire();
        return true;
    }

    /** Duplicate an existing connection (clones all settings, appends " (Copy)" to name) */
    async duplicateConnection(id: string): Promise<DatabaseConnection | undefined> {
        const conn = this.connections.get(id);
        if (!conn) { return undefined; }

        const duplicate: DatabaseConnection = {
            ...conn,
            id: this.generateId(),
            name: `${conn.name} (Copy)`,
            status: 'disconnected',
            createdAt: Date.now(),
            lastConnected: undefined,
        };
        this.connections.set(duplicate.id, duplicate);
        await this.saveConnections();
        this._onDidChangeConnections.fire();
        this._onDidChangeTreeData.fire();
        return duplicate;
    }

    /** Remove a database connection */
    async removeConnection(id: string): Promise<boolean> {
        const removed = this.connections.delete(id);
        if (removed) {
            await this.saveConnections();
            this._onDidChangeConnections.fire();
            this._onDidChangeTreeData.fire();
        }
        return removed;
    }

    /** Test connection to a database */
    async testConnection(id: string): Promise<boolean> {
        const conn = this.connections.get(id);
        if (!conn) { return false; }

        conn.status = 'connecting';
        this._onDidChangeTreeData.fire();

        try {
            const success = await DatabaseConnector.testConnection(conn);
            conn.status = success ? 'connected' : 'error';
            if (success) {
                conn.lastConnected = Date.now();
                await this.saveConnections();
            }
            this._onDidChangeTreeData.fire();
            return success;
        } catch (error) {
            conn.status = 'error';
            this._onDidChangeTreeData.fire();
            throw error; // re-throw so callers receive the real error message
        }
    }

    /** Connect to a database (test + mark connected) */
    async connect(id: string): Promise<boolean> {
        const success = await this.testConnection(id);
        return success;
    }

    /** Disconnect from a database */
    async disconnect(id: string): Promise<void> {
        const conn = this.connections.get(id);
        if (conn) {
            conn.status = 'disconnected';
            await this.saveConnections();
            this._onDidChangeTreeData.fire();
        }
    }

    /** List databases/schemas for a connection */
    async listDatabases(id: string): Promise<DatabaseInfo[]> {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return DatabaseConnector.listDatabases(conn);
    }

    /** List tables for a connection + database */
    async listTables(id: string, database: string): Promise<TableInfo[]> {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return DatabaseConnector.listTables(conn, database);
    }

    /** Describe a table */
    async describeTable(id: string, database: string, table: string): Promise<ColumnInfo[]> {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return DatabaseConnector.describeTable(conn, database, table);
    }

    /** Execute a query */
    async executeQuery(id: string, query: string, database?: string): Promise<QueryResult> {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return DatabaseConnector.executeQuery(conn, query, database);
    }

    /** Check available CLI tools */
    async checkCliTools(): Promise<CliToolInfo[]> {
        return checkAllCliTools();
    }

    /** Get Redis info (Redis-specific) */
    async getRedisInfo(id: string): Promise<Record<string, string>> {
        const conn = this.connections.get(id);
        if (!conn || conn.type !== 'redis') {
            throw new Error('Connection not found or not Redis type');
        }
        return RedisConnector.getInfo(conn);
    }

    /** Get Kafka consumer groups (Kafka-specific) */
    async getKafkaConsumerGroups(id: string): Promise<string[]> {
        const conn = this.connections.get(id);
        if (!conn || conn.type !== 'kafka') {
            throw new Error('Connection not found or not Kafka type');
        }
        return KafkaConnector.getConsumerGroups(conn);
    }

    /** Import connections from a config file content */
    async importConnections(content: string, format: ConfigFileFormat): Promise<{ added: number; errors: string[]; warnings: string[] }> {
        const result = parseConfig(content, format);
        let added = 0;

        for (const conn of result.connections) {
            try {
                await this.addConnection({
                    name: conn.name,
                    type: conn.type,
                    host: conn.host,
                    port: conn.port,
                    username: conn.username,
                    password: conn.password,
                    database: conn.database,
                    options: conn.options
                });
                added++;
            } catch (error) {
                result.errors.push({ message: `Failed to add connection "${conn.name}": ${(error as Error).message}` });
            }
        }

        return {
            added,
            errors: result.errors.map(e => e.message),
            warnings: result.warnings
        };
    }

    /** Export all connections to a config format */
    exportConnections(format: ConfigFileFormat): string {
        const conns: ImportedConnection[] = this.getConnections().map(conn => ({
            name: conn.name,
            type: conn.type,
            host: conn.host,
            port: conn.port,
            username: conn.username,
            password: conn.password,
            database: conn.database,
            options: conn.options
        }));

        switch (format) {
            case 'json': return exportToJson(conns);
            case 'yaml': return exportToYaml(conns);
            case 'csv': return exportToCsv(conns);
            default: return exportToJson(conns);
        }
    }

    /** Import connections from a file URI */
    async importFromFile(fileUri: vscode.Uri): Promise<{ added: number; errors: string[]; warnings: string[] }> {
        const filePath = fileUri.fsPath;
        const format = detectFormat(filePath);
        if (!format) {
            return {
                added: 0,
                errors: [`Unsupported file format. Please use .json, .yaml/.yml, or .csv files.`],
                warnings: []
            };
        }

        const content = await vscode.workspace.fs.readFile(fileUri);
        const text = new TextDecoder('utf-8').decode(content);
        return this.importConnections(text, format);
    }

    dispose(): void {
        this._onDidChangeConnections.dispose();
        this._onDidChangeTreeData.dispose();
    }
}
