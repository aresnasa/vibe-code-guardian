"use strict";
/**
 * Vibe Code Guardian - AI Edit Detector
 * Detect changes from AI assistants (Copilot, Claude, Cline, etc.)
 * Uses semantic significance scoring to avoid noisy tracking.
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
exports.AIDetector = exports.ChangeSignificanceAnalyzer = void 0;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
class ChangeSignificanceAnalyzer {
    /** Structural keywords per language family */
    static STRUCTURAL_PATTERNS = [
        // JS / TS
        /^[\s]*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|enum|const|let|var)\s+\w+/m,
        // Python
        /^[\s]*(?:def|class|async\s+def)\s+\w+/m,
        // Rust
        /^[\s]*(?:pub\s+)?(?:fn|struct|enum|trait|impl|mod|type)\s+\w+/m,
        // Go
        /^[\s]*(?:func|type|var|const)\s+\w+/m,
    ];
    /** Config / manifest files that are always significant */
    static CONFIG_FILES = [
        'package.json', 'tsconfig.json', 'Cargo.toml', 'go.mod', 'go.sum',
        'pyproject.toml', 'setup.py', 'Makefile', 'Dockerfile',
        '.env', '.eslintrc', 'eslint.config', 'jest.config',
        'extension.toml', 'webpack.config', 'vite.config',
    ];
    /** API surface keywords that indicate semantically important changes */
    static API_KEYWORDS = /\b(export|public|module\.exports|router\.|app\.|api\.|endpoint|handler|middleware|hook|provider|context|dispatch|emit|subscribe)\b/;
    /**
     * Compute a diff between previousContent and currentContent and return
     * only the *added* lines (lines present in current but not in previous).
     */
    static addedLines(prev, cur) {
        const prevSet = new Set(prev.split('\n').map(l => l.trim()));
        return cur.split('\n').filter(l => !prevSet.has(l.trim()) && l.trim().length > 0);
    }
    static analyze(changedFiles) {
        let score = 0;
        const reasons = [];
        let isStructural = false;
        let isConfigChange = false;
        for (const file of changedFiles) {
            const fileName = file.path.split('/').pop() || '';
            // --- Config file bonus ---
            if (this.CONFIG_FILES.some(cf => fileName.includes(cf))) {
                score += 25;
                isConfigChange = true;
                reasons.push(`config: ${fileName}`);
            }
            // --- Deleted / renamed files are always significant ---
            if (file.changeType === types_1.FileChangeType.Deleted || file.changeType === types_1.FileChangeType.Renamed) {
                score += 20;
                reasons.push(`${file.changeType}: ${fileName}`);
                continue;
            }
            // --- New file ---
            if (file.changeType === types_1.FileChangeType.Added) {
                score += 30;
                isStructural = true;
                reasons.push(`new file: ${fileName}`);
                continue;
            }
            // --- Analyze actual content diff ---
            const prev = file.previousContent ?? '';
            const cur = file.currentContent ?? '';
            const added = this.addedLines(prev, cur);
            if (added.length === 0) {
                continue;
            }
            // Structural keyword detection on added lines
            const addedBlock = added.join('\n');
            for (const pat of this.STRUCTURAL_PATTERNS) {
                if (pat.test(addedBlock)) {
                    score += 15;
                    isStructural = true;
                    reasons.push(`structural change in ${fileName}`);
                    break; // count once per file
                }
            }
            // API surface change
            if (this.API_KEYWORDS.test(addedBlock)) {
                score += 10;
                reasons.push(`API surface change in ${fileName}`);
            }
            // Scaled line-count contribution (diminishing returns)
            const lineScore = Math.min(20, Math.floor(Math.sqrt(added.length) * 3));
            score += lineScore;
        }
        return { score: Math.min(100, score), reasons, isStructural, isConfigChange };
    }
}
exports.ChangeSignificanceAnalyzer = ChangeSignificanceAnalyzer;
class AIDetector {
    disposables = [];
    pendingChanges = new Map();
    debounceTimer = null;
    debounceDelay = 8000; // 8 seconds — longer batch window to reduce noise
    // Dynamic cooldown: after firing an event, impose an adaptive cooldown
    lastEventTime = 0;
    baseCooldownMs = 30_000; // 30 s minimum between events
    consecutiveSkips = 0; // exponential back-off counter
    _onAIEditDetected = new vscode.EventEmitter();
    onAIEditDetected = this._onAIEditDetected.event;
    // Event for ANY file change (including user changes)
    _onFileChanged = new vscode.EventEmitter();
    onFileChanged = this._onFileChanged.event;
    // Track which extensions are making changes
    activeExtensions = new Set();
    // Known AI assistant extension IDs
    AI_EXTENSIONS = {
        'github.copilot': types_1.CheckpointSource.Copilot,
        'github.copilot-chat': types_1.CheckpointSource.Copilot,
        'anthropic.claude-code': types_1.CheckpointSource.Claude,
        'saoudrizwan.claude-dev': types_1.CheckpointSource.Cline,
        'continue.continue': types_1.CheckpointSource.OtherAI,
        'codeium.codeium': types_1.CheckpointSource.OtherAI,
        'tabnine.tabnine-vscode': types_1.CheckpointSource.OtherAI,
        'blackboxapp.blackbox': types_1.CheckpointSource.OtherAI,
        'rooveterinaryinc.roo-cline': types_1.CheckpointSource.Cline,
        'openai.chatgpt': types_1.CheckpointSource.OtherAI
    };
    // File content snapshots for tracking changes
    fileSnapshots = new Map();
    constructor() {
        this.setupListeners();
    }
    /**
     * Setup event listeners
     */
    setupListeners() {
        // Listen for text document changes
        this.disposables.push(vscode.workspace.onDidChangeTextDocument(this.onDocumentChange.bind(this)));
        // Listen for document open to create snapshots
        this.disposables.push(vscode.workspace.onDidOpenTextDocument(this.onDocumentOpen.bind(this)));
        // Listen for document save
        this.disposables.push(vscode.workspace.onDidSaveTextDocument(this.onDocumentSave.bind(this)));
        // Listen for file creation
        this.disposables.push(vscode.workspace.onDidCreateFiles(this.onFilesCreated.bind(this)));
        // Listen for file deletion
        this.disposables.push(vscode.workspace.onDidDeleteFiles(this.onFilesDeleted.bind(this)));
        // Listen for file rename
        this.disposables.push(vscode.workspace.onDidRenameFiles(this.onFilesRenamed.bind(this)));
        // Track extension activation
        this.disposables.push(vscode.extensions.onDidChange(this.onExtensionChange.bind(this)));
        // Create initial snapshots for open documents
        vscode.workspace.textDocuments.forEach(doc => {
            this.createSnapshot(doc);
        });
    }
    /**
     * Create a content snapshot for a document
     */
    createSnapshot(document) {
        if (this.shouldIgnoreDocument(document)) {
            return;
        }
        this.fileSnapshots.set(document.uri.toString(), document.getText());
    }
    /**
     * Check if document should be ignored
     */
    shouldIgnoreDocument(document) {
        // Ignore untitled documents
        if (document.isUntitled) {
            return true;
        }
        // Ignore non-file schemes
        if (document.uri.scheme !== 'file') {
            return true;
        }
        // Ignore output channels and other non-code documents
        const ignoredPatterns = [
            'node_modules',
            '.git',
            '.vscode-test',
            'out',
            'dist',
            '.vscodeignore'
        ];
        return ignoredPatterns.some(pattern => document.uri.fsPath.includes(pattern));
    }
    /**
     * Handle document open
     */
    onDocumentOpen(document) {
        this.createSnapshot(document);
    }
    /**
     * Handle document change
     */
    onDocumentChange(event) {
        if (this.shouldIgnoreDocument(event.document)) {
            return;
        }
        if (event.contentChanges.length === 0) {
            return;
        }
        // Detect source of change
        const source = this.detectChangeSource(event);
        const uri = event.document.uri.toString();
        const existing = this.pendingChanges.get(uri);
        if (existing) {
            existing.changes.push(...event.contentChanges);
            existing.timestamp = Date.now();
            // If we detect AI source, upgrade the pending change
            if (source !== types_1.CheckpointSource.User && existing.source === types_1.CheckpointSource.User) {
                existing.source = source;
            }
        }
        else {
            this.pendingChanges.set(uri, {
                document: event.document,
                changes: [...event.contentChanges],
                timestamp: Date.now(),
                source
            });
        }
        // Reset debounce timer
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
        }
        this.debounceTimer = setTimeout(() => {
            this.processPendingChanges();
        }, this.debounceDelay);
    }
    /**
     * Detect the source of a change
     */
    detectChangeSource(event) {
        // Check for active AI extensions
        for (const [extensionId, source] of Object.entries(this.AI_EXTENSIONS)) {
            const extension = vscode.extensions.getExtension(extensionId);
            if (extension?.isActive) {
                // Check for typical AI edit patterns
                if (this.hasAIEditPattern(event)) {
                    return source;
                }
            }
        }
        // Check for large batch changes (typical of AI completions)
        const totalChangedChars = event.contentChanges.reduce((sum, change) => sum + change.text.length, 0);
        // Large insertions might be from AI (raise threshold to avoid false positives)
        if (totalChangedChars > 200) {
            // Check which AI extensions are active
            for (const [extensionId, source] of Object.entries(this.AI_EXTENSIONS)) {
                const extension = vscode.extensions.getExtension(extensionId);
                if (extension?.isActive) {
                    return source;
                }
            }
            return types_1.CheckpointSource.OtherAI;
        }
        return types_1.CheckpointSource.User;
    }
    /**
     * Check for AI edit patterns
     */
    hasAIEditPattern(event) {
        // AI tends to make larger, structured changes
        for (const change of event.contentChanges) {
            // Multiple lines inserted at once
            const newLines = change.text.split('\n').length;
            if (newLines > 3) {
                return true;
            }
            // Complete function/method insertion
            if (change.text.includes('function ') ||
                change.text.includes('const ') ||
                change.text.includes('class ') ||
                change.text.includes('def ') ||
                change.text.includes('async ')) {
                return true;
            }
            // Import statements
            if (change.text.includes('import ') || change.text.includes('from ')) {
                return true;
            }
        }
        return false;
    }
    /**
     * Effective cooldown — grows when events are skipped consecutively.
     */
    get effectiveCooldownMs() {
        const multiplier = Math.min(Math.pow(2, this.consecutiveSkips), 8);
        return this.baseCooldownMs * multiplier;
    }
    /**
     * Process pending changes and emit event if needed.
     * Uses ChangeSignificanceAnalyzer to decide whether the batch is worth tracking.
     */
    processPendingChanges() {
        if (this.pendingChanges.size === 0) {
            return;
        }
        // --- Cooldown gate ---
        const now = Date.now();
        if (now - this.lastEventTime < this.effectiveCooldownMs) {
            this.consecutiveSkips++;
            console.log(`🔇 AIDetector: cooldown active (${this.effectiveCooldownMs}ms), skipping batch`);
            this.pendingChanges.clear();
            return;
        }
        // Group changes by source
        const changesBySource = new Map();
        for (const [uri, pending] of this.pendingChanges) {
            const previousContent = this.fileSnapshots.get(uri) || '';
            const currentContent = pending.document.getText();
            const prevLineCount = this.countLines(previousContent);
            const curLineCount = this.countLines(currentContent);
            const linesAdded = Math.max(0, curLineCount - prevLineCount);
            const linesRemoved = Math.max(0, prevLineCount - curLineCount);
            const changedFile = {
                path: pending.document.uri.fsPath,
                changeType: types_1.FileChangeType.Modified,
                linesAdded,
                linesRemoved,
                previousContent,
                currentContent
            };
            const source = pending.source;
            if (!changesBySource.has(source)) {
                changesBySource.set(source, []);
            }
            changesBySource.get(source).push(changedFile);
            // Update snapshot
            this.fileSnapshots.set(uri, currentContent);
        }
        // --- Significance gate ---
        const allFiles = Array.from(changesBySource.values()).flat();
        const significance = ChangeSignificanceAnalyzer.analyze(allFiles);
        // Threshold: score >= 15 means the change is worth tracking
        if (significance.score < 15) {
            this.consecutiveSkips++;
            console.log(`🔇 AIDetector: low significance (${significance.score}), skipping`);
            this.pendingChanges.clear();
            return;
        }
        console.log(`📊 AIDetector: significance=${significance.score} [${significance.reasons.join('; ')}]`);
        // Emit events for all changes
        for (const [source, changedFiles] of changesBySource) {
            this._onFileChanged.fire({ source, changedFiles });
            if (source !== types_1.CheckpointSource.User) {
                this._onAIEditDetected.fire({ source, changedFiles });
            }
        }
        // Reset cooldown state on successful emission
        this.lastEventTime = now;
        this.consecutiveSkips = 0;
        this.pendingChanges.clear();
    }
    /**
     * Count lines in text
     */
    countLines(text) {
        return text.split('\n').length;
    }
    /**
     * Handle document save
     */
    onDocumentSave(document) {
        // Update snapshot on save
        this.createSnapshot(document);
    }
    /**
     * Handle files created
     */
    onFilesCreated(event) {
        const changedFiles = [];
        for (const uri of event.files) {
            // Skip ignored paths
            if (this.shouldIgnorePath(uri.fsPath)) {
                continue;
            }
            changedFiles.push({
                path: uri.fsPath,
                changeType: types_1.FileChangeType.Added,
                linesAdded: 0,
                linesRemoved: 0
            });
        }
        if (changedFiles.length > 0) {
            const source = this.detectActiveAISource();
            this._onFileChanged.fire({ source, changedFiles, isNewFile: true });
            if (source !== types_1.CheckpointSource.User) {
                this._onAIEditDetected.fire({ source, changedFiles });
            }
        }
    }
    /**
     * Handle files deleted
     */
    onFilesDeleted(event) {
        const changedFiles = [];
        for (const uri of event.files) {
            if (this.shouldIgnorePath(uri.fsPath)) {
                continue;
            }
            // Remove from snapshots
            this.fileSnapshots.delete(uri.toString());
            changedFiles.push({
                path: uri.fsPath,
                changeType: types_1.FileChangeType.Deleted,
                linesAdded: 0,
                linesRemoved: 0
            });
        }
        if (changedFiles.length > 0) {
            const source = this.detectActiveAISource();
            this._onFileChanged.fire({ source, changedFiles });
            if (source !== types_1.CheckpointSource.User) {
                this._onAIEditDetected.fire({ source, changedFiles });
            }
        }
    }
    /**
     * Handle files renamed
     */
    onFilesRenamed(event) {
        const changedFiles = [];
        for (const { oldUri, newUri } of event.files) {
            if (this.shouldIgnorePath(newUri.fsPath)) {
                continue;
            }
            // Update snapshots
            const oldContent = this.fileSnapshots.get(oldUri.toString());
            if (oldContent) {
                this.fileSnapshots.delete(oldUri.toString());
                this.fileSnapshots.set(newUri.toString(), oldContent);
            }
            changedFiles.push({
                path: newUri.fsPath,
                changeType: types_1.FileChangeType.Renamed,
                linesAdded: 0,
                linesRemoved: 0
            });
        }
        if (changedFiles.length > 0) {
            const source = this.detectActiveAISource();
            this._onFileChanged.fire({ source, changedFiles });
            if (source !== types_1.CheckpointSource.User) {
                this._onAIEditDetected.fire({ source, changedFiles });
            }
        }
    }
    /**
     * Check if a file path should be ignored
     */
    shouldIgnorePath(fsPath) {
        const ignoredPatterns = [
            'node_modules',
            '.git',
            '.vscode-test',
            'out',
            'dist',
            '.vscodeignore',
            '.vsix',
            '.pkl',
            '.pickle',
            'package-lock.json',
            'yarn.lock',
            'pnpm-lock.yaml',
            '.serena/cache'
        ];
        if (ignoredPatterns.some(pattern => fsPath.includes(pattern))) {
            return true;
        }
        // Skip large files
        try {
            const fs = require('fs');
            const stat = fs.statSync(fsPath);
            const maxFileSize = 512 * 1024; // 512KB
            if (stat.size > maxFileSize) {
                console.log(`⏭️  AI Detector: Skipping large file (${(stat.size / 1024).toFixed(0)}KB): ${fsPath}`);
                return true;
            }
        }
        catch {
            // File might not exist
        }
        return false;
    }
    /**
     * Detect if any AI extension is currently active
     */
    detectActiveAISource() {
        for (const [extensionId, source] of Object.entries(this.AI_EXTENSIONS)) {
            const extension = vscode.extensions.getExtension(extensionId);
            if (extension?.isActive) {
                return source;
            }
        }
        return types_1.CheckpointSource.User;
    }
    /**
     * Handle extension change
     */
    onExtensionChange() {
        // Update active extensions tracking
        this.activeExtensions.clear();
        for (const extensionId of Object.keys(this.AI_EXTENSIONS)) {
            const extension = vscode.extensions.getExtension(extensionId);
            if (extension?.isActive) {
                this.activeExtensions.add(extensionId);
            }
        }
    }
    /**
     * Manually trigger checkpoint from external source
     */
    triggerManualCheckpoint(source, files) {
        const changedFiles = [];
        if (files && files.length > 0) {
            for (const filePath of files) {
                const doc = vscode.workspace.textDocuments.find(d => d.uri.fsPath === filePath);
                if (doc) {
                    const previousContent = this.fileSnapshots.get(doc.uri.toString()) || '';
                    const currentContent = doc.getText();
                    changedFiles.push({
                        path: filePath,
                        changeType: types_1.FileChangeType.Modified,
                        linesAdded: 0,
                        linesRemoved: 0,
                        previousContent,
                        currentContent
                    });
                }
            }
        }
        this._onAIEditDetected.fire({ source, changedFiles });
    }
    /**
     * Get current file snapshot
     */
    getFileSnapshot(uri) {
        return this.fileSnapshots.get(uri);
    }
    /**
     * Check if an AI extension is active
     */
    isAIExtensionActive() {
        for (const extensionId of Object.keys(this.AI_EXTENSIONS)) {
            const extension = vscode.extensions.getExtension(extensionId);
            if (extension?.isActive) {
                return true;
            }
        }
        return false;
    }
    /**
     * Get active AI extensions
     */
    getActiveAIExtensions() {
        const active = [];
        for (const extensionId of Object.keys(this.AI_EXTENSIONS)) {
            const extension = vscode.extensions.getExtension(extensionId);
            if (extension?.isActive) {
                active.push(extensionId);
            }
        }
        return active;
    }
    dispose() {
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
        }
        this.disposables.forEach(d => d.dispose());
        this._onAIEditDetected.dispose();
        this._onFileChanged.dispose();
    }
}
exports.AIDetector = AIDetector;
//# sourceMappingURL=aiDetector.js.map