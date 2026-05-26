"use strict";
/**
 * Database Configuration Parser
 * Supports importing database connections from CSV, YAML, and JSON files
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectFormat = detectFormat;
exports.parseJsonConfig = parseJsonConfig;
exports.parseCsvConfig = parseCsvConfig;
exports.parseYamlConfig = parseYamlConfig;
exports.parseConfig = parseConfig;
exports.exportToJson = exportToJson;
exports.exportToYaml = exportToYaml;
exports.exportToCsv = exportToCsv;
const types_1 = require("./types");
/**
 * Detect file format from extension
 */
function detectFormat(filePath) {
    const ext = filePath.toLowerCase().split('.').pop();
    switch (ext) {
        case 'json': return 'json';
        case 'yaml':
        case 'yml': return 'yaml';
        case 'csv': return 'csv';
        default: return undefined;
    }
}
/**
 * Validate and normalize a database type string
 */
function normalizeDatabaseType(raw) {
    const normalized = raw.toLowerCase().trim();
    // Direct match
    if (normalized in types_1.DATABASE_TYPE_META) {
        return normalized;
    }
    // Common aliases
    const aliases = {
        'pg': 'postgresql',
        'postgres': 'postgresql',
        'postgre': 'postgresql',
        'mongo': 'mongodb',
        'click': 'clickhouse',
        'ch': 'clickhouse',
        'cass': 'cassandra',
        'kafka': 'kafka',
        'mysql': 'mysql',
        'redis': 'redis',
        'doris': 'doris',
        'apache doris': 'doris',
        'apache kafka': 'kafka',
        'apache cassandra': 'cassandra',
    };
    return aliases[normalized];
}
/**
 * Validate an imported connection and apply defaults
 */
function validateAndNormalizeConnection(raw, rowIndex) {
    const errors = [];
    const warnings = [];
    // Name
    let name = String(raw.name ?? raw.label ?? raw.connection_name ?? '').trim();
    if (!name) {
        name = `Imported Connection${rowIndex !== undefined ? ` ${rowIndex}` : ''}`;
        warnings.push(`Row ${rowIndex ?? '?'}: Missing name, using "${name}"`);
    }
    // Type (required)
    const rawType = String(raw.type ?? raw.db_type ?? raw.database_type ?? raw.dbtype ?? raw.engine ?? '').trim();
    if (!rawType) {
        errors.push({ row: rowIndex, field: 'type', message: 'Missing database type' });
        return { errors, warnings };
    }
    const type = normalizeDatabaseType(rawType);
    if (!type) {
        errors.push({ row: rowIndex, field: 'type', message: `Unsupported database type: "${rawType}". Supported: ${Object.keys(types_1.DATABASE_TYPE_META).join(', ')}` });
        return { errors, warnings };
    }
    // Host (required)
    const host = String(raw.host ?? raw.hostname ?? raw.server ?? raw.address ?? raw.addr ?? '').trim();
    if (!host) {
        errors.push({ row: rowIndex, field: 'host', message: 'Missing host/address' });
        return { errors, warnings };
    }
    // Port (optional, defaults to type's default port)
    const meta = types_1.DATABASE_TYPE_META[type];
    let port = meta.defaultPort;
    const rawPort = raw.port ?? raw.port_number;
    if (rawPort !== undefined && rawPort !== null && rawPort !== '') {
        const parsed = typeof rawPort === 'number' ? rawPort : parseInt(String(rawPort), 10);
        if (isNaN(parsed) || parsed < 1 || parsed > 65535) {
            errors.push({ row: rowIndex, field: 'port', message: `Invalid port: "${rawPort}". Using default ${meta.defaultPort}` });
        }
        else {
            port = parsed;
        }
    }
    // Username (optional)
    const username = String(raw.username ?? raw.user ?? raw.user_name ?? '').trim() || undefined;
    // Password (optional)
    const password = String(raw.password ?? raw.pass ?? raw.passwd ?? '').trim() || undefined;
    // Database (optional)
    const database = String(raw.database ?? raw.db ?? raw.db_name ?? raw.database_name ?? raw.default_database ?? '').trim() || undefined;
    // Options (optional key-value pairs)
    const options = {};
    if (raw.options && typeof raw.options === 'object') {
        for (const [key, value] of Object.entries(raw.options)) {
            options[key] = String(value);
        }
    }
    return {
        connection: { name, type, host, port, username, password, database, options: Object.keys(options).length > 0 ? options : undefined },
        errors,
        warnings
    };
}
/**
 * Parse JSON config file
 *
 * Supported formats:
 * 1. Array of connections:
 *    [{ "name": "...", "type": "mysql", "host": "...", ... }, ...]
 *
 * 2. Object with connections array:
 *    { "connections": [...] }
 *
 * 3. Object keyed by name:
 *    { "my-conn": { "type": "mysql", "host": "...", ... }, ... }
 */
function parseJsonConfig(content) {
    const errors = [];
    const warnings = [];
    const connections = [];
    let data;
    try {
        data = JSON.parse(content);
    }
    catch (e) {
        errors.push({ message: `Invalid JSON: ${e.message}` });
        return { connections, errors, warnings };
    }
    // Normalize to array of raw objects
    let rawList;
    if (Array.isArray(data)) {
        rawList = data;
    }
    else if (data && typeof data === 'object') {
        const obj = data;
        if (Array.isArray(obj.connections)) {
            // { "connections": [...] }
            rawList = obj.connections;
        }
        else {
            // Object keyed by name: { "my-conn": { type, host, ... } }
            const possibleKeys = Object.keys(obj).filter(k => typeof obj[k] === 'object' && obj[k] !== null && !Array.isArray(obj[k]));
            if (possibleKeys.length > 0) {
                rawList = possibleKeys.map(k => {
                    const val = obj[k];
                    // Inject the key as name if not present
                    if (!val.name && !val.label) {
                        val.name = k;
                    }
                    return val;
                });
            }
            else {
                errors.push({ message: 'JSON config must be an array of connections, an object with a "connections" array, or an object keyed by connection name' });
                return { connections, errors, warnings };
            }
        }
    }
    else {
        errors.push({ message: 'JSON config must be an array or object' });
        return { connections, errors, warnings };
    }
    for (let i = 0; i < rawList.length; i++) {
        const result = validateAndNormalizeConnection(rawList[i], i + 1);
        if (result.connection) {
            connections.push(result.connection);
        }
        errors.push(...result.errors);
        warnings.push(...result.warnings);
    }
    return { connections, errors, warnings };
}
/**
 * Parse CSV config file
 *
 * Expected header columns: name, type, host, port, username, password, database
 * (Also supports aliases: label, db_type, hostname, server, user, db, db_name)
 *
 * Lines starting with # are treated as comments
 */
function parseCsvConfig(content) {
    const errors = [];
    const warnings = [];
    const connections = [];
    const lines = content.split(/\r?\n/).filter(line => line.trim() !== '' && !line.trim().startsWith('#'));
    if (lines.length === 0) {
        errors.push({ message: 'CSV file is empty' });
        return { connections, errors, warnings };
    }
    // Parse header
    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().trim());
    // Validate required columns
    const typeCol = findColumnIndex(headers, ['type', 'db_type', 'database_type', 'dbtype', 'engine']);
    const hostCol = findColumnIndex(headers, ['host', 'hostname', 'server', 'address', 'addr']);
    if (typeCol === -1) {
        errors.push({ message: 'CSV header must contain a "type" column (aliases: db_type, database_type, engine)' });
        return { connections, errors, warnings };
    }
    if (hostCol === -1) {
        errors.push({ message: 'CSV header must contain a "host" column (aliases: hostname, server, address)' });
        return { connections, errors, warnings };
    }
    // Parse data rows
    for (let i = 1; i < lines.length; i++) {
        const values = parseCsvLine(lines[i]);
        const raw = {};
        for (let j = 0; j < headers.length; j++) {
            raw[headers[j]] = values[j] ?? '';
        }
        const result = validateAndNormalizeConnection(raw, i + 1);
        if (result.connection) {
            connections.push(result.connection);
        }
        errors.push(...result.errors);
        warnings.push(...result.warnings);
    }
    return { connections, errors, warnings };
}
/**
 * Parse a single CSV line, respecting quoted fields
 */
function parseCsvLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
            if (ch === '"') {
                if (i + 1 < line.length && line[i + 1] === '"') {
                    // Escaped quote
                    current += '"';
                    i++;
                }
                else {
                    // End quote
                    inQuotes = false;
                }
            }
            else {
                current += ch;
            }
        }
        else {
            if (ch === '"') {
                inQuotes = true;
            }
            else if (ch === ',') {
                result.push(current);
                current = '';
            }
            else {
                current += ch;
            }
        }
    }
    result.push(current);
    return result;
}
/**
 * Find a column index by trying multiple header name aliases
 */
function findColumnIndex(headers, aliases) {
    for (const alias of aliases) {
        const idx = headers.indexOf(alias);
        if (idx !== -1) {
            return idx;
        }
    }
    return -1;
}
/**
 * Parse YAML config file (lightweight parser - no external dependency)
 *
 * Supports:
 * - List of connections (with - prefix)
 * - Object keyed by name
 * - Nested fields under a "connections" key
 *
 * Example:
 * connections:
 *   - name: My MySQL
 *     type: mysql
 *     host: localhost
 *     port: 3306
 *     username: root
 *     password: secret
 *     database: mydb
 *
 *   - name: Redis Cache
 *     type: redis
 *     host: localhost
 *     port: 6379
 */
function parseYamlConfig(content) {
    const errors = [];
    const warnings = [];
    const connections = [];
    try {
        const rawList = parseYamlSimple(content);
        for (let i = 0; i < rawList.length; i++) {
            const result = validateAndNormalizeConnection(rawList[i], i + 1);
            if (result.connection) {
                connections.push(result.connection);
            }
            errors.push(...result.errors);
            warnings.push(...result.warnings);
        }
    }
    catch (e) {
        errors.push({ message: `YAML parse error: ${e.message}` });
    }
    return { connections, errors, warnings };
}
/**
 * Simple YAML parser that handles the most common patterns for database config:
 * - Top-level list items (starting with "- ")
 * - Key-value pairs
 * - Nested objects
 * - "connections:" as a top-level key
 */
function parseYamlSimple(content) {
    const lines = content.split(/\r?\n/);
    const results = [];
    // Find the start of connection items
    let startIndex = 0;
    let connectionsKeyLine = -1;
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (trimmed === 'connections:' || trimmed === 'connections :') {
            connectionsKeyLine = i;
            break;
        }
    }
    if (connectionsKeyLine !== -1) {
        startIndex = connectionsKeyLine + 1;
    }
    // Parse list items
    let currentItem = null;
    let currentIndent = 0;
    for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        // Skip empty lines and comments
        if (trimmed === '' || trimmed.startsWith('#')) {
            continue;
        }
        // Check if this is a list item
        const listMatch = trimmed.match(/^-\s+(.*)$/);
        if (listMatch) {
            // Save previous item
            if (currentItem && Object.keys(currentItem).length > 0) {
                results.push(currentItem);
            }
            currentItem = {};
            currentIndent = line.search(/\S/);
            const rest = listMatch[1].trim();
            // Handle inline key-value on list item: "- name: MyDB"
            if (rest.includes(':')) {
                const colonIdx = rest.indexOf(':');
                const key = rest.substring(0, colonIdx).trim();
                const value = rest.substring(colonIdx + 1).trim();
                if (key) {
                    currentItem[key] = parseYamlValue(value);
                }
            }
            continue;
        }
        // Key-value pair belonging to current item
        if (currentItem !== null) {
            const kvMatch = trimmed.match(/^([^:]+):\s*(.*)$/);
            if (kvMatch) {
                const key = kvMatch[1].trim();
                const value = kvMatch[2].trim();
                if (key) {
                    // Handle nested options
                    if (key === 'options' && value === '') {
                        // Next lines might be nested options
                        const opts = parseYamlNestedOptions(lines, i + 1, line.search(/\S/));
                        currentItem[key] = opts.obj;
                        i = opts.nextLine - 1;
                    }
                    else {
                        currentItem[key] = parseYamlValue(value);
                    }
                }
            }
        }
        else {
            // No current item - might be a top-level key-value structure
            // where each top-level key is a connection name
            const kvMatch = trimmed.match(/^([^:]+):\s*(.*)$/);
            if (kvMatch) {
                const key = kvMatch[1].trim();
                const value = kvMatch[2].trim();
                // Skip the "connections" key itself
                if (key === 'connections') {
                    continue;
                }
                // If the value is empty, this might be a named connection object
                if (value === '') {
                    const nestedObj = parseYamlNestedObject(lines, i + 1, line.search(/\S/));
                    if (Object.keys(nestedObj.obj).length > 0) {
                        nestedObj.obj.name = nestedObj.obj.name || key;
                        results.push(nestedObj.obj);
                        i = nestedObj.nextLine - 1;
                    }
                }
            }
        }
    }
    // Don't forget the last item
    if (currentItem && Object.keys(currentItem).length > 0) {
        results.push(currentItem);
    }
    return results;
}
/**
 * Parse a YAML value string into appropriate JS type
 */
function parseYamlValue(value) {
    if (value === '' || value === '~' || value.toLowerCase() === 'null') {
        return undefined;
    }
    if (value.toLowerCase() === 'true') {
        return true;
    }
    if (value.toLowerCase() === 'false') {
        return false;
    }
    // Quoted strings
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        return value.slice(1, -1);
    }
    // Numbers
    if (/^-?\d+$/.test(value)) {
        return parseInt(value, 10);
    }
    if (/^-?\d+\.\d+$/.test(value)) {
        return parseFloat(value);
    }
    return value;
}
/**
 * Parse nested YAML options block
 */
function parseYamlNestedOptions(lines, startLine, parentIndent) {
    return parseYamlNestedObject(lines, startLine, parentIndent);
}
/**
 * Parse a nested YAML object block (indented under a parent key)
 */
function parseYamlNestedObject(lines, startLine, parentIndent) {
    const obj = {};
    let nextLine = startLine;
    for (let i = startLine; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed === '' || trimmed.startsWith('#')) {
            continue;
        }
        const currentIndent = line.search(/\S/);
        if (currentIndent <= parentIndent) {
            break;
        }
        const kvMatch = trimmed.match(/^([^:]+):\s*(.*)$/);
        if (kvMatch) {
            const key = kvMatch[1].trim();
            const value = kvMatch[2].trim();
            obj[key] = parseYamlValue(value);
        }
        nextLine = i + 1;
    }
    return { obj, nextLine };
}
/**
 * Parse a config file based on its format
 */
function parseConfig(content, format) {
    switch (format) {
        case 'json':
            return parseJsonConfig(content);
        case 'yaml':
            return parseYamlConfig(content);
        case 'csv':
            return parseCsvConfig(content);
        default:
            return {
                connections: [],
                errors: [{ message: `Unsupported format: ${format}` }],
                warnings: []
            };
    }
}
/**
 * Export connections to JSON format
 */
function exportToJson(connections) {
    return JSON.stringify({ connections }, null, 2);
}
/**
 * Export connections to YAML format
 */
function exportToYaml(connections) {
    const lines = ['connections:'];
    for (const conn of connections) {
        lines.push(`  - name: "${conn.name}"`);
        lines.push(`    type: ${conn.type}`);
        lines.push(`    host: "${conn.host}"`);
        lines.push(`    port: ${conn.port}`);
        if (conn.username) {
            lines.push(`    username: "${conn.username}"`);
        }
        if (conn.password) {
            lines.push(`    password: "${conn.password}"`);
        }
        if (conn.database) {
            lines.push(`    database: "${conn.database}"`);
        }
        if (conn.options && Object.keys(conn.options).length > 0) {
            lines.push('    options:');
            for (const [key, value] of Object.entries(conn.options)) {
                lines.push(`      ${key}: "${value}"`);
            }
        }
    }
    return lines.join('\n');
}
/**
 * Export connections to CSV format
 */
function exportToCsv(connections) {
    const lines = [];
    lines.push('name,type,host,port,username,password,database');
    for (const conn of connections) {
        lines.push([
            csvEscape(conn.name),
            csvEscape(conn.type),
            csvEscape(conn.host),
            String(conn.port),
            csvEscape(conn.username ?? ''),
            csvEscape(conn.password ?? ''),
            csvEscape(conn.database ?? '')
        ].join(','));
    }
    return lines.join('\n');
}
/**
 * Escape a CSV field
 */
function csvEscape(value) {
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}
//# sourceMappingURL=configParser.js.map