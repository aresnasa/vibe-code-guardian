"use strict";
/**
 * Database Query Webview Panel
 * Provides a rich UI for executing queries and viewing results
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
exports.DbQueryWebview = void 0;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
class DbQueryWebview {
    panel;
    dbManager;
    constructor(dbManager) {
        this.dbManager = dbManager;
    }
    show(connectionId, database) {
        const conn = this.dbManager.getConnection(connectionId);
        if (!conn) {
            vscode.window.showErrorMessage('Connection not found');
            return;
        }
        if (this.panel) {
            this.panel.reveal();
            this.updatePanel(conn, database);
            return;
        }
        this.panel = vscode.window.createWebviewPanel('dbQueryPanel', `Query: ${conn.name}`, vscode.ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true
        });
        this.panel.onDidDispose(() => { this.panel = undefined; });
        this.panel.webview.onDidReceiveMessage(async (msg) => {
            await this.handleMessage(msg, conn, database);
        });
        this.updatePanel(conn, database);
    }
    updatePanel(conn, database) {
        if (!this.panel) {
            return;
        }
        const meta = types_1.DATABASE_TYPE_META[conn.type];
        this.panel.title = `Query: ${conn.name} (${meta.label})`;
        this.panel.webview.html = this.getHtml(conn, database);
    }
    async handleMessage(msg, conn, defaultDatabase) {
        switch (msg.command) {
            case 'executeQuery':
                if (!msg.query) {
                    return;
                }
                try {
                    const result = await this.dbManager.executeQuery(conn.id, msg.query, msg.database || defaultDatabase);
                    this.panel?.webview.postMessage({ command: 'queryResult', result });
                }
                catch (error) {
                    this.panel?.webview.postMessage({
                        command: 'queryResult',
                        result: { columns: [], rows: [], executionTime: 0, error: String(error) }
                    });
                }
                break;
        }
    }
    getHtml(conn, database) {
        const meta = types_1.DATABASE_TYPE_META[conn.type];
        const placeholder = this.getQueryPlaceholder(conn.type);
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Database Query - ${conn.name}</title>
    <style>
        :root {
            --bg: var(--vscode-editor-background);
            --fg: var(--vscode-editor-foreground);
            --accent: var(--vscode-button-background);
            --accent-hover: var(--vscode-button-hoverBackground);
            --border: var(--vscode-panel-border);
            --input-bg: var(--vscode-input-background);
            --input-fg: var(--vscode-input-foreground);
            --input-border: var(--vscode-input-border);
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: var(--vscode-font-family);
            background: var(--bg);
            color: var(--fg);
            padding: 12px;
        }
        .header {
            display: flex; align-items: center; justify-content: space-between;
            margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--border);
        }
        .header h2 { font-size: 14px; font-weight: 600; }
        .conn-info { font-size: 11px; color: var(--vscode-descriptionForeground); margin-top: 4px; }
        .db-select {
            margin-bottom: 8px; display: flex; align-items: center; gap: 8px;
        }
        .db-select label { font-size: 12px; min-width: 70px; }
        .db-select input {
            flex: 1; padding: 4px 8px; font-size: 12px;
            background: var(--input-bg); color: var(--input-fg);
            border: 1px solid var(--input-border); border-radius: 3px;
        }
        .query-area {
            position: relative; margin-bottom: 8px;
        }
        textarea {
            width: 100%; min-height: 100px; padding: 8px; font-family: monospace;
            font-size: 13px; line-height: 1.5;
            background: var(--input-bg); color: var(--input-fg);
            border: 1px solid var(--input-border); border-radius: 4px;
            resize: vertical;
        }
        textarea:focus { outline: 1px solid var(--accent); }
        .toolbar { display: flex; gap: 8px; margin-bottom: 12px; }
        button {
            padding: 6px 16px; font-size: 12px; cursor: pointer;
            background: var(--accent); color: white;
            border: none; border-radius: 3px;
        }
        button:hover { background: var(--accent-hover); }
        button:disabled { opacity: 0.5; cursor: not-allowed; }
        button.secondary {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }
        button.secondary:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }
        .result-info {
            font-size: 11px; color: var(--vscode-descriptionForeground);
            margin-bottom: 8px; display: flex; gap: 16px;
        }
        .result-info .error { color: var(--vscode-errorForeground); }
        .result-table-wrapper {
            overflow: auto; max-height: 500px; border: 1px solid var(--border);
            border-radius: 4px;
        }
        table {
            width: 100%; border-collapse: collapse; font-size: 12px;
        }
        thead { position: sticky; top: 0; z-index: 1; }
        th {
            background: var(--vscode-editor-lineHighlightBackground);
            padding: 6px 10px; text-align: left; font-weight: 600;
            border-bottom: 2px solid var(--border); white-space: nowrap;
        }
        td {
            padding: 4px 10px; border-bottom: 1px solid var(--border);
            white-space: pre-wrap; word-break: break-all; max-width: 300px;
        }
        tr:hover td { background: var(--vscode-list-hoverBackground); }
        .empty-result {
            text-align: center; padding: 40px; color: var(--vscode-descriptionForeground);
        }
        .spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.6s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
    </style>
</head>
<body>
    <div class="header">
        <div>
            <h2>${meta.icon} ${conn.name} (${meta.label})</h2>
            <div class="conn-info">${conn.host}:${conn.port}${database ? ` · ${database}` : ''}</div>
        </div>
    </div>

    <div class="db-select">
        <label>Database:</label>
        <input type="text" id="database" value="${database || conn.database || ''}" placeholder="Database name" />
    </div>

    <div class="query-area">
        <textarea id="query" placeholder="${placeholder}" spellcheck="false">SELECT 1</textarea>
    </div>

    <div class="toolbar">
        <button id="runBtn" onclick="executeQuery()">▶ Run Query</button>
        <button class="secondary" onclick="clearResult()">🗑️ Clear</button>
    </div>

    <div id="resultInfo" class="result-info" style="display:none;"></div>
    <div id="resultArea"></div>

    <script>
        const vscode = acquireVsCodeApi();

        function executeQuery() {
            const query = document.getElementById('query').value.trim();
            const database = document.getElementById('database').value.trim();
            if (!query) return;

            const btn = document.getElementById('runBtn');
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner"></span> Running...';

            const infoDiv = document.getElementById('resultInfo');
            infoDiv.style.display = 'flex';
            infoDiv.innerHTML = '<span><span class="spinner"></span> Executing query...</span>';

            vscode.postMessage({ command: 'executeQuery', query, database: database || undefined });
        }

        function clearResult() {
            document.getElementById('resultArea').innerHTML = '';
            document.getElementById('resultInfo').style.display = 'none';
        }

        function renderResult(result) {
            const btn = document.getElementById('runBtn');
            btn.disabled = false;
            btn.innerHTML = '▶ Run Query';

            const infoDiv = document.getElementById('resultInfo');
            infoDiv.style.display = 'flex';

            if (result.error) {
                infoDiv.innerHTML = '<span class="error">❌ Error: ' + escapeHtml(result.error) + '</span>';
                document.getElementById('resultArea').innerHTML = '';
                return;
            }

            const time = result.executionTime || 0;
            const rowCount = result.rowCount || result.rows?.length || 0;
            infoDiv.innerHTML = \`
                <span>⏱️ \${time}ms</span>
                <span>📊 \${rowCount} rows</span>
                \${result.affectedRows !== undefined ? \`<span>✏️ \${result.affectedRows} affected</span>\` : ''}
            \`;

            if (!result.rows || result.rows.length === 0) {
                document.getElementById('resultArea').innerHTML = '<div class="empty-result">No results</div>';
                return;
            }

            const columns = result.columns || Object.keys(result.rows[0] || {});
            let html = '<div class="result-table-wrapper"><table><thead><tr>';
            columns.forEach(col => { html += '<th>' + escapeHtml(col) + '</th>'; });
            html += '</tr></thead><tbody>';

            const maxRows = Math.min(result.rows.length, 1000);
            for (let i = 0; i < maxRows; i++) {
                html += '<tr>';
                columns.forEach(col => {
                    const val = result.rows[i][col];
                    html += '<td>' + escapeHtml(val === null ? 'NULL' : String(val)) + '</td>';
                });
                html += '</tr>';
            }
            html += '</tbody></table></div>';

            if (result.rows.length > 1000) {
                html += '<div class="empty-result">Showing first 1000 of ' + result.rows.length + ' rows</div>';
            }

            document.getElementById('resultArea').innerHTML = html;
        }

        function escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.command === 'queryResult') {
                renderResult(msg.result);
            }
        });

        // Keyboard shortcut: Ctrl+Enter to run
        document.getElementById('query').addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                executeQuery();
            }
        });
    </script>
</body>
</html>`;
    }
    getQueryPlaceholder(type) {
        switch (type) {
            case 'mysql':
            case 'doris':
                return 'SELECT * FROM table_name LIMIT 10';
            case 'postgresql':
                return 'SELECT * FROM table_name LIMIT 10';
            case 'redis':
                return 'Enter Redis command, e.g. GET key_name';
            case 'mongodb':
                return 'Enter MongoDB expression, e.g. db.collection.find().limit(10)';
            case 'cassandra':
                return 'SELECT * FROM table_name LIMIT 10';
            case 'clickhouse':
                return 'SELECT * FROM table_name LIMIT 10';
            case 'kafka':
                return 'Kafka does not support direct queries';
            default:
                return 'Enter query...';
        }
    }
    dispose() {
        this.panel?.dispose();
    }
}
exports.DbQueryWebview = DbQueryWebview;
//# sourceMappingURL=dbQueryWebview.js.map