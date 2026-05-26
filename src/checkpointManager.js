"use strict";
/**
 * Vibe Code Guardian - Checkpoint Manager
 * Core logic for creating, managing, and organizing checkpoints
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
exports.CheckpointManager = void 0;
const vscode = __importStar(require("vscode"));
const crypto = __importStar(require("crypto"));
const path = __importStar(require("path"));
const types_1 = require("./types");
const languageConfig_1 = require("./languageConfig");
const milestoneManager_1 = require("./milestoneManager");
class CheckpointManager {
    context;
    gitManager;
    milestoneManager;
    storageData;
    _onCheckpointCreated = new vscode.EventEmitter();
    _onCheckpointDeleted = new vscode.EventEmitter();
    _onSessionChanged = new vscode.EventEmitter();
    _onMilestoneChanged = new vscode.EventEmitter();
    onCheckpointCreated = this._onCheckpointCreated.event;
    onCheckpointDeleted = this._onCheckpointDeleted.event;
    onSessionChanged = this._onSessionChanged.event;
    onMilestoneChanged = this._onMilestoneChanged.event;
    constructor(context, gitManager) {
        this.context = context;
        this.gitManager = gitManager;
        this.milestoneManager = new milestoneManager_1.MilestoneManager(gitManager);
        this.storageData = this.loadStorageData();
    }
    /**
     * Load storage data from workspace state
     */
    loadStorageData() {
        const data = this.context.workspaceState.get('vibeCodeGuardian.data');
        if (data && data.version === 1) {
            // Merge with DEFAULT_SETTINGS to ensure new settings fields have default values
            return {
                ...data,
                milestones: data.milestones ?? [],
                activeMilestoneId: data.activeMilestoneId,
                promptGroups: data.promptGroups ?? [],
                activePromptGroupId: data.activePromptGroupId,
                settings: { ...types_1.DEFAULT_SETTINGS, ...data.settings }
            };
        }
        return {
            version: 1,
            checkpoints: [],
            sessions: [],
            activeSessionId: undefined,
            milestones: [],
            activeMilestoneId: undefined,
            promptGroups: [],
            activePromptGroupId: undefined,
            settings: types_1.DEFAULT_SETTINGS
        };
    }
    /**
     * Save storage data to workspace state
     */
    async saveStorageData() {
        await this.context.workspaceState.update('vibeCodeGuardian.data', this.storageData);
    }
    /**
     * Generate a unique ID
     */
    generateId() {
        return crypto.randomBytes(8).toString('hex');
    }
    /**
     * Generate checkpoint name based on pattern
     */
    generateCheckpointName(type, source) {
        return (0, languageConfig_1.generateLocalizedCheckpointName)(type, source, this.storageData.settings.commitLanguage);
    }
    /**
     * Get current settings
     */
    getSettings() {
        return { ...this.storageData.settings };
    }
    /**
     * Update settings
     */
    async updateSettings(settings) {
        this.storageData.settings = { ...this.storageData.settings, ...settings };
        await this.saveStorageData();
    }
    /**
     * Get all checkpoints
     */
    getCheckpoints() {
        return [...this.storageData.checkpoints].sort((a, b) => b.timestamp - a.timestamp);
    }
    /**
     * Get checkpoint by ID
     */
    getCheckpoint(id) {
        return this.storageData.checkpoints.find(cp => cp.id === id);
    }
    /**
     * Get checkpoints for current session
     */
    getSessionCheckpoints(sessionId) {
        const sid = sessionId || this.storageData.activeSessionId;
        if (!sid) {
            return [];
        }
        return this.storageData.checkpoints
            .filter(cp => cp.sessionId === sid)
            .sort((a, b) => b.timestamp - a.timestamp);
    }
    /**
     * Create a new checkpoint
     */
    async createCheckpoint(type, source, changedFiles, options) {
        // Ensure we have an active session
        if (!this.storageData.activeSessionId) {
            await this.startSession();
        }
        const id = this.generateId();
        const name = options?.name || this.generateCheckpointName(type, source);
        // Sync with Git: Get actual changed files from Git status
        let gitCommitHash;
        let actualChangedFiles = await this.captureCheckpointSnapshots(changedFiles);
        const shouldCreateGitCheckpoint = this.storageData.settings.enableGit &&
            this.storageData.settings.trackingMode === 'full' &&
            await this.gitManager.isGitRepository();
        if (shouldCreateGitCheckpoint) {
            try {
                // Use Git's actual changed files list for accuracy
                const gitChangedFiles = await this.gitManager.getDetailedChangedFiles();
                if (gitChangedFiles.length > 0) {
                    // Convert to ChangedFile format, filtering out files that don't exist
                    actualChangedFiles = await this.syncChangedFilesWithGit(actualChangedFiles, gitChangedFiles);
                }
                // Stage and commit, filtering large files
                const commitMessage = `[Vibe Guardian] ${name}`;
                const maxFileSize = this.storageData.settings.maxFileSize;
                const commitResult = await this.gitManager.stageAndCommitAll(commitMessage, maxFileSize);
                if (commitResult.skippedLargeFiles && commitResult.skippedLargeFiles.length > 0) {
                    console.log(`⏭️  Checkpoint skipped ${commitResult.skippedLargeFiles.length} large file(s)`);
                }
                if (commitResult.success && commitResult.commitHash) {
                    gitCommitHash = commitResult.commitHash;
                    // Update changedFiles with actual committed files
                    if (commitResult.changedFiles.length > 0) {
                        actualChangedFiles = await this.convertToChangedFiles(commitResult.changedFiles, actualChangedFiles);
                    }
                }
            }
            catch (error) {
                console.warn('Failed to sync with Git:', error);
            }
        }
        // Find parent checkpoint
        const sessionCheckpoints = this.getSessionCheckpoints();
        const parentId = sessionCheckpoints.length > 0 ? sessionCheckpoints[0].id : undefined;
        // Resolve PromptGroup before constructing the checkpoint object
        let promptGroupId;
        if (type !== types_1.CheckpointType.SessionStart) {
            const group = this.resolvePromptGroup(source, this.storageData.activeSessionId, this.storageData.activeMilestoneId);
            promptGroupId = group.id;
        }
        // When the user manually creates a checkpoint, close the active AI group so the
        // next AI batch starts a fresh group rather than inheriting an old one.
        if (source === types_1.CheckpointSource.User || type === types_1.CheckpointType.Manual) {
            this.closeActivePromptGroup();
        }
        const checkpoint = {
            id,
            name,
            description: options?.description,
            timestamp: Date.now(),
            gitCommitHash,
            type,
            source,
            changedFiles: actualChangedFiles,
            sessionId: this.storageData.activeSessionId,
            parentId,
            tags: options?.tags || [],
            starred: false,
            branchName: this.getActiveSession()?.branchName,
            milestoneId: this.storageData.activeMilestoneId,
            promptGroupId,
        };
        this.storageData.checkpoints.push(checkpoint);
        // Link to active PromptGroup
        if (promptGroupId) {
            const group = this.getPromptGroup(promptGroupId);
            if (group) {
                this.linkCheckpointToPromptGroup(group, checkpoint);
            }
        }
        // Link to active milestone if one exists
        if (this.storageData.activeMilestoneId) {
            const milestone = this.getActiveMilestone();
            if (milestone) {
                this.milestoneManager.linkCheckpoint(milestone, checkpoint);
            }
        }
        // Update session
        const session = this.getActiveSession();
        if (session) {
            session.checkpointIds.push(id);
            session.totalFilesChanged += actualChangedFiles.length;
            if (source !== types_1.CheckpointSource.User && source !== types_1.CheckpointSource.AutoSave && source !== types_1.CheckpointSource.FileWatcher) {
                if (!session.aiToolsUsed.includes(source)) {
                    session.aiToolsUsed.push(source);
                }
            }
        }
        // Enforce max checkpoints limit
        await this.enforceCheckpointLimit();
        await this.saveStorageData();
        this._onCheckpointCreated.fire(checkpoint);
        // Push to remote based on push strategy
        if (gitCommitHash && this.storageData.settings.enableGit) {
            await this.handlePushStrategy(checkpoint);
        }
        // Notification is handled by the extension layer via SmartNotificationManager.
        // Do NOT call vscode.window.showInformationMessage here to avoid double-firing.
        return checkpoint;
    }
    /**
     * Handle push to remote based on push strategy
     */
    async handlePushStrategy(checkpoint) {
        const strategy = this.storageData.settings.pushStrategy;
        if (strategy === 'none') {
            return;
        }
        const shouldPush = this.shouldPushCheckpoint(checkpoint, strategy);
        if (shouldPush) {
            try {
                const result = await this.gitManager.pushToRemote();
                if (result.success) {
                    console.log(`📤 Pushed milestone checkpoint: ${checkpoint.name}`);
                }
                else if (!result.message.includes('not found')) {
                    // Only log if it's not a "remote not found" error (common for local-only repos)
                    console.warn(`Push skipped: ${result.message}`);
                }
            }
            catch (error) {
                console.warn('Push failed:', error);
            }
        }
    }
    /**
     * Determine if a checkpoint should be pushed based on strategy
     */
    shouldPushCheckpoint(checkpoint, strategy) {
        if (strategy === 'all') {
            return true;
        }
        if (strategy === 'milestone') {
            // Only push manual checkpoints and session starts (milestones)
            return checkpoint.type === types_1.CheckpointType.Manual ||
                checkpoint.type === types_1.CheckpointType.SessionStart;
        }
        return false;
    }
    /**
     * Sync changed files with Git status - ensures accuracy
     */
    async syncChangedFilesWithGit(originalFiles, gitFiles) {
        const result = [];
        // Add Git files that match original files or are new
        for (const gitFile of gitFiles) {
            const originalFile = originalFiles.find(f => f.path.endsWith(gitFile.path) || gitFile.path.endsWith(f.path));
            const resolvedPath = this.resolveWorkspacePath(gitFile.path);
            result.push({
                path: resolvedPath,
                changeType: this.mapChangeType(gitFile.changeType),
                linesAdded: originalFile?.linesAdded ?? 0,
                linesRemoved: originalFile?.linesRemoved ?? 0,
                previousContent: originalFile?.previousContent,
                currentContent: originalFile?.currentContent
            });
        }
        return result;
    }
    /**
     * Convert file paths to ChangedFile format
     */
    async convertToChangedFiles(filePaths, originalFiles = []) {
        return filePaths.map(filePath => ({
            path: this.resolveWorkspacePath(filePath),
            changeType: originalFiles.find(file => file.path.endsWith(filePath) || filePath.endsWith(file.path))?.changeType ?? types_1.FileChangeType.Modified,
            linesAdded: originalFiles.find(file => file.path.endsWith(filePath) || filePath.endsWith(file.path))?.linesAdded ?? 0,
            linesRemoved: originalFiles.find(file => file.path.endsWith(filePath) || filePath.endsWith(file.path))?.linesRemoved ?? 0,
            previousContent: originalFiles.find(file => file.path.endsWith(filePath) || filePath.endsWith(file.path))?.previousContent,
            currentContent: originalFiles.find(file => file.path.endsWith(filePath) || filePath.endsWith(file.path))?.currentContent
        }));
    }
    /**
     * Capture checkpoint snapshots so local-only tracking can restore files without Git commits
     */
    async captureCheckpointSnapshots(changedFiles) {
        const isGitRepo = this.storageData.settings.enableGit && await this.gitManager.isGitRepository();
        return Promise.all(changedFiles.map(async (file) => {
            const resolvedPath = this.resolveWorkspacePath(file.path);
            const previousContent = file.previousContent ?? await this.getPreviousFileContent(resolvedPath, file.changeType, isGitRepo);
            const currentContent = file.currentContent ?? await this.getCurrentFileContent(resolvedPath, file.changeType);
            return {
                ...file,
                path: resolvedPath,
                previousContent,
                currentContent
            };
        }));
    }
    async getCurrentFileContent(filePath, changeType) {
        if (changeType === types_1.FileChangeType.Deleted) {
            return undefined;
        }
        const openDocument = vscode.workspace.textDocuments.find(doc => doc.uri.fsPath === filePath);
        if (openDocument) {
            return openDocument.getText();
        }
        try {
            const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(filePath));
            return Buffer.from(bytes).toString('utf8');
        }
        catch {
            return undefined;
        }
    }
    async getPreviousFileContent(filePath, changeType, isGitRepo) {
        if (!isGitRepo || changeType === types_1.FileChangeType.Added) {
            return undefined;
        }
        return this.gitManager.getFileAtCommit(filePath, 'HEAD');
    }
    resolveWorkspacePath(filePath) {
        if (path.isAbsolute(filePath)) {
            return filePath;
        }
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        return workspaceFolder ? path.join(workspaceFolder, filePath) : filePath;
    }
    /**
     * Map Git change type to FileChangeType
     */
    mapChangeType(gitChangeType) {
        switch (gitChangeType) {
            case 'added': return types_1.FileChangeType.Added;
            case 'deleted': return types_1.FileChangeType.Deleted;
            case 'renamed': return types_1.FileChangeType.Modified;
            default: return types_1.FileChangeType.Modified;
        }
    }
    /**
     * Delete a checkpoint
     */
    async deleteCheckpoint(id) {
        const index = this.storageData.checkpoints.findIndex(cp => cp.id === id);
        if (index === -1) {
            return false;
        }
        const checkpoint = this.storageData.checkpoints[index];
        // Update child checkpoints to point to parent
        this.storageData.checkpoints.forEach(cp => {
            if (cp.parentId === id) {
                cp.parentId = checkpoint.parentId;
            }
        });
        // Remove from session
        const session = this.storageData.sessions.find(s => s.id === checkpoint.sessionId);
        if (session) {
            session.checkpointIds = session.checkpointIds.filter(cpId => cpId !== id);
        }
        this.storageData.checkpoints.splice(index, 1);
        await this.saveStorageData();
        this._onCheckpointDeleted.fire(id);
        return true;
    }
    /**
     * Toggle checkpoint starred status
     */
    async toggleStarred(id) {
        const checkpoint = this.getCheckpoint(id);
        if (!checkpoint) {
            return false;
        }
        checkpoint.starred = !checkpoint.starred;
        await this.saveStorageData();
        return checkpoint.starred;
    }
    /**
     * Rename checkpoint
     */
    async renameCheckpoint(id, newName) {
        const checkpoint = this.getCheckpoint(id);
        if (!checkpoint) {
            return false;
        }
        checkpoint.name = newName;
        await this.saveStorageData();
        return true;
    }
    /**
     * Enforce maximum checkpoint limit
     */
    async enforceCheckpointLimit() {
        const maxCheckpoints = this.storageData.settings.maxCheckpoints;
        if (this.storageData.checkpoints.length <= maxCheckpoints) {
            return;
        }
        // Sort by timestamp, keep starred ones
        const sortedCheckpoints = [...this.storageData.checkpoints]
            .sort((a, b) => a.timestamp - b.timestamp);
        const toDelete = [];
        for (const cp of sortedCheckpoints) {
            if (this.storageData.checkpoints.length - toDelete.length <= maxCheckpoints) {
                break;
            }
            if (!cp.starred) {
                toDelete.push(cp.id);
            }
        }
        for (const id of toDelete) {
            await this.deleteCheckpoint(id);
        }
    }
    /**
     * Validate checkpoint - check if git commit exists (files are secondary)
     * For rollback purposes, only the Git commit hash is essential
     */
    async validateCheckpoint(checkpoint) {
        const issues = [];
        let canRollback = true;
        // Check if git commit exists - this is the primary validation
        if (checkpoint.gitCommitHash) {
            const commitExists = await this.gitManager.commitExists(checkpoint.gitCommitHash);
            if (!commitExists) {
                issues.push(`Git commit ${checkpoint.gitCommitHash.substring(0, 7)} not found`);
                canRollback = false; // Cannot rollback without valid commit
            }
        }
        else {
            // No git commit - check if we have file content stored
            const hasStoredContent = checkpoint.changedFiles.some(f => f.previousContent !== undefined);
            if (!hasStoredContent) {
                issues.push('No Git commit and no stored file content');
                canRollback = false;
            }
        }
        // File accessibility is informational only - doesn't prevent rollback if we have git commit
        for (const file of checkpoint.changedFiles) {
            const fileExists = await this.checkFileAccessible(file.path, checkpoint.gitCommitHash);
            if (!fileExists) {
                issues.push(`File ${file.path} not in current state (ok for rollback)`);
            }
        }
        return {
            valid: issues.length === 0,
            issues,
            canRollback
        };
    }
    /**
     * Check if a file is accessible (exists in git or filesystem)
     */
    async checkFileAccessible(filePath, commitHash) {
        // Check filesystem first
        try {
            await vscode.workspace.fs.stat(vscode.Uri.file(filePath));
            return true;
        }
        catch {
            // File not in filesystem, check git if we have a commit
        }
        // Check in git history
        if (commitHash) {
            const content = await this.gitManager.getFileAtCommit(filePath, commitHash);
            if (content !== undefined) {
                return true;
            }
        }
        return false;
    }
    /**
     * Cleanup invalid checkpoints - remove checkpoints with missing git commits or inaccessible files
     */
    async cleanupInvalidCheckpoints() {
        const removed = [];
        const details = [];
        for (const checkpoint of [...this.storageData.checkpoints]) {
            const validation = await this.validateCheckpoint(checkpoint);
            // Only remove checkpoints that CANNOT be rolled back to
            // (missing git commit AND no stored content)
            if (!validation.canRollback) {
                details.push(`Removing "${checkpoint.name}": ${validation.issues.filter(i => !i.includes('ok for rollback')).join(', ')}`);
                await this.deleteCheckpoint(checkpoint.id);
                removed.push(checkpoint.id);
            }
            else if (!validation.valid) {
                // Log but don't remove - these can still be rolled back
                details.push(`Keeping "${checkpoint.name}" (can rollback): ${validation.issues.join(', ')}`);
            }
        }
        return {
            removed: removed.length,
            details
        };
    }
    /**
     * Sync checkpoints with Git - rebuild checkpoint list from git history
     */
    async syncWithGit() {
        let added = 0;
        let removed = 0;
        // Get git commits that look like Vibe Guardian checkpoints
        const gitCommits = await this.gitManager.getVibeGuardianCommits();
        // Create a map of existing checkpoints by git hash
        const existingByHash = new Map();
        for (const cp of this.storageData.checkpoints) {
            if (cp.gitCommitHash) {
                existingByHash.set(cp.gitCommitHash, cp);
            }
        }
        // Add missing checkpoints from git
        for (const commit of gitCommits) {
            if (!existingByHash.has(commit.hash)) {
                // Create checkpoint from git commit
                const checkpoint = {
                    id: this.generateId(),
                    name: commit.message.replace('[Vibe Guardian] ', ''),
                    timestamp: new Date(commit.date).getTime(),
                    gitCommitHash: commit.hash,
                    type: this.inferTypeFromMessage(commit.message),
                    source: this.inferSourceFromMessage(commit.message),
                    changedFiles: [],
                    sessionId: this.storageData.activeSessionId || 'synced',
                    tags: ['synced-from-git'],
                    starred: false
                };
                this.storageData.checkpoints.push(checkpoint);
                added++;
            }
        }
        // Remove checkpoints whose git commits no longer exist
        const gitHashSet = new Set(gitCommits.map(c => c.hash));
        const toRemove = [];
        for (const cp of this.storageData.checkpoints) {
            if (cp.gitCommitHash && !gitHashSet.has(cp.gitCommitHash)) {
                toRemove.push(cp.id);
            }
        }
        for (const id of toRemove) {
            await this.deleteCheckpoint(id);
            removed++;
        }
        await this.saveStorageData();
        return {
            synced: gitCommits.length,
            added,
            removed
        };
    }
    /**
     * Infer checkpoint type from commit message
     */
    inferTypeFromMessage(message) {
        if (message.includes('AutoSave') || message.includes('⏰')) {
            return types_1.CheckpointType.Auto;
        }
        if (message.includes('Manual') || message.includes('💾')) {
            return types_1.CheckpointType.Manual;
        }
        return types_1.CheckpointType.AIGenerated;
    }
    /**
     * Infer checkpoint source from commit message
     */
    inferSourceFromMessage(message) {
        if (message.includes('Copilot') || message.includes('🤖')) {
            return types_1.CheckpointSource.Copilot;
        }
        if (message.includes('Cline')) {
            return types_1.CheckpointSource.Cline;
        }
        if (message.includes('Claude')) {
            return types_1.CheckpointSource.Claude;
        }
        if (message.includes('AutoSave') || message.includes('⏰')) {
            return types_1.CheckpointSource.AutoSave;
        }
        if (message.includes('Manual') || message.includes('💾')) {
            return types_1.CheckpointSource.User;
        }
        return types_1.CheckpointSource.Unknown;
    }
    /**
     * Start a new coding session
     */
    async startSession(name) {
        // End current session if exists
        if (this.storageData.activeSessionId) {
            await this.endSession();
        }
        const id = this.generateId();
        const sessionName = name || `Session ${this.storageData.sessions.length + 1}`;
        let branchName;
        if (this.storageData.settings.createSessionBranch && await this.gitManager.isGitRepository()) {
            branchName = `vibe-session-${id.substring(0, 8)}`;
            await this.gitManager.createBranch(branchName);
        }
        const session = {
            id,
            name: sessionName,
            startTime: Date.now(),
            isActive: true,
            branchName,
            checkpointIds: [],
            totalFilesChanged: 0,
            aiToolsUsed: []
        };
        this.storageData.sessions.push(session);
        this.storageData.activeSessionId = id;
        await this.saveStorageData();
        // Create session start checkpoint
        await this.createCheckpoint(types_1.CheckpointType.SessionStart, types_1.CheckpointSource.User, [], { name: `🎮 Session Started: ${sessionName}` });
        this._onSessionChanged.fire(session);
        return session;
    }
    /**
     * End current session
     */
    async endSession() {
        const session = this.getActiveSession();
        if (!session) {
            return;
        }
        session.endTime = Date.now();
        session.isActive = false;
        this.storageData.activeSessionId = undefined;
        await this.saveStorageData();
        this._onSessionChanged.fire(undefined);
    }
    /**
     * Get active session
     */
    getActiveSession() {
        if (!this.storageData.activeSessionId) {
            return undefined;
        }
        return this.storageData.sessions.find(s => s.id === this.storageData.activeSessionId);
    }
    /**
     * Get all sessions
     */
    getSessions() {
        return [...this.storageData.sessions].sort((a, b) => b.startTime - a.startTime);
    }
    /**
     * Get statistics
     */
    getStatistics() {
        const checkpointsBySource = {
            [types_1.CheckpointSource.User]: 0,
            [types_1.CheckpointSource.Copilot]: 0,
            [types_1.CheckpointSource.Claude]: 0,
            [types_1.CheckpointSource.Cline]: 0,
            [types_1.CheckpointSource.OtherAI]: 0,
            [types_1.CheckpointSource.AutoSave]: 0,
            [types_1.CheckpointSource.FileWatcher]: 0,
            [types_1.CheckpointSource.Unknown]: 0
        };
        const checkpointsByType = {
            [types_1.CheckpointType.Auto]: 0,
            [types_1.CheckpointType.Manual]: 0,
            [types_1.CheckpointType.AIGenerated]: 0,
            [types_1.CheckpointType.SessionStart]: 0,
            [types_1.CheckpointType.AutoSave]: 0
        };
        for (const cp of this.storageData.checkpoints) {
            checkpointsBySource[cp.source]++;
            checkpointsByType[cp.type]++;
        }
        return {
            totalCheckpoints: this.storageData.checkpoints.length,
            totalSessions: this.storageData.sessions.length,
            checkpointsBySource,
            checkpointsByType
        };
    }
    // ============================================
    // PromptGroup Operations
    // Groups consecutive AI-driven checkpoints from the same prompt session
    // ============================================
    /** Time window (ms): checkpoints within this window from the same source are auto-grouped */
    PROMPT_GROUP_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
    /** Sources that qualify for automatic prompt grouping */
    isGroupableSource(source) {
        return source === types_1.CheckpointSource.Copilot ||
            source === types_1.CheckpointSource.Claude ||
            source === types_1.CheckpointSource.Cline ||
            source === types_1.CheckpointSource.OtherAI;
    }
    /** Display label for a CheckpointSource */
    getSourceLabel(source) {
        const labels = {
            [types_1.CheckpointSource.Copilot]: 'Copilot',
            [types_1.CheckpointSource.Claude]: 'Claude',
            [types_1.CheckpointSource.Cline]: 'Cline',
            [types_1.CheckpointSource.OtherAI]: 'AI',
            [types_1.CheckpointSource.User]: '用户',
            [types_1.CheckpointSource.AutoSave]: 'AutoSave',
        };
        return labels[source] ?? String(source);
    }
    /**
     * Determine whether a new checkpoint should be appended to the current active
     * PromptGroup (same source, within the time window) or a fresh group should be created.
     */
    resolvePromptGroup(source, sessionId, milestoneId) {
        if (this.isGroupableSource(source)) {
            const activeId = this.storageData.activePromptGroupId;
            if (activeId) {
                const active = this.storageData.promptGroups.find(g => g.id === activeId);
                if (active &&
                    active.source === source &&
                    (Date.now() - active.lastUpdatedAt) < this.PROMPT_GROUP_WINDOW_MS) {
                    return active; // reuse existing group
                }
            }
        }
        // Create a fresh group
        const id = this.generateId();
        const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        const group = {
            id,
            name: `${this.getSourceLabel(source)} · ${time}`,
            source,
            createdAt: Date.now(),
            lastUpdatedAt: Date.now(),
            checkpointIds: [],
            changedFiles: [],
            sessionId,
            milestoneId,
        };
        this.storageData.promptGroups.push(group);
        if (this.isGroupableSource(source)) {
            this.storageData.activePromptGroupId = id;
        }
        return group;
    }
    /**
     * Link a checkpoint to a PromptGroup and update aggregated file list.
     */
    linkCheckpointToPromptGroup(group, checkpoint) {
        if (!group.checkpointIds.includes(checkpoint.id)) {
            group.checkpointIds.push(checkpoint.id);
        }
        group.lastUpdatedAt = checkpoint.timestamp;
        // Merge changed files (deduplicate by path, keep latest)
        for (const file of checkpoint.changedFiles) {
            const existing = group.changedFiles.findIndex(f => f.path === file.path);
            if (existing === -1) {
                group.changedFiles.push({ ...file });
            }
            else {
                group.changedFiles[existing] = {
                    ...group.changedFiles[existing],
                    linesAdded: group.changedFiles[existing].linesAdded + file.linesAdded,
                    linesRemoved: group.changedFiles[existing].linesRemoved + file.linesRemoved,
                    currentContent: file.currentContent,
                };
            }
        }
    }
    /**
     * Close the active PromptGroup — called when the user manually saves/creates a
     * checkpoint or when the session ends, signalling the end of an AI prompt round.
     */
    closeActivePromptGroup() {
        this.storageData.activePromptGroupId = undefined;
    }
    /** Get all PromptGroups, newest first */
    getPromptGroups() {
        // When createdAt ties (common in tests), use insertion order (higher index = newer) as tiebreaker
        const withIndex = this.storageData.promptGroups.map((g, i) => ({ g, i }));
        withIndex.sort((a, b) => b.g.createdAt - a.g.createdAt || b.i - a.i);
        return withIndex.map(({ g }) => g);
    }
    /** Get a PromptGroup by ID */
    getPromptGroup(id) {
        return this.storageData.promptGroups.find(g => g.id === id);
    }
    /** Get the checkpoints belonging to a PromptGroup, in creation order */
    getPromptGroupCheckpoints(promptGroupId) {
        const group = this.getPromptGroup(promptGroupId);
        if (!group) {
            return [];
        }
        return this.storageData.checkpoints
            .filter(cp => group.checkpointIds.includes(cp.id))
            .sort((a, b) => a.timestamp - b.timestamp);
    }
    /** Get PromptGroups that belong to a given Milestone */
    getMilestonePromptGroups(milestoneId) {
        return this.storageData.promptGroups
            .filter(g => g.milestoneId === milestoneId)
            .sort((a, b) => b.createdAt - a.createdAt);
    }
    // ============================================
    // Milestone Operations
    // ============================================
    /**
     * Start a new milestone — all subsequent checkpoints will be linked to it
     */
    async startMilestone(name, intent, options) {
        const sessionId = this.storageData.activeSessionId;
        if (!sessionId) {
            await this.startSession();
        }
        const milestone = this.milestoneManager.createMilestone(name, intent, this.storageData.activeSessionId, options);
        this.storageData.milestones.push(milestone);
        this.storageData.activeMilestoneId = milestone.id;
        await this.saveStorageData();
        this._onMilestoneChanged.fire(milestone);
        return milestone;
    }
    /**
     * Complete the active milestone
     */
    async completeMilestone(milestoneId, options) {
        const id = milestoneId ?? this.storageData.activeMilestoneId;
        if (!id) {
            return undefined;
        }
        const milestone = this.storageData.milestones.find(m => m.id === id);
        if (!milestone || milestone.status !== types_1.MilestoneStatus.Active) {
            return undefined;
        }
        const linkedCheckpoints = this.storageData.checkpoints.filter(cp => milestone.checkpointIds.includes(cp.id));
        const result = await this.milestoneManager.completeMilestone(milestone, linkedCheckpoints, options);
        if (this.storageData.activeMilestoneId === id) {
            this.storageData.activeMilestoneId = undefined;
        }
        await this.saveStorageData();
        this._onMilestoneChanged.fire(milestone);
        return { milestone, gitCommitHash: result.gitCommitHash };
    }
    /**
     * Abandon the active milestone
     */
    async abandonMilestone(milestoneId) {
        const id = milestoneId ?? this.storageData.activeMilestoneId;
        if (!id) {
            return undefined;
        }
        const milestone = this.storageData.milestones.find(m => m.id === id);
        if (!milestone || milestone.status !== types_1.MilestoneStatus.Active) {
            return undefined;
        }
        this.milestoneManager.abandonMilestone(milestone);
        if (this.storageData.activeMilestoneId === id) {
            this.storageData.activeMilestoneId = undefined;
        }
        await this.saveStorageData();
        this._onMilestoneChanged.fire(undefined);
        return milestone;
    }
    /**
     * Get the currently active milestone
     */
    getActiveMilestone() {
        if (!this.storageData.activeMilestoneId) {
            return undefined;
        }
        return this.storageData.milestones.find(m => m.id === this.storageData.activeMilestoneId);
    }
    /**
     * Get a milestone by ID
     */
    getMilestone(id) {
        return this.storageData.milestones.find(m => m.id === id);
    }
    /**
     * Get all milestones, optionally filtered by status
     */
    getMilestones(status) {
        const milestones = [...this.storageData.milestones].sort((a, b) => b.createdAt - a.createdAt);
        if (status !== undefined) {
            return milestones.filter(m => m.status === status);
        }
        return milestones;
    }
    /**
     * Get checkpoints belonging to a specific milestone
     */
    getMilestoneCheckpoints(milestoneId) {
        const milestone = this.getMilestone(milestoneId);
        if (!milestone) {
            return [];
        }
        return this.storageData.checkpoints
            .filter(cp => milestone.checkpointIds.includes(cp.id))
            .sort((a, b) => a.timestamp - b.timestamp);
    }
    /**
     * Update milestone metadata
     */
    async updateMilestone(milestoneId, updates) {
        const milestone = this.getMilestone(milestoneId);
        if (!milestone) {
            return false;
        }
        this.milestoneManager.updateMilestone(milestone, updates);
        await this.saveStorageData();
        this._onMilestoneChanged.fire(milestone);
        return true;
    }
    /**
     * Delete a milestone (but keep its checkpoints)
     */
    async deleteMilestone(milestoneId) {
        const index = this.storageData.milestones.findIndex(m => m.id === milestoneId);
        if (index === -1) {
            return false;
        }
        // Unlink checkpoints from this milestone
        for (const cp of this.storageData.checkpoints) {
            if (cp.milestoneId === milestoneId) {
                cp.milestoneId = undefined;
            }
        }
        if (this.storageData.activeMilestoneId === milestoneId) {
            this.storageData.activeMilestoneId = undefined;
        }
        this.storageData.milestones.splice(index, 1);
        await this.saveStorageData();
        this._onMilestoneChanged.fire(undefined);
        return true;
    }
    /** Expose milestoneManager for direct event subscriptions */
    getMilestoneManager() {
        return this.milestoneManager;
    }
    /**
     * Get the pre-milestone file states so the RollbackManager can restore them.
     * Returns each file's content as it was BEFORE the first checkpoint of the milestone.
     */
    getMilestonePreState(milestoneId) {
        const milestone = this.getMilestone(milestoneId);
        if (!milestone) {
            return [];
        }
        const linked = this.getMilestoneCheckpoints(milestoneId);
        if (linked.length === 0) {
            return [];
        }
        // Earliest checkpoint recorded the "before" snapshot
        const first = linked[0];
        return first.changedFiles.map(f => ({
            path: f.path,
            previousContent: f.previousContent,
            changeType: f.changeType
        }));
    }
    /**
     * Export milestones to a human- and AI-readable intent file (.vibe/INTENT.md)
     * This file is auto-updated whenever milestones change so that AI agents always
     * have up-to-date context about WHY the code was modified.
     */
    async exportIntentFile() {
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspaceRoot) {
            return;
        }
        const milestones = this.getMilestones();
        if (milestones.length === 0) {
            return;
        }
        const lines = [
            '# Vibe Code Guardian — Intent Log',
            '',
            '> This file is auto-generated by Vibe Code Guardian.',
            '> It maps **why** each set of code changes was made.',
            '> Both developers and AI agents should read this to understand the codebase evolution.',
            ''
        ];
        const active = milestones.filter(m => m.status === types_1.MilestoneStatus.Active);
        const completed = milestones.filter(m => m.status === types_1.MilestoneStatus.Completed);
        const abandoned = milestones.filter(m => m.status === types_1.MilestoneStatus.Abandoned);
        if (active.length > 0) {
            lines.push('## 🟢 Active Work');
            lines.push('');
            for (const m of active) {
                lines.push(...this.formatMilestoneSection(m));
            }
        }
        if (completed.length > 0) {
            lines.push('## ✅ Completed');
            lines.push('');
            for (const m of completed) {
                lines.push(...this.formatMilestoneSection(m));
            }
        }
        if (abandoned.length > 0) {
            lines.push('## 🚫 Abandoned');
            lines.push('');
            for (const m of abandoned) {
                lines.push(...this.formatMilestoneSection(m));
            }
        }
        const content = lines.join('\n');
        try {
            const vibeDir = vscode.Uri.joinPath(vscode.Uri.file(workspaceRoot), '.vibe');
            await vscode.workspace.fs.createDirectory(vibeDir);
            const intentFile = vscode.Uri.joinPath(vibeDir, 'INTENT.md');
            await vscode.workspace.fs.writeFile(intentFile, Buffer.from(content, 'utf8'));
        }
        catch (error) {
            console.warn('Failed to write intent file:', error);
        }
    }
    formatMilestoneSection(m) {
        const lines = [];
        const date = new Date(m.createdAt).toISOString().split('T')[0];
        lines.push(`### ${m.name}`);
        lines.push('');
        lines.push(`**Intent (WHY):** ${m.intent}`);
        if (m.description) {
            lines.push('');
            lines.push(`**Context:** ${m.description}`);
        }
        lines.push('');
        lines.push(`- **Date:** ${date}`);
        lines.push(`- **Status:** ${m.status}`);
        if (m.gitCommitHash) {
            lines.push(`- **Commit:** \`${m.gitCommitHash}\``);
        }
        if (m.changedFiles.length > 0) {
            lines.push(`- **Files changed:**`);
            for (const f of m.changedFiles) {
                const rel = f.path.replace(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '', '').replace(/^[/\\]/, '');
                lines.push(`  - \`${rel}\``);
            }
        }
        if (m.tags.length > 0) {
            lines.push(`- **Tags:** ${m.tags.join(', ')}`);
        }
        lines.push('');
        return lines;
    }
    /**
     * Clear all data (for testing/reset)
     */
    async clearAllData() {
        this.storageData = {
            version: 1,
            checkpoints: [],
            sessions: [],
            activeSessionId: undefined,
            milestones: [],
            activeMilestoneId: undefined,
            promptGroups: [],
            activePromptGroupId: undefined,
            settings: types_1.DEFAULT_SETTINGS
        };
        await this.saveStorageData();
    }
    dispose() {
        this._onCheckpointCreated.dispose();
        this._onCheckpointDeleted.dispose();
        this._onSessionChanged.dispose();
        this._onMilestoneChanged.dispose();
        this.milestoneManager.dispose();
    }
}
exports.CheckpointManager = CheckpointManager;
//# sourceMappingURL=checkpointManager.js.map