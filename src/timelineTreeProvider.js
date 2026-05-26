"use strict";
/**
 * Vibe Code Guardian - Timeline Tree View
 * Game-like save slot view for checkpoints, grouped by intent-driven milestones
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
exports.TimelineItem = exports.TimelineTreeProvider = void 0;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
class TimelineTreeProvider {
    _onDidChangeTreeData = new vscode.EventEmitter();
    onDidChangeTreeData = this._onDidChangeTreeData.event;
    checkpointManager;
    viewMode = 'milestone';
    constructor(checkpointManager) {
        this.checkpointManager = checkpointManager;
        // Listen for changes
        this.checkpointManager.onCheckpointCreated(() => this.refresh());
        this.checkpointManager.onCheckpointDeleted(() => this.refresh());
        this.checkpointManager.onSessionChanged(() => this.refresh());
        this.checkpointManager.onMilestoneChanged(() => this.refresh());
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    setViewMode(mode) {
        this.viewMode = mode;
        this.refresh();
    }
    getTreeItem(element) {
        return element;
    }
    getChildren(element) {
        if (!element) {
            // Root level - show sessions or checkpoints based on view mode
            return Promise.resolve(this.getRootItems());
        }
        if (element.contextValue === 'milestone' || element.contextValue === 'milestone-active') {
            // Show checkpoints under this milestone, grouped by PromptGroup
            const milestoneId = element.milestoneId;
            return Promise.resolve(this.getMilestoneChildren(milestoneId));
        }
        if (element.contextValue === 'prompt-group') {
            // Show checkpoints under this PromptGroup
            const promptGroupId = element.promptGroupId;
            const checkpoints = this.checkpointManager.getPromptGroupCheckpoints(promptGroupId);
            return Promise.resolve(checkpoints.map(cp => this.createCheckpointItem(cp)));
        }
        if (element.contextValue === 'session') {
            // Show checkpoints in this session
            const checkpoints = this.checkpointManager.getCheckpoints()
                .filter(cp => cp.sessionId === element.sessionId);
            return Promise.resolve(checkpoints.map(cp => this.createCheckpointItem(cp)));
        }
        if (element.contextValue === 'checkpoint') {
            // Show changed files
            const checkpoint = this.checkpointManager.getCheckpoint(element.checkpointId);
            if (checkpoint && checkpoint.changedFiles.length > 0) {
                return Promise.resolve(checkpoint.changedFiles.map(f => this.createFileItem(f.path, checkpoint.id)));
            }
        }
        return Promise.resolve([]);
    }
    getRootItems() {
        const items = [];
        switch (this.viewMode) {
            case 'milestone': {
                // Show active milestone first, then completed/abandoned
                const activeMilestone = this.checkpointManager.getActiveMilestone();
                if (activeMilestone) {
                    items.push(this.createMilestoneItem(activeMilestone, true));
                }
                const otherMilestones = this.checkpointManager.getMilestones()
                    .filter(m => m.id !== activeMilestone?.id)
                    .slice(0, 10);
                otherMilestones.forEach(m => items.push(this.createMilestoneItem(m, false)));
                // Orphan checkpoints (not in any milestone)
                const orphaned = this.checkpointManager.getCheckpoints()
                    .filter(cp => !cp.milestoneId);
                if (orphaned.length > 0) {
                    const group = this.createOrphanGroup(orphaned.length);
                    items.push(group);
                }
                break;
            }
            case 'session': {
                // Show current session checkpoints at root
                const session = this.checkpointManager.getActiveSession();
                if (session) {
                    const sessionItem = this.createSessionItem(session, true);
                    items.push(sessionItem);
                }
                // Add previous sessions collapsed
                const sessions = this.checkpointManager.getSessions()
                    .filter(s => !s.isActive)
                    .slice(0, 5);
                sessions.forEach(s => items.push(this.createSessionItem(s, false)));
                break;
            }
            case 'starred': {
                const starred = this.checkpointManager.getCheckpoints()
                    .filter(cp => cp.starred);
                starred.forEach(cp => items.push(this.createCheckpointItem(cp)));
                break;
            }
            case 'all':
            default: {
                // Group by date
                const checkpoints = this.checkpointManager.getCheckpoints();
                const byDate = this.groupByDate(checkpoints);
                for (const [date, cps] of Object.entries(byDate)) {
                    items.push(this.createDateGroup(date, cps.length));
                }
                break;
            }
        }
        // Add "No checkpoints" message if empty
        if (items.length === 0) {
            const placeholder = new TimelineItem('📭 No milestones yet', 'Click to start a milestone', vscode.TreeItemCollapsibleState.None);
            placeholder.command = {
                command: 'vibeCodeGuardian.startMilestone',
                title: 'Start Milestone'
            };
            placeholder.iconPath = new vscode.ThemeIcon('add');
            items.push(placeholder);
        }
        return items;
    }
    createMilestoneItem(milestone, expanded) {
        const statusIcon = milestone.status === types_1.MilestoneStatus.Active ? '🟢' :
            milestone.status === types_1.MilestoneStatus.Completed ? '✅' : '🚫';
        const label = `${statusIcon} ${milestone.name}`;
        const cpCount = milestone.checkpointIds.length;
        const fileCount = milestone.changedFiles.length;
        const description = `${cpCount} saves · ${fileCount} files`;
        const hasCheckpoints = cpCount > 0;
        const item = new TimelineItem(label, description, hasCheckpoints ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
        item.contextValue = milestone.status === types_1.MilestoneStatus.Active ? 'milestone-active' : 'milestone';
        item.milestoneId = milestone.id;
        item.iconPath = new vscode.ThemeIcon(milestone.status === types_1.MilestoneStatus.Active ? 'target' :
            milestone.status === types_1.MilestoneStatus.Completed ? 'pass-filled' : 'circle-slash', milestone.status === types_1.MilestoneStatus.Active ? new vscode.ThemeColor('charts.green') : undefined);
        item.tooltip = this.createMilestoneTooltip(milestone);
        item.command = {
            command: 'vibeCodeGuardian.showMilestoneDetails',
            title: 'Show Milestone Details',
            arguments: [milestone.id]
        };
        return item;
    }
    /**
     * Build the children list for a Milestone node.
     * Layout:
     *   - PromptGroups with ≥2 checkpoints → collapsible group item
     *   - PromptGroups with exactly 1 checkpoint → inline checkpoint item (no extra nesting)
     *   - Checkpoints without a promptGroupId → shown directly
     */
    getMilestoneChildren(milestoneId) {
        const allCheckpoints = this.checkpointManager.getMilestoneCheckpoints(milestoneId);
        const promptGroups = this.checkpointManager.getMilestonePromptGroups(milestoneId);
        // Build a set of checkpoint IDs that are covered by multi-checkpoint groups
        const coveredByGroup = new Set();
        const multiGroups = promptGroups.filter(g => g.checkpointIds.length > 1);
        for (const g of multiGroups) {
            for (const cpId of g.checkpointIds) {
                coveredByGroup.add(cpId);
            }
        }
        const items = [];
        // Track which groups + ungrouped checkpoints have been emitted so we preserve
        // chronological order (newest first, matching getSessionCheckpoints sort order).
        const addedGroupIds = new Set();
        const allCheckpointsSorted = [...allCheckpoints].sort((a, b) => b.timestamp - a.timestamp);
        for (const cp of allCheckpointsSorted) {
            if (cp.promptGroupId) {
                const group = promptGroups.find(g => g.id === cp.promptGroupId);
                if (group && group.checkpointIds.length > 1) {
                    // Multi-checkpoint group: emit the group header once
                    if (!addedGroupIds.has(group.id)) {
                        items.push(this.createPromptGroupItem(group));
                        addedGroupIds.add(group.id);
                    }
                    // The checkpoint itself is shown when the group is expanded (via getChildren)
                    continue;
                }
            }
            // Single-checkpoint group or ungrouped: show the checkpoint directly
            items.push(this.createCheckpointItem(cp));
        }
        return items;
    }
    /** Build a tree item for a PromptGroup */
    createPromptGroupItem(group) {
        const sourceIcon = this.getSourceEmoji(group.source);
        const cpCount = group.checkpointIds.length;
        const fileCount = group.changedFiles.length;
        const timeRange = this.formatGroupTimeRange(group);
        const label = `${sourceIcon} ${group.name}`;
        const description = `${cpCount} saves · ${fileCount} files · ${timeRange}`;
        const item = new TimelineItem(label, description, vscode.TreeItemCollapsibleState.Collapsed);
        item.contextValue = 'prompt-group';
        item.promptGroupId = group.id;
        item.iconPath = new vscode.ThemeIcon('repo-forked', this.getSourceColor(group.source));
        item.tooltip = this.createPromptGroupTooltip(group);
        return item;
    }
    createPromptGroupTooltip(group) {
        const md = new vscode.MarkdownString();
        md.appendMarkdown(`### ${this.getSourceEmoji(group.source)} ${group.name}\n\n`);
        if (group.prompt) {
            md.appendMarkdown(`**Prompt:** ${group.prompt}\n\n`);
        }
        md.appendMarkdown(`**Source:** ${group.source}\n\n`);
        md.appendMarkdown(`**Started:** ${new Date(group.createdAt).toLocaleString('zh-CN')}\n\n`);
        md.appendMarkdown(`**Last update:** ${new Date(group.lastUpdatedAt).toLocaleString('zh-CN')}\n\n`);
        md.appendMarkdown(`**Checkpoints:** ${group.checkpointIds.length}\n\n`);
        if (group.changedFiles.length > 0) {
            md.appendMarkdown(`**Changed files:**\n`);
            for (const f of group.changedFiles.slice(0, 8)) {
                const name = f.path.split('/').pop();
                md.appendMarkdown(`- ${name} (+${f.linesAdded}/-${f.linesRemoved})\n`);
            }
            if (group.changedFiles.length > 8) {
                md.appendMarkdown(`- … and ${group.changedFiles.length - 8} more\n`);
            }
        }
        return md;
    }
    getSourceEmoji(source) {
        const map = {
            [types_1.CheckpointSource.Copilot]: '🤖',
            [types_1.CheckpointSource.Claude]: '🟠',
            [types_1.CheckpointSource.Cline]: '🟣',
            [types_1.CheckpointSource.OtherAI]: '✨',
            [types_1.CheckpointSource.User]: '👤',
            [types_1.CheckpointSource.AutoSave]: '⏰',
        };
        return map[source] ?? '📦';
    }
    getSourceColor(source) {
        const map = {
            [types_1.CheckpointSource.Copilot]: 'charts.blue',
            [types_1.CheckpointSource.Claude]: 'charts.orange',
            [types_1.CheckpointSource.Cline]: 'charts.purple',
            [types_1.CheckpointSource.OtherAI]: 'charts.green',
        };
        const colorId = map[source];
        return colorId ? new vscode.ThemeColor(colorId) : undefined;
    }
    formatGroupTimeRange(group) {
        const start = new Date(group.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        if (group.createdAt === group.lastUpdatedAt) {
            return start;
        }
        const end = new Date(group.lastUpdatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        return `${start} – ${end}`;
    }
    createOrphanGroup(count) {
        const item = new TimelineItem('📋 Untracked checkpoints', `${count} checkpoints without a milestone`, vscode.TreeItemCollapsibleState.Collapsed);
        item.contextValue = 'orphan-group';
        item.iconPath = new vscode.ThemeIcon('history');
        return item;
    }
    createMilestoneTooltip(milestone) {
        const md = new vscode.MarkdownString();
        md.appendMarkdown(`### 🎯 ${milestone.name}\n\n`);
        md.appendMarkdown(`**Intent (WHY):** ${milestone.intent}\n\n`);
        if (milestone.description) {
            md.appendMarkdown(`**Context:** ${milestone.description}\n\n`);
        }
        md.appendMarkdown(`**Status:** ${milestone.status}\n\n`);
        md.appendMarkdown(`**Created:** ${new Date(milestone.createdAt).toLocaleString()}\n\n`);
        if (milestone.closedAt) {
            md.appendMarkdown(`**Closed:** ${new Date(milestone.closedAt).toLocaleString()}\n\n`);
        }
        if (milestone.changedFiles.length > 0) {
            md.appendMarkdown(`**Changed Files:**\n`);
            for (const file of milestone.changedFiles.slice(0, 8)) {
                const fileName = file.path.split('/').pop();
                md.appendMarkdown(`- ${fileName}\n`);
            }
            if (milestone.changedFiles.length > 8) {
                md.appendMarkdown(`- … and ${milestone.changedFiles.length - 8} more\n`);
            }
        }
        if (milestone.gitCommitHash) {
            md.appendMarkdown(`\n**Git Commit:** \`${milestone.gitCommitHash.substring(0, 8)}\`\n`);
        }
        md.appendMarkdown(`\n---\n*Right-click to rollback, complete, or abandon*`);
        return md;
    }
    createSessionItem(session, expanded) {
        const duration = session.endTime
            ? this.formatDuration(session.endTime - session.startTime)
            : this.formatDuration(Date.now() - session.startTime);
        const status = session.isActive ? '🟢 Active' : '⚪ Ended';
        const label = `${session.name}`;
        const description = `${status} • ${session.checkpointIds.length} saves • ${duration}`;
        const item = new TimelineItem(label, description, expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
        item.contextValue = 'session';
        item.sessionId = session.id;
        item.iconPath = new vscode.ThemeIcon(session.isActive ? 'game' : 'history', session.isActive ? new vscode.ThemeColor('charts.green') : undefined);
        return item;
    }
    createCheckpointItem(checkpoint) {
        const time = new Date(checkpoint.timestamp).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit'
        });
        const filesCount = checkpoint.changedFiles.length;
        const filesLabel = filesCount > 0 ? `${filesCount} files` : 'snapshot';
        const description = `${time} • ${filesLabel}`;
        const hasFiles = checkpoint.changedFiles.length > 0;
        const item = new TimelineItem(checkpoint.name, description, hasFiles ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
        item.contextValue = checkpoint.starred ? 'checkpoint-starred' : 'checkpoint';
        item.checkpointId = checkpoint.id;
        item.iconPath = this.getCheckpointIcon(checkpoint);
        // Add tooltip
        item.tooltip = this.createTooltip(checkpoint);
        // Command to show details
        item.command = {
            command: 'vibeCodeGuardian.showCheckpointDetails',
            title: 'Show Details',
            arguments: [checkpoint.id]
        };
        return item;
    }
    createFileItem(filePath, checkpointId) {
        const fileName = filePath.split('/').pop() || filePath;
        const item = new TimelineItem(fileName, filePath, vscode.TreeItemCollapsibleState.None);
        item.contextValue = 'changed-file';
        item.checkpointId = checkpointId;
        item.resourceUri = vscode.Uri.file(filePath);
        item.iconPath = vscode.ThemeIcon.File;
        // Click to open the file directly in editor
        item.command = {
            command: 'vibeCodeGuardian.openChangedFile',
            title: 'Open File',
            arguments: [checkpointId, filePath]
        };
        return item;
    }
    createDateGroup(date, count) {
        const item = new TimelineItem(`📅 ${date}`, `${count} checkpoints`, vscode.TreeItemCollapsibleState.Collapsed);
        item.contextValue = 'date-group';
        return item;
    }
    getCheckpointIcon(checkpoint) {
        if (checkpoint.starred) {
            return new vscode.ThemeIcon('star-full', new vscode.ThemeColor('charts.yellow'));
        }
        const icons = {
            [types_1.CheckpointType.Manual]: 'save',
            [types_1.CheckpointType.AIGenerated]: 'sparkle',
            [types_1.CheckpointType.Auto]: 'sync',
            [types_1.CheckpointType.SessionStart]: 'play',
            [types_1.CheckpointType.AutoSave]: 'clock'
        };
        const colors = {
            [types_1.CheckpointSource.Copilot]: 'charts.blue',
            [types_1.CheckpointSource.Claude]: 'charts.orange',
            [types_1.CheckpointSource.Cline]: 'charts.purple'
        };
        const icon = icons[checkpoint.type] || 'circle-filled';
        const color = colors[checkpoint.source];
        return new vscode.ThemeIcon(icon, color ? new vscode.ThemeColor(color) : undefined);
    }
    createTooltip(checkpoint) {
        const md = new vscode.MarkdownString();
        md.appendMarkdown(`### ${checkpoint.name}\n\n`);
        const time = new Date(checkpoint.timestamp).toLocaleString('zh-CN');
        md.appendMarkdown(`**Time:** ${time}\n\n`);
        md.appendMarkdown(`**Type:** ${checkpoint.type}\n\n`);
        md.appendMarkdown(`**Source:** ${checkpoint.source}\n\n`);
        if (checkpoint.description) {
            md.appendMarkdown(`**Description:** ${checkpoint.description}\n\n`);
        }
        if (checkpoint.gitCommitHash) {
            md.appendMarkdown(`**Git Commit:** \`${checkpoint.gitCommitHash.substring(0, 8)}\`\n\n`);
        }
        if (checkpoint.changedFiles.length > 0) {
            md.appendMarkdown(`**Changed Files:**\n`);
            for (const file of checkpoint.changedFiles.slice(0, 5)) {
                const fileName = file.path.split('/').pop();
                md.appendMarkdown(`- ${fileName} (+${file.linesAdded}/-${file.linesRemoved})\n`);
            }
            if (checkpoint.changedFiles.length > 5) {
                md.appendMarkdown(`- ... and ${checkpoint.changedFiles.length - 5} more\n`);
            }
        }
        md.appendMarkdown(`\n---\n`);
        md.appendMarkdown(`*Click to view details, right-click for actions*`);
        return md;
    }
    groupByDate(checkpoints) {
        const groups = {};
        for (const cp of checkpoints) {
            const date = new Date(cp.timestamp).toLocaleDateString('zh-CN');
            if (!groups[date]) {
                groups[date] = [];
            }
            groups[date].push(cp);
        }
        return groups;
    }
    formatDuration(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        if (hours > 0) {
            return `${hours}h ${minutes % 60}m`;
        }
        else if (minutes > 0) {
            return `${minutes}m`;
        }
        else {
            return `${seconds}s`;
        }
    }
}
exports.TimelineTreeProvider = TimelineTreeProvider;
class TimelineItem extends vscode.TreeItem {
    label;
    description;
    collapsibleState;
    sessionId;
    checkpointId;
    milestoneId;
    promptGroupId;
    constructor(label, description, collapsibleState) {
        super(label, collapsibleState);
        this.label = label;
        this.description = description;
        this.collapsibleState = collapsibleState;
        this.description = description;
    }
}
exports.TimelineItem = TimelineItem;
//# sourceMappingURL=timelineTreeProvider.js.map