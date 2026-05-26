"use strict";
/**
 * Database CLI Connector
 * Executes database commands via CLI tools available on the system
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseConnector = exports.ClickHouseConnector = exports.CassandraConnector = exports.KafkaConnector = exports.MongoConnector = exports.RedisConnector = exports.PostgresConnector = exports.MySqlConnector = void 0;
exports.checkCliTool = checkCliTool;
exports.checkAllCliTools = checkAllCliTools;
const child_process_1 = require("child_process");
const promise_1 = require("mysql2/promise");
const types_1 = require("./types");
/**
 * Execute a command and return stdout/stderr
 */
function execCommand(command, args, options) {
    return new Promise((resolve, reject) => {
        const timeout = options?.timeout ?? 30000;
        const env = { ...process.env, ...options?.env };
        (0, child_process_1.execFile)(command, args, { timeout, env, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error && !stdout) {
                reject(new Error(stderr || error.message));
                return;
            }
            resolve({ stdout: stdout || '', stderr: stderr || '' });
        });
    });
}
/**
 * Check if a CLI tool is available on the system
 */
async function checkCliTool(toolName) {
    try {
        const command = process.platform === 'win32' ? 'where' : 'which';
        const { stdout: toolPath } = await execCommand(command, [toolName]);
        const path = toolPath.trim().split('\n')[0].trim();
        // Try to get version
        let version;
        try {
            const versionArgs = toolName === 'kafka-topics.sh' ? ['--version'] : ['--version'];
            const { stdout } = await execCommand(toolName, versionArgs, { timeout: 5000 });
            version = stdout.trim().split('\n')[0];
        }
        catch {
            // Version check is optional
        }
        return { name: toolName, path, version, available: true };
    }
    catch {
        return { name: toolName, available: false };
    }
}
/**
 * Check all database CLI tools
 */
async function checkAllCliTools() {
    const tools = Object.values(types_1.DATABASE_TYPE_META).map(meta => meta.cliTool);
    const uniqueTools = [...new Set(tools)];
    const results = await Promise.all(uniqueTools.map(tool => checkCliTool(tool)));
    return results;
}
/**
 * MySQL / Doris connector — uses mysql2 Node.js driver (avoids CLI mysql_native_password issues)
 */
class MySqlConnector {
    static _makeConfig(conn, database) {
        return {
            host: conn.host,
            port: conn.port,
            user: conn.username || 'root',
            password: conn.password || '',
            database: database || conn.database || undefined,
            connectTimeout: 10000,
        };
    }
    static async testConnection(conn) {
        const connection = await (0, promise_1.createConnection)(MySqlConnector._makeConfig(conn));
        try {
            await connection.query('SELECT 1');
            return true;
        }
        finally {
            await connection.end().catch(() => { });
        }
    }
    static async listDatabases(conn) {
        const connection = await (0, promise_1.createConnection)(MySqlConnector._makeConfig(conn));
        try {
            const [rows] = await connection.query('SHOW DATABASES');
            return rows
                .map(r => ({ name: String(Object.values(r)[0] ?? ''), type: 'database' }))
                .filter(db => !['information_schema', 'mysql', 'performance_schema', 'sys'].includes(db.name));
        }
        finally {
            await connection.end().catch(() => { });
        }
    }
    static async listTables(conn, database) {
        const connection = await (0, promise_1.createConnection)(MySqlConnector._makeConfig(conn, database));
        try {
            const [rows] = await connection.query('SHOW TABLE STATUS');
            return rows.map(r => ({
                name: r['Name'] || '',
                type: (r['Engine'] === null ? 'view' : 'table'),
                rowCount: r['Rows'] !== undefined ? Number(r['Rows']) : undefined
            })).filter(t => t.name);
        }
        finally {
            await connection.end().catch(() => { });
        }
    }
    static async describeTable(conn, database, table) {
        const connection = await (0, promise_1.createConnection)(MySqlConnector._makeConfig(conn, database));
        try {
            const [rows] = await connection.query('DESCRIBE ??', [table]);
            return rows.map(r => ({
                name: r['Field'] || '',
                type: r['Type'] || '',
                nullable: r['Null'] === 'YES',
                defaultValue: r['Default'] != null ? String(r['Default']) : undefined,
                isPrimaryKey: r['Key'] === 'PRI'
            }));
        }
        finally {
            await connection.end().catch(() => { });
        }
    }
    static async executeQuery(conn, query, database) {
        const start = Date.now();
        const connection = await (0, promise_1.createConnection)(MySqlConnector._makeConfig(conn, database));
        try {
            const queryResult = await connection.query(query);
            const executionTime = Date.now() - start;
            const rawRows = queryResult[0];
            const fields = queryResult[1];
            if (!Array.isArray(rawRows)) {
                const header = rawRows;
                return { columns: [], rows: [], affectedRows: header.affectedRows, executionTime };
            }
            const typedRows = rawRows;
            const columns = fields ? fields.map(f => f.name) : (typedRows.length > 0 ? Object.keys(typedRows[0]) : []);
            return {
                columns,
                rows: typedRows.map(r => {
                    const out = {};
                    columns.forEach(c => { out[c] = r[c] ?? null; });
                    return out;
                }),
                rowCount: typedRows.length,
                executionTime
            };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
        finally {
            await connection.end().catch(() => { });
        }
    }
}
exports.MySqlConnector = MySqlConnector;
/**
 * PostgreSQL connector
 */
class PostgresConnector {
    static async testConnection(conn) {
        try {
            const env = {
                PGHOST: conn.host,
                PGPORT: String(conn.port),
                PGUSER: conn.username || 'postgres',
                ...(conn.password ? { PGPASSWORD: conn.password } : {}),
                ...(conn.database ? { PGDATABASE: conn.database } : {})
            };
            await execCommand('psql', ['-c', 'SELECT 1'], { env, timeout: 10000 });
            return true;
        }
        catch {
            return false;
        }
    }
    static async listDatabases(conn) {
        const env = {
            PGHOST: conn.host,
            PGPORT: String(conn.port),
            PGUSER: conn.username || 'postgres',
            ...(conn.password ? { PGPASSWORD: conn.password } : {})
        };
        const { stdout } = await execCommand('psql', ['-l', '-t', '-A', '-F', '\t'], { env });
        return stdout.trim().split('\n')
            .filter(line => line.trim())
            .map(line => {
            const name = line.split('|')[0]?.trim() || line.split('\t')[0]?.trim() || '';
            return { name, type: 'database' };
        })
            .filter(db => !['template0', 'template1'].includes(db.name));
    }
    static async listTables(conn, database) {
        const env = {
            PGHOST: conn.host,
            PGPORT: String(conn.port),
            PGUSER: conn.username || 'postgres',
            ...(conn.password ? { PGPASSWORD: conn.password } : {}),
            PGDATABASE: database
        };
        const { stdout } = await execCommand('psql', [
            '-c', "SELECT tablename, schemaname FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY tablename",
            '-t', '-A', '-F', '\t'
        ], { env });
        return stdout.trim().split('\n').filter(l => l.trim()).map(line => {
            const parts = line.split('|');
            return {
                name: parts[0]?.trim() || '',
                schema: parts[1]?.trim(),
                type: 'table'
            };
        });
    }
    static async describeTable(conn, database, table) {
        const env = {
            PGHOST: conn.host,
            PGPORT: String(conn.port),
            PGUSER: conn.username || 'postgres',
            ...(conn.password ? { PGPASSWORD: conn.password } : {}),
            PGDATABASE: database
        };
        const { stdout } = await execCommand('psql', [
            '-c', `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = '${table}' ORDER BY ordinal_position`,
            '-t', '-A', '-F', '|'
        ], { env });
        return stdout.trim().split('\n').filter(l => l.trim()).map(line => {
            const parts = line.split('|');
            return {
                name: parts[0]?.trim() || '',
                type: parts[1]?.trim() || '',
                nullable: parts[2]?.trim() === 'YES',
                defaultValue: parts[3]?.trim() || undefined
            };
        });
    }
    static async executeQuery(conn, query, database) {
        const start = Date.now();
        const env = {
            PGHOST: conn.host,
            PGPORT: String(conn.port),
            PGUSER: conn.username || 'postgres',
            ...(conn.password ? { PGPASSWORD: conn.password } : {}),
            ...(database ? { PGDATABASE: database } : (conn.database ? { PGDATABASE: conn.database } : {}))
        };
        try {
            const { stdout } = await execCommand('psql', ['-c', query, '-A', '-F', '\t'], { env, timeout: 60000 });
            const executionTime = Date.now() - start;
            if (!stdout.trim()) {
                return { columns: [], rows: [], executionTime };
            }
            const lines = stdout.trim().split('\n');
            // psql -A output: header, separator line (dashes), data rows
            const dataLines = lines.filter(l => !l.match(/^-+$/) && l.trim());
            if (dataLines.length === 0) {
                return { columns: [], rows: [], executionTime };
            }
            const columns = dataLines[0].split('\t');
            const rows = dataLines.slice(1).map(line => {
                const values = line.split('\t');
                const row = {};
                columns.forEach((col, i) => {
                    row[col] = values[i]?.trim() ?? null;
                });
                return row;
            });
            return { columns, rows, rowCount: rows.length, executionTime };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
    }
}
exports.PostgresConnector = PostgresConnector;
/**
 * Redis connector
 */
class RedisConnector {
    static async testConnection(conn) {
        try {
            const args = [
                '-h', conn.host,
                '-p', String(conn.port),
                ...(conn.password ? ['-a', conn.password] : []),
                'PING'
            ];
            await execCommand('redis-cli', args, { timeout: 10000 });
            return true;
        }
        catch {
            return false;
        }
    }
    static async getInfo(conn) {
        const args = [
            '-h', conn.host,
            '-p', String(conn.port),
            ...(conn.password ? ['-a', conn.password] : []),
            'INFO', 'server'
        ];
        const { stdout } = await execCommand('redis-cli', args);
        const info = {};
        stdout.trim().split('\n').forEach(line => {
            const match = line.match(/^([^:]+):(.+)$/);
            if (match) {
                info[match[1].trim()] = match[2].trim();
            }
        });
        return info;
    }
    static async getDatabases(conn) {
        // Redis has 16 databases by default (0-15)
        const databases = [];
        for (let i = 0; i < 16; i++) {
            const args = [
                '-h', conn.host,
                '-p', String(conn.port),
                ...(conn.password ? ['-a', conn.password] : []),
                '-n', String(i),
                'DBSIZE'
            ];
            try {
                const { stdout } = await execCommand('redis-cli', args, { timeout: 5000 });
                const size = parseInt(stdout.trim(), 10);
                if (size > 0 || i === 0) {
                    databases.push({
                        name: `db${i}`,
                        type: 'database',
                        tables: [{ name: `db${i} (${size} keys)`, type: 'collection', rowCount: size }]
                    });
                }
            }
            catch {
                // Skip unreachable databases
            }
        }
        return databases;
    }
    static async executeCommand(conn, command, dbIndex) {
        const start = Date.now();
        const args = [
            '-h', conn.host,
            '-p', String(conn.port),
            ...(conn.password ? ['-a', conn.password] : []),
            ...(dbIndex !== undefined ? ['-n', String(dbIndex)] : []),
            ...command.split(' ')
        ];
        try {
            const { stdout } = await execCommand('redis-cli', args, { timeout: 30000 });
            const executionTime = Date.now() - start;
            return {
                columns: ['result'],
                rows: [{ result: stdout.trim() }],
                rowCount: 1,
                executionTime
            };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
    }
    static async getKeys(conn, pattern = '*', dbIndex = 0) {
        const args = [
            '-h', conn.host,
            '-p', String(conn.port),
            ...(conn.password ? ['-a', conn.password] : []),
            '-n', String(dbIndex),
            'KEYS', pattern
        ];
        try {
            const { stdout } = await execCommand('redis-cli', args, { timeout: 10000 });
            return stdout.trim().split('\n').filter(k => k.trim());
        }
        catch {
            return [];
        }
    }
}
exports.RedisConnector = RedisConnector;
/**
 * MongoDB connector
 */
class MongoConnector {
    static async testConnection(conn) {
        try {
            const uri = MongoConnector.buildUri(conn);
            await execCommand('mongosh', [uri, '--eval', 'db.runCommand({ping:1})', '--quiet'], { timeout: 10000 });
            return true;
        }
        catch {
            return false;
        }
    }
    static buildUri(conn) {
        const auth = conn.username ? `${conn.username}${conn.password ? `:${conn.password}` : ''}@` : '';
        const db = conn.database || 'admin';
        return `mongodb://${auth}${conn.host}:${conn.port}/${db}`;
    }
    static async listDatabases(conn) {
        const uri = MongoConnector.buildUri(conn);
        const { stdout } = await execCommand('mongosh', [uri, '--eval', 'db.adminCommand({listDatabases:1})', '--quiet'], { timeout: 15000 });
        try {
            // Parse JSON from mongosh output
            const jsonMatch = stdout.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const result = JSON.parse(jsonMatch[0]);
                return (result.databases || []).map((db) => ({
                    name: db.name,
                    type: 'database'
                }));
            }
        }
        catch {
            // Fallback: parse text output
        }
        return [];
    }
    static async listCollections(conn, database) {
        const uri = `mongodb://${conn.username ? `${conn.username}${conn.password ? `:${conn.password}` : ''}@` : ''}${conn.host}:${conn.port}/${database}`;
        const { stdout } = await execCommand('mongosh', [uri, '--eval', 'db.getCollectionNames()', '--quiet'], { timeout: 15000 });
        try {
            const jsonMatch = stdout.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                const names = JSON.parse(jsonMatch[0]);
                return names.map((name) => ({
                    name,
                    type: 'collection'
                }));
            }
        }
        catch {
            // Fallback
        }
        return stdout.trim().split('\n').filter(l => l.trim() && !l.startsWith('{')).map(name => ({
            name: name.trim().replace(/['",]/g, ''),
            type: 'collection'
        }));
    }
    static async executeQuery(conn, query, database) {
        const start = Date.now();
        const db = database || conn.database || 'test';
        const uri = `mongodb://${conn.username ? `${conn.username}${conn.password ? `:${conn.password}` : ''}@` : ''}${conn.host}:${conn.port}/${db}`;
        try {
            const { stdout } = await execCommand('mongosh', [uri, '--eval', query, '--quiet'], { timeout: 60000 });
            const executionTime = Date.now() - start;
            return {
                columns: ['result'],
                rows: [{ result: stdout.trim() }],
                rowCount: 1,
                executionTime
            };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
    }
}
exports.MongoConnector = MongoConnector;
/**
 * Kafka connector
 */
class KafkaConnector {
    static async testConnection(conn) {
        try {
            const bootstrapServer = `${conn.host}:${conn.port}`;
            // Try listing topics as a connection test
            await KafkaConnector.listTopics(conn, bootstrapServer);
            return true;
        }
        catch {
            return false;
        }
    }
    static getKafkaBinPath() {
        // Common Kafka installation paths
        const commonPaths = [
            process.env.KAFKA_HOME ? `${process.env.KAFKA_HOME}/bin` : undefined,
            '/usr/local/kafka/bin',
            '/opt/kafka/bin',
            '/opt/homebrew/opt/kafka/bin',
            process.env.KAFKA_PATH ? `${process.env.KAFKA_PATH}/bin` : undefined
        ].filter(Boolean);
        return commonPaths[0];
    }
    static async listTopics(conn, bootstrapServer) {
        const server = bootstrapServer || `${conn.host}:${conn.port}`;
        const binPath = KafkaConnector.getKafkaBinPath();
        // Try kafka-topics.sh first, then kafka-topics
        let command = 'kafka-topics.sh';
        if (binPath) {
            command = `${binPath}/kafka-topics.sh`;
        }
        const args = [
            '--bootstrap-server', server,
            '--list'
        ];
        // Add auth if provided
        if (conn.options?.['command-config']) {
            args.push('--command-config', conn.options['command-config']);
        }
        try {
            const { stdout } = await execCommand(command, args, { timeout: 15000 });
            return stdout.trim().split('\n').filter(t => t.trim()).map(topic => ({
                name: topic.trim(),
                type: 'topic'
            }));
        }
        catch {
            // Try alternative command name
            try {
                const { stdout } = await execCommand('kafka-topics', args, { timeout: 15000 });
                return stdout.trim().split('\n').filter(t => t.trim()).map(topic => ({
                    name: topic.trim(),
                    type: 'topic'
                }));
            }
            catch {
                return [];
            }
        }
    }
    static async describeTopic(conn, topic) {
        const server = `${conn.host}:${conn.port}`;
        const binPath = KafkaConnector.getKafkaBinPath();
        const command = binPath ? `${binPath}/kafka-topics.sh` : 'kafka-topics.sh';
        const args = [
            '--bootstrap-server', server,
            '--describe',
            '--topic', topic
        ];
        if (conn.options?.['command-config']) {
            args.push('--command-config', conn.options['command-config']);
        }
        const { stdout } = await execCommand(command, args, { timeout: 15000 });
        const result = { raw: stdout.trim() };
        // Parse partition info
        const lines = stdout.trim().split('\n');
        if (lines.length > 0) {
            const firstLine = lines[0];
            const parts = firstLine.split(/\s+/);
            if (parts.length >= 6) {
                result.topic = parts[0];
                result.partitionCount = parts[1];
                result.replicationFactor = parts[2];
            }
        }
        return result;
    }
    static async getConsumerGroups(conn) {
        const server = `${conn.host}:${conn.port}`;
        const binPath = KafkaConnector.getKafkaBinPath();
        const command = binPath ? `${binPath}/kafka-consumer-groups.sh` : 'kafka-consumer-groups.sh';
        const args = ['--bootstrap-server', server, '--list'];
        if (conn.options?.['command-config']) {
            args.push('--command-config', conn.options['command-config']);
        }
        try {
            const { stdout } = await execCommand(command, args, { timeout: 15000 });
            return stdout.trim().split('\n').filter(g => g.trim());
        }
        catch {
            return [];
        }
    }
}
exports.KafkaConnector = KafkaConnector;
/**
 * Cassandra connector
 */
class CassandraConnector {
    static async testConnection(conn) {
        try {
            const args = CassandraConnector.buildArgs(conn, 'DESCRIBE KEYSPACES');
            await execCommand('cqlsh', args, { timeout: 15000 });
            return true;
        }
        catch {
            return false;
        }
    }
    static buildArgs(conn, query) {
        const args = [
            conn.host,
            ...(conn.port !== 9042 ? [String(conn.port)] : []),
            '-u', conn.username || 'cassandra',
            '-p', conn.password || 'cassandra'
        ];
        if (query) {
            args.push('-e', query);
        }
        return args;
    }
    static async listKeyspaces(conn) {
        const args = CassandraConnector.buildArgs(conn, 'DESCRIBE KEYSPACES');
        const { stdout } = await execCommand('cqlsh', args, { timeout: 15000 });
        return stdout.trim().split('\n')
            .filter(l => l.trim() && !l.startsWith(' ') && !l.startsWith('Keyspace'))
            .map(ks => ({ name: ks.trim(), type: 'keyspace' }));
    }
    static async listTables(conn, keyspace) {
        const args = [
            conn.host,
            ...(conn.port !== 9042 ? [String(conn.port)] : []),
            '-u', conn.username || 'cassandra',
            '-p', conn.password || 'cassandra',
            '-k', keyspace,
            '-e', 'DESCRIBE TABLES'
        ];
        const { stdout } = await execCommand('cqlsh', args, { timeout: 15000 });
        return stdout.trim().split('\n')
            .filter(l => l.trim() && !l.startsWith(' ') && !l.startsWith('Table'))
            .map(t => ({ name: t.trim(), type: 'table' }));
    }
    static async executeQuery(conn, query, keyspace) {
        const start = Date.now();
        const baseArgs = [
            conn.host,
            ...(conn.port !== 9042 ? [String(conn.port)] : []),
            '-u', conn.username || 'cassandra',
            '-p', conn.password || 'cassandra',
            ...(keyspace ? ['-k', keyspace] : []),
            '-e', query
        ];
        try {
            const { stdout } = await execCommand('cqlsh', baseArgs, { timeout: 60000 });
            const executionTime = Date.now() - start;
            const lines = stdout.trim().split('\n');
            // Parse cqlsh output (tab-separated with header)
            const dataLines = lines.filter(l => l.trim() && !l.startsWith('---') && !l.match(/^\(\d+ rows\)$/));
            if (dataLines.length === 0) {
                return { columns: [], rows: [], executionTime };
            }
            const columns = dataLines[0].split(/\s{2,}/).map(c => c.trim());
            const rows = dataLines.slice(1).map(line => {
                const values = line.split(/\s{2,}/);
                const row = {};
                columns.forEach((col, i) => {
                    row[col] = values[i]?.trim() ?? null;
                });
                return row;
            });
            return { columns, rows, rowCount: rows.length, executionTime };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
    }
}
exports.CassandraConnector = CassandraConnector;
/**
 * ClickHouse connector
 */
class ClickHouseConnector {
    static async testConnection(conn) {
        try {
            const args = ClickHouseConnector.buildArgs(conn, 'SELECT 1');
            await execCommand('clickhouse-client', args, { timeout: 10000 });
            return true;
        }
        catch {
            return false;
        }
    }
    static buildArgs(conn, query) {
        const args = [
            '--host', conn.host,
            '--port', String(conn.port),
            '--user', conn.username || 'default',
            ...(conn.password ? ['--password', conn.password] : []),
            ...(conn.database ? ['--database', conn.database] : []),
            '--format', 'TabSeparatedWithNames'
        ];
        if (query) {
            args.push('--query', query);
        }
        return args;
    }
    static async listDatabases(conn) {
        const args = ClickHouseConnector.buildArgs(conn, 'SHOW DATABASES');
        const { stdout } = await execCommand('clickhouse-client', args, { timeout: 15000 });
        return stdout.trim().split('\n').slice(1)
            .filter(db => db.trim())
            .map(db => ({ name: db.trim(), type: 'database' }));
    }
    static async listTables(conn, database) {
        const args = [
            '--host', conn.host,
            '--port', String(conn.port),
            '--user', conn.username || 'default',
            ...(conn.password ? ['--password', conn.password] : []),
            '--database', database,
            '--format', 'TabSeparatedWithNames',
            '--query', 'SHOW TABLES'
        ];
        const { stdout } = await execCommand('clickhouse-client', args, { timeout: 15000 });
        return stdout.trim().split('\n').slice(1)
            .filter(t => t.trim())
            .map(t => ({ name: t.trim(), type: 'table' }));
    }
    static async describeTable(conn, database, table) {
        const args = [
            '--host', conn.host,
            '--port', String(conn.port),
            '--user', conn.username || 'default',
            ...(conn.password ? ['--password', conn.password] : []),
            '--database', database,
            '--format', 'TabSeparatedWithNames',
            '--query', `DESCRIBE TABLE ${table}`
        ];
        const { stdout } = await execCommand('clickhouse-client', args, { timeout: 15000 });
        return stdout.trim().split('\n').slice(1).map(line => {
            const parts = line.split('\t');
            return {
                name: parts[0]?.trim() || '',
                type: parts[1]?.trim() || '',
                nullable: parts[2]?.trim() === '1',
                defaultValue: parts[3]?.trim() || undefined
            };
        });
    }
    static async executeQuery(conn, query, database) {
        const start = Date.now();
        const args = [
            '--host', conn.host,
            '--port', String(conn.port),
            '--user', conn.username || 'default',
            ...(conn.password ? ['--password', conn.password] : []),
            ...(database ? ['--database', database] : (conn.database ? ['--database', conn.database] : [])),
            '--format', 'TabSeparatedWithNames',
            '--query', query
        ];
        try {
            const { stdout } = await execCommand('clickhouse-client', args, { timeout: 60000 });
            const executionTime = Date.now() - start;
            const lines = stdout.trim().split('\n');
            if (lines.length === 0) {
                return { columns: [], rows: [], executionTime };
            }
            const columns = lines[0].split('\t').map(c => c.trim());
            const rows = lines.slice(1).map(line => {
                const values = line.split('\t');
                const row = {};
                columns.forEach((col, i) => {
                    row[col] = values[i]?.trim() ?? null;
                });
                return row;
            });
            return { columns, rows, rowCount: rows.length, executionTime };
        }
        catch (error) {
            return { columns: [], rows: [], executionTime: Date.now() - start, error: String(error) };
        }
    }
}
exports.ClickHouseConnector = ClickHouseConnector;
/**
 * Unified connector that dispatches to the correct implementation based on database type
 */
class DatabaseConnector {
    static async testConnection(conn) {
        switch (conn.type) {
            case 'mysql':
            case 'doris':
                return MySqlConnector.testConnection(conn);
            case 'postgresql':
                return PostgresConnector.testConnection(conn);
            case 'redis':
                return RedisConnector.testConnection(conn);
            case 'mongodb':
                return MongoConnector.testConnection(conn);
            case 'kafka':
                return KafkaConnector.testConnection(conn);
            case 'cassandra':
                return CassandraConnector.testConnection(conn);
            case 'clickhouse':
                return ClickHouseConnector.testConnection(conn);
            default:
                throw new Error(`Unsupported database type: ${conn.type}`);
        }
    }
    static async listDatabases(conn) {
        switch (conn.type) {
            case 'mysql':
            case 'doris':
                return MySqlConnector.listDatabases(conn);
            case 'postgresql':
                return PostgresConnector.listDatabases(conn);
            case 'redis':
                return RedisConnector.getDatabases(conn);
            case 'mongodb':
                return MongoConnector.listDatabases(conn);
            case 'kafka':
                // Kafka doesn't have databases, return topic list as "database"
                const topics = await KafkaConnector.listTopics(conn);
                return [{ name: 'default', type: 'database', tables: topics }];
            case 'cassandra':
                return CassandraConnector.listKeyspaces(conn);
            case 'clickhouse':
                return ClickHouseConnector.listDatabases(conn);
            default:
                throw new Error(`Unsupported database type: ${conn.type}`);
        }
    }
    static async listTables(conn, database) {
        switch (conn.type) {
            case 'mysql':
            case 'doris':
                return MySqlConnector.listTables(conn, database);
            case 'postgresql':
                return PostgresConnector.listTables(conn, database);
            case 'mongodb':
                return MongoConnector.listCollections(conn, database);
            case 'kafka':
                return KafkaConnector.listTopics(conn);
            case 'cassandra':
                return CassandraConnector.listTables(conn, database);
            case 'clickhouse':
                return ClickHouseConnector.listTables(conn, database);
            case 'redis':
                return []; // Redis handled differently
            default:
                throw new Error(`Unsupported database type: ${conn.type}`);
        }
    }
    static async describeTable(conn, database, table) {
        switch (conn.type) {
            case 'mysql':
            case 'doris':
                return MySqlConnector.describeTable(conn, database, table);
            case 'postgresql':
                return PostgresConnector.describeTable(conn, database, table);
            case 'clickhouse':
                return ClickHouseConnector.describeTable(conn, database, table);
            case 'cassandra':
            case 'mongodb':
            case 'redis':
            case 'kafka':
                // Not supported in a standard way, return empty
                return [];
            default:
                return [];
        }
    }
    static async executeQuery(conn, query, database) {
        switch (conn.type) {
            case 'mysql':
            case 'doris':
                return MySqlConnector.executeQuery(conn, query, database);
            case 'postgresql':
                return PostgresConnector.executeQuery(conn, query, database);
            case 'redis':
                return RedisConnector.executeCommand(conn, query, database ? parseInt(database.replace('db', ''), 10) : undefined);
            case 'mongodb':
                return MongoConnector.executeQuery(conn, query, database);
            case 'cassandra':
                return CassandraConnector.executeQuery(conn, query, database);
            case 'clickhouse':
                return ClickHouseConnector.executeQuery(conn, query, database);
            case 'kafka':
                return {
                    columns: ['result'],
                    rows: [{ result: 'Kafka does not support direct queries. Use topic operations instead.' }],
                    rowCount: 1,
                    executionTime: 0
                };
            default:
                throw new Error(`Unsupported database type: ${conn.type}`);
        }
    }
}
exports.DatabaseConnector = DatabaseConnector;
//# sourceMappingURL=cliConnector.js.map