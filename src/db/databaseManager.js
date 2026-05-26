"use strict";
/**
 * Database Manager
 * Manages database connections, persistence, and operations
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
exports.DatabaseManager = void 0;
const vscode = __importStar(require("vscode"));
const crypto = __importStar(require("crypto"));
const cliConnector_1 = require("./cliConnector");
const configParser_1 = require("./configParser");
const CONNECTIONS_KEY = 'vibeCodeGuardian.db.connections';
class DatabaseManager {
    connections = new Map();
    context;
    _onDidChangeConnections = new vscode.EventEmitter();
    onDidChangeConnections = this._onDidChangeConnections.event;
    _onDidChangeTreeData = new vscode.EventEmitter();
    onDidChangeTreeData = this._onDidChangeTreeData.event;
    constructor(context) {
        this.context = context;
        this.loadConnections();
    }
    /** Load saved connections from persistent storage */
    loadConnections() {
        try {
            const saved = this.context.globalState.get(CONNECTIONS_KEY, []);
            for (const conn of saved) {
                conn.status = 'disconnected';
                this.connections.set(conn.id, conn);
            }
        }
        catch (error) {
            console.error('Failed to load database connections:', error);
        }
    }
    /** Save connections to persistent storage */
    async saveConnections() {
        const saved = Array.from(this.connections.values());
        await this.context.globalState.update(CONNECTIONS_KEY, saved);
    }
    /** Generate unique ID for a connection */
    generateId() {
        return crypto.randomUUID();
    }
    /** Get all connections */
    getConnections() {
        return Array.from(this.connections.values());
    }
    /** Get a specific connection by ID */
    getConnection(id) {
        return this.connections.get(id);
    }
    /** Add a new database connection */
    async addConnection(conn) {
        const connection = {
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
    async updateConnection(id, updates) {
        const conn = this.connections.get(id);
        if (!conn) {
            return false;
        }
        Object.assign(conn, updates, { id }); // Ensure ID is not overwritten
        await this.saveConnections();
        this._onDidChangeConnections.fire();
        this._onDidChangeTreeData.fire();
        return true;
    }
    /** Remove a database connection */
    async removeConnection(id) {
        const removed = this.connections.delete(id);
        if (removed) {
            await this.saveConnections();
            this._onDidChangeConnections.fire();
            this._onDidChangeTreeData.fire();
        }
        return removed;
    }
    /** Test connection to a database */
    async testConnection(id) {
        const conn = this.connections.get(id);
        if (!conn) {
            return false;
        }
        conn.status = 'connecting';
        this._onDidChangeTreeData.fire();
        try {
            const success = await cliConnector_1.DatabaseConnector.testConnection(conn);
            conn.status = success ? 'connected' : 'error';
            if (success) {
                conn.lastConnected = Date.now();
                await this.saveConnections();
            }
            this._onDidChangeTreeData.fire();
            return success;
        }
        catch (error) {
            conn.status = 'error';
            this._onDidChangeTreeData.fire();
            throw error; // re-throw so callers receive the real error message
        }
    }
    /** Connect to a database (test + mark connected) */
    async connect(id) {
        const success = await this.testConnection(id);
        return success;
    }
    /** Disconnect from a database */
    async disconnect(id) {
        const conn = this.connections.get(id);
        if (conn) {
            conn.status = 'disconnected';
            await this.saveConnections();
            this._onDidChangeTreeData.fire();
        }
    }
    /** List databases/schemas for a connection */
    async listDatabases(id) {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return cliConnector_1.DatabaseConnector.listDatabases(conn);
    }
    /** List tables for a connection + database */
    async listTables(id, database) {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return cliConnector_1.DatabaseConnector.listTables(conn, database);
    }
    /** Describe a table */
    async describeTable(id, database, table) {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return cliConnector_1.DatabaseConnector.describeTable(conn, database, table);
    }
    /** Execute a query */
    async executeQuery(id, query, database) {
        const conn = this.connections.get(id);
        if (!conn || conn.status !== 'connected') {
            throw new Error('Connection not found or not connected');
        }
        return cliConnector_1.DatabaseConnector.executeQuery(conn, query, database);
    }
    /** Check available CLI tools */
    async checkCliTools() {
        return (0, cliConnector_1.checkAllCliTools)();
    }
    /** Get Redis info (Redis-specific) */
    async getRedisInfo(id) {
        const conn = this.connections.get(id);
        if (!conn || conn.type !== 'redis') {
            throw new Error('Connection not found or not Redis type');
        }
        return cliConnector_1.RedisConnector.getInfo(conn);
    }
    /** Get Kafka consumer groups (Kafka-specific) */
    async getKafkaConsumerGroups(id) {
        const conn = this.connections.get(id);
        if (!conn || conn.type !== 'kafka') {
            throw new Error('Connection not found or not Kafka type');
        }
        return cliConnector_1.KafkaConnector.getConsumerGroups(conn);
    }
    /** Import connections from a config file content */
    async importConnections(content, format) {
        const result = (0, configParser_1.parseConfig)(content, format);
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
            }
            catch (error) {
                result.errors.push({ message: `Failed to add connection "${conn.name}": ${error.message}` });
            }
        }
        return {
            added,
            errors: result.errors.map(e => e.message),
            warnings: result.warnings
        };
    }
    /** Export all connections to a config format */
    exportConnections(format) {
        const conns = this.getConnections().map(conn => ({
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
            case 'json': return (0, configParser_1.exportToJson)(conns);
            case 'yaml': return (0, configParser_1.exportToYaml)(conns);
            case 'csv': return (0, configParser_1.exportToCsv)(conns);
            default: return (0, configParser_1.exportToJson)(conns);
        }
    }
    /** Import connections from a file URI */
    async importFromFile(fileUri) {
        const filePath = fileUri.fsPath;
        const format = (0, configParser_1.detectFormat)(filePath);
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
    dispose() {
        this._onDidChangeConnections.dispose();
        this._onDidChangeTreeData.dispose();
    }
}
exports.DatabaseManager = DatabaseManager;
//# sourceMappingURL=databaseManager.js.map