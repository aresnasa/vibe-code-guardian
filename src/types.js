"use strict";
/**
 * Vibe Code Guardian - Type Definitions
 * Game-like checkpoint system for AI-assisted coding
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SETTINGS = exports.MilestoneStatus = exports.FileChangeType = exports.CheckpointSource = exports.CheckpointType = void 0;
var CheckpointType;
(function (CheckpointType) {
    /** Automatically created checkpoint */
    CheckpointType["Auto"] = "auto";
    /** Manually created by user */
    CheckpointType["Manual"] = "manual";
    /** Created when AI tool makes changes */
    CheckpointType["AIGenerated"] = "ai-generated";
    /** Session start checkpoint */
    CheckpointType["SessionStart"] = "session-start";
    /** Periodic auto-save */
    CheckpointType["AutoSave"] = "auto-save";
})(CheckpointType || (exports.CheckpointType = CheckpointType = {}));
var CheckpointSource;
(function (CheckpointSource) {
    /** User manually created */
    CheckpointSource["User"] = "user";
    /** GitHub Copilot */
    CheckpointSource["Copilot"] = "copilot";
    /** Anthropic Claude */
    CheckpointSource["Claude"] = "claude";
    /** Cline extension */
    CheckpointSource["Cline"] = "cline";
    /** Other AI assistant */
    CheckpointSource["OtherAI"] = "other-ai";
    /** Auto-save timer */
    CheckpointSource["AutoSave"] = "auto-save";
    /** File watcher */
    CheckpointSource["FileWatcher"] = "file-watcher";
    /** Unknown source */
    CheckpointSource["Unknown"] = "unknown";
})(CheckpointSource || (exports.CheckpointSource = CheckpointSource = {}));
var FileChangeType;
(function (FileChangeType) {
    FileChangeType["Added"] = "added";
    FileChangeType["Modified"] = "modified";
    FileChangeType["Deleted"] = "deleted";
    FileChangeType["Renamed"] = "renamed";
})(FileChangeType || (exports.FileChangeType = FileChangeType = {}));
// ============================================
// Milestone Types - Intent-driven code grouping
// ============================================
/** Milestone status lifecycle */
var MilestoneStatus;
(function (MilestoneStatus) {
    /** Currently working on this intent */
    MilestoneStatus["Active"] = "active";
    /** Intent fulfilled, changes committed */
    MilestoneStatus["Completed"] = "completed";
    /** Decided not to proceed, changes may be discarded */
    MilestoneStatus["Abandoned"] = "abandoned";
})(MilestoneStatus || (exports.MilestoneStatus = MilestoneStatus = {}));
exports.DEFAULT_SETTINGS = {
    autoCheckpointOnAI: true,
    autoCheckpointOnUserSave: true,
    minLinesForUserCheckpoint: 5,
    autoSaveInterval: 300, // 5 minutes
    maxCheckpoints: 100,
    enableGit: true,
    createSessionBranch: false,
    showNotifications: true,
    notificationLevel: 'milestone', // Only show for manual/milestone checkpoints by default
    notificationThrottle: 15000, // 15 seconds between similar notifications
    maxNotificationWindows: 3, // Maximum notification windows to show
    namingPattern: '{type}-{timestamp}',
    ignorePatterns: [
        'node_modules/**',
        '.git/**',
        '*.log',
        '.vscode-test/**',
        'out/**',
        'dist/**',
        '*.vsix',
        '*.zip',
        '*.tar.gz',
        '*.tgz',
        '*.rar',
        '*.7z',
        '*.pkl',
        '*.pickle',
        'package-lock.json',
        'yarn.lock',
        'pnpm-lock.yaml',
        '.serena/cache/**'
    ],
    maxFileSize: 512 * 1024, // 512KB
    commitLanguage: 'auto',
    pushStrategy: 'none', // Never push plugin-generated history by default
    trackingMode: 'local-only', // Keep plugin history local by default
    milestoneEnabled: true
};
//# sourceMappingURL=types.js.map