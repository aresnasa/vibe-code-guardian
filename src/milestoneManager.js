"use strict";
/**
 * Vibe Code Guardian - Milestone Manager
 * Groups code changes by developer intent so that both humans and AI agents
 * can understand WHY a set of changes was made.
 *
 * Flow:
 *   1. Developer (or AI) starts a milestone with a name + intent description
 *   2. All checkpoints created while a milestone is active are linked to it
 *   3. When the work is done the developer completes the milestone, which:
 *      - Aggregates changed files from all linked checkpoints
 *      - (optionally) Creates a single Git commit with the intent as message
 *      - Marks the milestone as completed
 *   4. Milestones can also be abandoned (reverts all linked checkpoints)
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
exports.MilestoneManager = void 0;
const vscode = __importStar(require("vscode"));
const crypto = __importStar(require("crypto"));
const types_1 = require("./types");
class MilestoneManager {
    _onMilestoneCreated = new vscode.EventEmitter();
    _onMilestoneCompleted = new vscode.EventEmitter();
    _onMilestoneAbandoned = new vscode.EventEmitter();
    _onMilestoneChanged = new vscode.EventEmitter();
    onMilestoneCreated = this._onMilestoneCreated.event;
    onMilestoneCompleted = this._onMilestoneCompleted.event;
    onMilestoneAbandoned = this._onMilestoneAbandoned.event;
    onMilestoneChanged = this._onMilestoneChanged.event;
    gitManager;
    constructor(gitManager) {
        this.gitManager = gitManager;
    }
    // ------------------------------------------------------------------
    // Storage helpers (delegate to the calling CheckpointManager)
    // ------------------------------------------------------------------
    /**
     * Create a new milestone
     */
    createMilestone(name, intent, sessionId, options) {
        const milestone = {
            id: crypto.randomBytes(8).toString('hex'),
            name,
            intent,
            description: options?.description,
            createdAt: Date.now(),
            status: types_1.MilestoneStatus.Active,
            checkpointIds: [],
            changedFiles: [],
            source: options?.source ?? types_1.CheckpointSource.User,
            sessionId,
            tags: options?.tags ?? [],
            parentMilestoneId: options?.parentMilestoneId
        };
        this._onMilestoneCreated.fire(milestone);
        return milestone;
    }
    /**
     * Link a checkpoint to a milestone
     */
    linkCheckpoint(milestone, checkpoint) {
        if (!milestone.checkpointIds.includes(checkpoint.id)) {
            milestone.checkpointIds.push(checkpoint.id);
        }
        // Merge changed files without duplicates
        this.mergeChangedFiles(milestone, checkpoint.changedFiles);
        this._onMilestoneChanged.fire(milestone);
    }
    /**
     * Complete a milestone — optionally create a squashed Git commit
     */
    async completeMilestone(milestone, linkedCheckpoints, options) {
        milestone.status = types_1.MilestoneStatus.Completed;
        milestone.closedAt = Date.now();
        // Aggregate all changed files from linked checkpoints
        milestone.changedFiles = this.aggregateChangedFiles(linkedCheckpoints);
        let gitCommitHash;
        if (options?.createGitCommit && await this.gitManager.isGitRepository()) {
            const message = options.commitMessage ??
                `[Milestone] ${milestone.name}\n\nIntent: ${milestone.intent}`;
            const result = await this.gitManager.stageAndCommitAll(message);
            if (result.success && result.commitHash) {
                gitCommitHash = result.commitHash;
                milestone.gitCommitHash = gitCommitHash;
            }
        }
        this._onMilestoneCompleted.fire(milestone);
        return { gitCommitHash };
    }
    /**
     * Abandon a milestone — mark it but do NOT delete the linked checkpoints
     * (the user can rollback individually if they want)
     */
    abandonMilestone(milestone) {
        milestone.status = types_1.MilestoneStatus.Abandoned;
        milestone.closedAt = Date.now();
        this._onMilestoneAbandoned.fire(milestone);
    }
    /**
     * Update milestone metadata
     */
    updateMilestone(milestone, updates) {
        if (updates.name !== undefined) {
            milestone.name = updates.name;
        }
        if (updates.intent !== undefined) {
            milestone.intent = updates.intent;
        }
        if (updates.description !== undefined) {
            milestone.description = updates.description;
        }
        if (updates.tags !== undefined) {
            milestone.tags = updates.tags;
        }
        this._onMilestoneChanged.fire(milestone);
    }
    // ------------------------------------------------------------------
    // Internal helpers
    // ------------------------------------------------------------------
    /**
     * Aggregate changed files from checkpoint list, deduplicating by path
     * and preferring the latest version
     */
    aggregateChangedFiles(checkpoints) {
        const fileMap = new Map();
        // Process checkpoints in chronological order
        const sorted = [...checkpoints].sort((a, b) => a.timestamp - b.timestamp);
        for (const cp of sorted) {
            for (const file of cp.changedFiles) {
                const existing = fileMap.get(file.path);
                if (existing) {
                    // Accumulate line counts, keep latest content
                    existing.linesAdded += file.linesAdded;
                    existing.linesRemoved += file.linesRemoved;
                    if (file.currentContent !== undefined) {
                        existing.currentContent = file.currentContent;
                    }
                    // If file was added then later deleted, mark as deleted
                    if (file.changeType === types_1.FileChangeType.Deleted) {
                        existing.changeType = types_1.FileChangeType.Deleted;
                    }
                }
                else {
                    fileMap.set(file.path, { ...file });
                }
            }
        }
        return Array.from(fileMap.values());
    }
    /**
     * Merge changed files into milestone without duplicates
     */
    mergeChangedFiles(milestone, files) {
        for (const file of files) {
            const existing = milestone.changedFiles.find(f => f.path === file.path);
            if (existing) {
                existing.linesAdded += file.linesAdded;
                existing.linesRemoved += file.linesRemoved;
                if (file.currentContent !== undefined) {
                    existing.currentContent = file.currentContent;
                }
            }
            else {
                milestone.changedFiles.push({ ...file });
            }
        }
    }
    dispose() {
        this._onMilestoneCreated.dispose();
        this._onMilestoneCompleted.dispose();
        this._onMilestoneAbandoned.dispose();
        this._onMilestoneChanged.dispose();
    }
}
exports.MilestoneManager = MilestoneManager;
//# sourceMappingURL=milestoneManager.js.map