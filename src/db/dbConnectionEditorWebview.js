"use strict";
/**
 * Database Connection Editor Webview
 * Provides a rich form-based UI for editing database connections
 * Supports: quick editing all fields at once, password configuration,
 * preview configuration, and auto-fill from config string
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
exports.DbConnectionEditorWebview = void 0;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
const configParser_1 = require("./configParser");
class DbConnectionEditorWebview {
    panel;
    dbManager;
    currentConnectionId;
    isNewConnection = false;
    constructor(dbManager) {
        this.dbManager = dbManager;
    }
    /** Open editor for an existing connection */
    editConnection(connectionId) {
        const conn = this.dbManager.getConnection(connectionId);
        if (!conn) {
            vscode.window.showErrorMessage('Connection not found');
            return;
        }
        this.currentConnectionId = connectionId;
        this.isNewConnection = false;
        this.showPanel(conn);
    }
    /** Open editor for creating a new connection */
    addConnection(preselectedType, prefill) {
        this.currentConnectionId = undefined;
        this.isNewConnection = true;
        const defaultType = preselectedType || 'mysql';
        const meta = types_1.DATABASE_TYPE_META[defaultType];
        const conn = {
            name: prefill?.name || `${meta.label} Connection`,
            type: defaultType,
            host: prefill?.host || 'localhost',
            port: prefill?.port || meta.defaultPort,
            username: prefill?.username ?? (defaultType === 'redis' ? undefined : defaultType === 'clickhouse' ? 'default' : 'root'),
            password: prefill?.password,
            database: prefill?.database,
            ...prefill
        };
        this.showPanel(conn);
    }
    showPanel(conn) {
        if (this.panel) {
            this.panel.reveal();
            this.updatePanel(conn);
            return;
        }
        this.panel = vscode.window.createWebviewPanel('dbConnectionEditor', this.isNewConnection ? 'Add Database Connection' : `Edit: ${conn.name}`, vscode.ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true
        });
        this.panel.onDidDispose(() => { this.panel = undefined; });
        this.panel.webview.onDidReceiveMessage(async (msg) => {
            await this.handleMessage(msg);
        });
        this.updatePanel(conn);
    }
    updatePanel(conn) {
        if (!this.panel) {
            return;
        }
        this.panel.title = this.isNewConnection ? 'Add Database Connection' : `Edit: ${conn.name}`;
        this.panel.webview.html = this.getHtml(conn);
    }
    async handleMessage(msg) {
        switch (msg.command) {
            case 'save': {
                const updates = msg.data;
                try {
                    if (this.isNewConnection) {
                        const conn = await this.dbManager.addConnection({
                            name: updates.name,
                            type: updates.type,
                            host: updates.host,
                            port: parseInt(updates.port, 10),
                            username: updates.username || undefined,
                            password: updates.password || undefined,
                            database: updates.database || undefined
                        });
                        this.currentConnectionId = conn.id;
                        this.isNewConnection = false;
                        this.panel.title = `Edit: ${conn.name}`;
                        vscode.window.showInformationMessage(`✅ Database connection "${conn.name}" added`);
                        // Offer to test connection
                        const testNow = await vscode.window.showInformationMessage('Test the connection now?', 'Test Now', 'Later');
                        if (testNow === 'Test Now') {
                            await vscode.commands.executeCommand('vibeCodeGuardian.db.connect', conn.id);
                        }
                    }
                    else {
                        await this.dbManager.updateConnection(this.currentConnectionId, {
                            name: updates.name,
                            host: updates.host,
                            port: parseInt(updates.port, 10),
                            username: updates.username || undefined,
                            password: updates.password || undefined,
                            database: updates.database || undefined
                        });
                        vscode.window.showInformationMessage(`✅ Connection "${updates.name}" updated`);
                        this.panel.title = `Edit: ${updates.name}`;
                    }
                    this.panel?.webview.postMessage({ command: 'saveResult', success: true });
                }
                catch (error) {
                    this.panel?.webview.postMessage({ command: 'saveResult', success: false, error: String(error) });
                }
                break;
            }
            case 'testConnection': {
                if (!this.currentConnectionId) {
                    this.panel?.webview.postMessage({ command: 'testResult', success: false, error: 'Save the connection first before testing' });
                    return;
                }
                try {
                    const success = await this.dbManager.testConnection(this.currentConnectionId);
                    this.panel?.webview.postMessage({ command: 'testResult', success });
                }
                catch (error) {
                    this.panel?.webview.postMessage({ command: 'testResult', success: false, error: String(error) });
                }
                break;
            }
            case 'previewConfig': {
                // Generate preview from current form data
                const data = msg.data;
                const preview = {
                    name: data.name,
                    type: data.type,
                    host: data.host,
                    port: parseInt(data.port, 10),
                    ...(data.username ? { username: data.username } : {}),
                    ...(data.password ? { password: data.password } : {}),
                    ...(data.database ? { database: data.database } : {})
                };
                this.panel?.webview.postMessage({
                    command: 'previewResult',
                    json: JSON.stringify({ connections: [preview] }, null, 2),
                    yaml: this.toYamlPreview(preview)
                });
                break;
            }
            case 'autoFillFromConfig': {
                const configStr = msg.config;
                if (!configStr || !configStr.trim()) {
                    this.panel?.webview.postMessage({ command: 'autoFillResult', success: false, error: 'Empty config string' });
                    return;
                }
                try {
                    // Try to detect format
                    let format = (0, configParser_1.detectFormat)(configStr);
                    if (!format) {
                        // Try JSON first
                        try {
                            JSON.parse(configStr);
                            format = 'json';
                        }
                        catch {
                            // Try YAML
                            format = 'yaml';
                        }
                    }
                    const result = (0, configParser_1.parseConfig)(configStr, format);
                    if (result.connections.length > 0) {
                        const conn = result.connections[0];
                        this.panel?.webview.postMessage({
                            command: 'autoFillResult',
                            success: true,
                            data: {
                                name: conn.name,
                                type: conn.type,
                                host: conn.host,
                                port: String(conn.port),
                                username: conn.username || '',
                                password: conn.password || '',
                                database: conn.database || ''
                            }
                        });
                    }
                    else {
                        this.panel?.webview.postMessage({
                            command: 'autoFillResult',
                            success: false,
                            error: 'No valid connections found in config. Errors: ' + result.errors.map(e => e.message).join('; ')
                        });
                    }
                }
                catch (error) {
                    this.panel?.webview.postMessage({
                        command: 'autoFillResult',
                        success: false,
                        error: `Parse error: ${error}`
                    });
                }
                break;
            }
            case 'changeDbType': {
                const dbType = msg.dbType;
                const meta = types_1.DATABASE_TYPE_META[dbType];
                this.panel?.webview.postMessage({
                    command: 'dbTypeDefaults',
                    data: {
                        defaultPort: String(meta.defaultPort),
                        defaultUsername: dbType === 'redis' ? '' : dbType === 'clickhouse' ? 'default' : 'root',
                        defaultName: `${meta.label} Connection`
                    }
                });
                break;
            }
        }
    }
    toYamlPreview(conn) {
        const lines = ['connections:'];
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
        return lines.join('\n');
    }
    getHtml(conn) {
        const dbTypes = Object.values(types_1.DATABASE_TYPE_META);
        const meta = types_1.DATABASE_TYPE_META[conn.type];
        const isEdit = !this.isNewConnection;
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${isEdit ? 'Edit' : 'Add'} Database Connection</title>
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
            --error: var(--vscode-errorForeground);
            --desc: var(--vscode-descriptionForeground);
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: var(--vscode-font-family);
            background: var(--bg);
            color: var(--fg);
            padding: 16px;
            max-width: 900px;
            margin: 0 auto;
        }
        h2 { font-size: 16px; font-weight: 600; margin-bottom: 16px; padding-bottom: 8px; border-bottom: 1px solid var(--border); }
        
        /* Form Layout */
        .form-container { display: flex; gap: 24px; }
        .form-main { flex: 1; min-width: 0; }
        .form-sidebar { width: 320px; flex-shrink: 0; }

        /* Form Fields */
        .field { margin-bottom: 14px; }
        .field label {
            display: block; font-size: 12px; font-weight: 600;
            margin-bottom: 4px; color: var(--fg);
        }
        .field label .hint { font-weight: 400; color: var(--desc); margin-left: 6px; }
        .field input, .field select {
            width: 100%; padding: 6px 10px; font-size: 13px;
            background: var(--input-bg); color: var(--input-fg);
            border: 1px solid var(--input-border); border-radius: 4px;
        }
        .field input:focus, .field select:focus { outline: 1px solid var(--accent); }
        .field-row { display: flex; gap: 12px; }
        .field-row .field { flex: 1; }

        /* Password field with toggle */
        .password-wrapper {
            display: flex; gap: 4px;
        }
        .password-wrapper input { flex: 1; }
        .password-wrapper button {
            padding: 4px 10px; font-size: 12px; cursor: pointer;
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
            border: 1px solid var(--input-border); border-radius: 4px;
            white-space: nowrap;
        }
        .password-wrapper button:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        /* Buttons */
        .actions { display: flex; gap: 8px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
        button {
            padding: 8px 20px; font-size: 13px; cursor: pointer;
            background: var(--accent); color: white;
            border: none; border-radius: 4px;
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

        /* Status */
        .status-msg {
            margin-top: 8px; font-size: 12px; padding: 6px 10px;
            border-radius: 4px; display: none;
        }
        .status-msg.success { display: block; background: rgba(40, 167, 69, 0.15); color: #28a745; }
        .status-msg.error { display: block; background: rgba(220, 53, 69, 0.15); color: var(--error); }

        /* Preview Panel */
        .preview-panel {
            background: var(--input-bg); border: 1px solid var(--border);
            border-radius: 4px; overflow: hidden;
        }
        .preview-header {
            display: flex; align-items: center; justify-content: space-between;
            padding: 8px 12px; background: var(--vscode-editor-lineHighlightBackground);
            border-bottom: 1px solid var(--border); font-size: 12px; font-weight: 600;
        }
        .preview-tabs { display: flex; gap: 4px; }
        .preview-tab {
            padding: 2px 10px; font-size: 11px; cursor: pointer;
            background: transparent; color: var(--desc); border: 1px solid transparent;
            border-radius: 3px;
        }
        .preview-tab.active {
            background: var(--accent); color: white; border-color: var(--accent);
        }
        .preview-tab:hover:not(.active) {
            border-color: var(--border);
        }
        .preview-content {
            padding: 10px 12px; font-family: monospace; font-size: 12px;
            line-height: 1.6; white-space: pre-wrap; word-break: break-all;
            max-height: 200px; overflow: auto;
        }

        /* Auto-fill section */
        .autofill-section {
            margin-top: 16px; border: 1px solid var(--border);
            border-radius: 4px; overflow: hidden;
        }
        .autofill-header {
            padding: 8px 12px; background: var(--vscode-editor-lineHighlightBackground);
            border-bottom: 1px solid var(--border); font-size: 12px; font-weight: 600;
            display: flex; align-items: center; justify-content: space-between;
        }
        .autofill-body { padding: 10px 12px; }
        .autofill-body textarea {
            width: 100%; min-height: 80px; padding: 8px;
            font-family: monospace; font-size: 12px; line-height: 1.5;
            background: var(--input-bg); color: var(--input-fg);
            border: 1px solid var(--input-border); border-radius: 4px;
            resize: vertical;
        }
        .autofill-body textarea:focus { outline: 1px solid var(--accent); }
        .autofill-actions { margin-top: 8px; display: flex; gap: 8px; }

        /* Responsive */
        @media (max-width: 700px) {
            .form-container { flex-direction: column; }
            .form-sidebar { width: 100%; }
        }

        .spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.6s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
    </style>
</head>
<body>
    <h2>${isEdit ? '✏️ Edit' : '➕ Add'} Database Connection</h2>

    <div class="form-container">
        <!-- Main Form -->
        <div class="form-main">
            <div class="field">
                <label>Database Type</label>
                <select id="dbType" onchange="onDbTypeChange()">
                    ${dbTypes.map(m => `<option value="${m.type}" ${m.type === conn.type ? 'selected' : ''}>${m.icon} ${m.label} (${m.description})</option>`).join('\n')}
                </select>
            </div>

            <div class="field">
                <label>Connection Name <span class="hint">(display name)</span></label>
                <input type="text" id="name" value="${this.escapeAttr(conn.name || '')}" placeholder="e.g., Production MySQL" />
            </div>

            <div class="field-row">
                <div class="field">
                    <label>Host</label>
                    <input type="text" id="host" value="${this.escapeAttr(conn.host || '')}" placeholder="localhost" />
                </div>
                <div class="field" style="max-width: 120px;">
                    <label>Port</label>
                    <input type="number" id="port" value="${conn.port || meta.defaultPort}" placeholder="${meta.defaultPort}" />
                </div>
            </div>

            <div class="field-row">
                <div class="field">
                    <label>Username <span class="hint">(optional)</span></label>
                    <input type="text" id="username" value="${this.escapeAttr(conn.username || '')}" placeholder="Username" />
                </div>
                <div class="field">
                    <label>Password <span class="hint">(optional)</span></label>
                    <div class="password-wrapper">
                        <input type="password" id="password" value="${this.escapeAttr(conn.password || '')}" placeholder="Password" />
                        <button onclick="togglePassword()" id="togglePwBtn" title="Show/Hide password">👁️</button>
                    </div>
                </div>
            </div>

            <div class="field">
                <label>Default Database <span class="hint">(optional)</span></label>
                <input type="text" id="database" value="${this.escapeAttr(conn.database || '')}" placeholder="${conn.type === 'redis' ? 'DB index (0-15)' : 'Database name'}" />
            </div>

            <div class="actions">
                <button onclick="saveConnection()">💾 ${isEdit ? 'Update' : 'Save'} Connection</button>
                ${isEdit ? '<button class="secondary" onclick="testConnection()">🧪 Test Connection</button>' : ''}
                <button class="secondary" onclick="updatePreview()">👁️ Preview</button>
            </div>

            <div id="statusMsg" class="status-msg"></div>
        </div>

        <!-- Sidebar: Preview & Auto-fill -->
        <div class="form-sidebar">
            <div class="preview-panel">
                <div class="preview-header">
                    <span>📋 Config Preview</span>
                    <div class="preview-tabs">
                        <span class="preview-tab active" onclick="switchPreviewTab('json')">JSON</span>
                        <span class="preview-tab" onclick="switchPreviewTab('yaml')">YAML</span>
                    </div>
                </div>
                <div class="preview-content" id="previewContent">Click "Preview" or edit fields to see config</div>
            </div>

            <div class="autofill-section">
                <div class="autofill-header">
                    <span>📥 Auto-fill from Config</span>
                </div>
                <div class="autofill-body">
                    <textarea id="autofillInput" placeholder='Paste JSON or YAML config to auto-fill the form, e.g.:
{
  "name": "MyDB",
  "type": "mysql", 
  "host": "192.168.1.100",
  "port": 3306,
  "username": "root",
  "password": "secret",
  "database": "mydb"
}

or:

connections:
  - name: MyDB
    type: mysql
    host: 192.168.1.100
    port: 3306
    username: root
    password: secret
    database: mydb' spellcheck="false"></textarea>
                    <div class="autofill-actions">
                        <button class="secondary" onclick="autoFillFromConfig()">📥 Auto-fill</button>
                        <button class="secondary" onclick="clearAutoFill()">🗑️ Clear</button>
                    </div>
                    <div id="autoFillStatus" class="status-msg" style="margin-top: 8px;"></div>
                </div>
            </div>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        let currentPreviewTab = 'json';
        let previewJson = '';
        let previewYaml = '';
        let passwordVisible = false;

        function getFormData() {
            return {
                name: document.getElementById('name').value.trim(),
                type: document.getElementById('dbType').value,
                host: document.getElementById('host').value.trim(),
                port: document.getElementById('port').value,
                username: document.getElementById('username').value.trim(),
                password: document.getElementById('password').value,
                database: document.getElementById('database').value.trim()
            };
        }

        function togglePassword() {
            const pwInput = document.getElementById('password');
            const btn = document.getElementById('togglePwBtn');
            passwordVisible = !passwordVisible;
            pwInput.type = passwordVisible ? 'text' : 'password';
            btn.textContent = passwordVisible ? '🙈' : '👁️';
        }

        function onDbTypeChange() {
            const dbType = document.getElementById('dbType').value;
            vscode.postMessage({ command: 'changeDbType', dbType });
        }

        function saveConnection() {
            const data = getFormData();
            if (!data.name) { showStatus('Connection name is required', 'error'); return; }
            if (!data.host) { showStatus('Host is required', 'error'); return; }
            if (!data.port || isNaN(parseInt(data.port))) { showStatus('Valid port is required', 'error'); return; }

            vscode.postMessage({ command: 'save', data });
        }

        function testConnection() {
            vscode.postMessage({ command: 'testConnection' });
        }

        function updatePreview() {
            const data = getFormData();
            vscode.postMessage({ command: 'previewConfig', data });
        }

        function autoFillFromConfig() {
            const config = document.getElementById('autofillInput').value;
            if (!config.trim()) {
                showAutoFillStatus('Please paste a config string first', 'error');
                return;
            }
            vscode.postMessage({ command: 'autoFillFromConfig', config });
        }

        function clearAutoFill() {
            document.getElementById('autofillInput').value = '';
            hideAutoFillStatus();
        }

        function switchPreviewTab(tab) {
            currentPreviewTab = tab;
            document.querySelectorAll('.preview-tab').forEach(el => el.classList.remove('active'));
            event.target.classList.add('active');
            renderPreview();
        }

        function renderPreview() {
            const content = document.getElementById('previewContent');
            if (currentPreviewTab === 'json' && previewJson) {
                content.textContent = previewJson;
            } else if (currentPreviewTab === 'yaml' && previewYaml) {
                content.textContent = previewYaml;
            } else {
                content.textContent = 'Click "Preview" or edit fields to see config';
            }
        }

        function showStatus(msg, type) {
            const el = document.getElementById('statusMsg');
            el.textContent = msg;
            el.className = 'status-msg ' + type;
            if (type === 'success') {
                setTimeout(() => { el.className = 'status-msg'; }, 5000);
            }
        }

        function showAutoFillStatus(msg, type) {
            const el = document.getElementById('autoFillStatus');
            el.textContent = msg;
            el.className = 'status-msg ' + type;
            if (type === 'success') {
                setTimeout(() => { el.className = 'status-msg'; }, 5000);
            }
        }

        function hideAutoFillStatus() {
            const el = document.getElementById('autoFillStatus');
            el.className = 'status-msg';
        }

        // Auto-update preview on field changes
        let previewTimer = null;
        ['name', 'host', 'port', 'username', 'password', 'database', 'dbType'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', () => {
                    clearTimeout(previewTimer);
                    previewTimer = setTimeout(() => updatePreview(), 500);
                });
                el.addEventListener('change', () => {
                    clearTimeout(previewTimer);
                    previewTimer = setTimeout(() => updatePreview(), 500);
                });
            }
        });

        // Initial preview
        updatePreview();

        // Handle messages from extension
        window.addEventListener('message', event => {
            const msg = event.data;
            switch (msg.command) {
                case 'saveResult':
                    if (msg.success) {
                        showStatus('✅ Connection saved successfully!', 'success');
                    } else {
                        showStatus('❌ Save failed: ' + msg.error, 'error');
                    }
                    break;

                case 'testResult':
                    if (msg.success) {
                        showStatus('✅ Connection test successful!', 'success');
                    } else {
                        showStatus('❌ ' + (msg.error || 'Connection test failed. Check settings and ensure CLI tool is installed.'), 'error');
                    }
                    break;

                case 'previewResult':
                    previewJson = msg.json;
                    previewYaml = msg.yaml;
                    renderPreview();
                    break;

                case 'autoFillResult':
                    if (msg.success) {
                        const data = msg.data;
                        document.getElementById('name').value = data.name || '';
                        document.getElementById('host').value = data.host || '';
                        document.getElementById('port').value = data.port || '';
                        document.getElementById('username').value = data.username || '';
                        document.getElementById('password').value = data.password || '';
                        document.getElementById('database').value = data.database || '';
                        // Set db type
                        if (data.type) {
                            const select = document.getElementById('dbType');
                            for (let i = 0; i < select.options.length; i++) {
                                if (select.options[i].value === data.type) {
                                    select.selectedIndex = i;
                                    break;
                                }
                            }
                        }
                        showAutoFillStatus('✅ Config auto-filled successfully!', 'success');
                        updatePreview();
                    } else {
                        showAutoFillStatus('❌ ' + msg.error, 'error');
                    }
                    break;

                case 'dbTypeDefaults':
                    const defaults = msg.data;
                    // Only update port if it's still the default
                    const portInput = document.getElementById('port');
                    const oldDbType = document.getElementById('dbType').dataset.prevType;
                    if (!oldDbType || portInput.value === String(getDefaultPort(oldDbType))) {
                        portInput.value = defaults.defaultPort;
                    }
                    document.getElementById('dbType').dataset.prevType = document.getElementById('dbType').value;
                    
                    // Only update name if it's still a default name
                    const nameInput = document.getElementById('name');
                    if (nameInput.value.match(/^\\w+ Connection$/)) {
                        nameInput.value = defaults.defaultName;
                    }
                    updatePreview();
                    break;
            }
        });

        function getDefaultPort(type) {
            const ports = { mysql: 3306, postgresql: 5432, redis: 6379, mongodb: 27017, kafka: 9092, cassandra: 9042, clickhouse: 9000, doris: 9030 };
            return ports[type] || 3306;
        }

        // Store initial db type
        document.getElementById('dbType').dataset.prevType = document.getElementById('dbType').value;
    </script>
</body>
</html>`;
    }
    escapeAttr(str) {
        return str
            .replace(/&/g, '\x26amp;')
            .replace(/"/g, '\x26quot;')
            .replace(/</g, '\x26lt;')
            .replace(/>/g, '\x26gt;');
    }
    dispose() {
        this.panel?.dispose();
    }
}
exports.DbConnectionEditorWebview = DbConnectionEditorWebview;
//# sourceMappingURL=dbConnectionEditorWebview.js.map