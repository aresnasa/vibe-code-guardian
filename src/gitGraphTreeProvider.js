"use strict";
/**
 * Vibe Code Guardian - Git Graph Tree Provider
 * Sidebar tree view for commit browsing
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
exports.GitGraphTreeProvider = exports.GitGraphTreeItem = void 0;
const vscode = __importStar(require("vscode"));
class GitGraphTreeItem extends vscode.TreeItem {
    commitHash;
    filePath;
    constructor(label, collapsibleState, options) {
        super(label, collapsibleState);
        if (options) {
            this.commitHash = options.commitHash;
            this.filePath = options.filePath;
            this.description = options.description;
            this.tooltip = options.tooltip;
            this.contextValue = options.contextValue;
            this.iconPath = options.iconPath;
            if (options.command) {
                this.command = options.command;
            }
        }
    }
}
exports.GitGraphTreeItem = GitGraphTreeItem;
class GitGraphTreeProvider {
    gitManager;
    _onDidChangeTreeData = new vscode.EventEmitter();
    onDidChangeTreeData = this._onDidChangeTreeData.event;
    mode = 'guardian';
    constructor(gitManager) {
        this.gitManager = gitManager;
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getMode() {
        return this.mode;
    }
    setMode(mode) {
        this.mode = mode;
        this.refresh();
    }
    getTreeItem(element) {
        return element;
    }
    async getChildren(element) {
        if (!element) {
            return this.getRootItems();
        }
        if (element.contextValue === 'graph-commit' && element.commitHash) {
            return this.getCommitFiles(element.commitHash);
        }
        return [];
    }
    async getRootItems() {
        const guardianOnly = this.mode === 'guardian';
        const commits = await this.gitManager.getGraphCommits(50, guardianOnly);
        if (commits.length === 0) {
            return [new GitGraphTreeItem(guardianOnly ? 'No Guardian checkpoints found' : 'No commits found', vscode.TreeItemCollapsibleState.None, { iconPath: new vscode.ThemeIcon('info') })];
        }
        return commits.map(commit => {
            const isGuardian = commit.message.includes('[Vibe Guardian]');
            const shortMsg = commit.message.length > 50
                ? commit.message.substring(0, 47) + '...'
                : commit.message;
            const relativeDate = this.getRelativeDate(commit.date);
            const refBadges = commit.refs
                ? commit.refs.split(',').map(r => r.trim()).filter(r => r).join(', ')
                : '';
            const tooltip = new vscode.MarkdownString();
            tooltip.appendMarkdown(`**${commit.abbreviatedHash}** ${commit.message}\n\n`);
            tooltip.appendMarkdown(`Author: ${commit.authorName}\n\n`);
            tooltip.appendMarkdown(`Date: ${new Date(commit.date).toLocaleString()}\n\n`);
            if (refBadges) {
                tooltip.appendMarkdown(`Refs: ${refBadges}\n\n`);
            }
            tooltip.appendMarkdown(`_Click to expand files, double-click to open in Git Graph_`);
            return new GitGraphTreeItem(shortMsg, vscode.TreeItemCollapsibleState.Collapsed, {
                commitHash: commit.hash,
                description: `${commit.abbreviatedHash} - ${commit.authorName} - ${relativeDate}`,
                tooltip,
                contextValue: 'graph-commit',
                iconPath: new vscode.ThemeIcon(isGuardian ? 'save' : 'git-commit', isGuardian
                    ? new vscode.ThemeColor('charts.green')
                    : new vscode.ThemeColor('charts.foreground')),
                command: {
                    command: 'vibeCodeGuardian.gitGraphCommitDetail',
                    title: 'Show in Git Graph',
                    arguments: [{ commitHash: commit.hash }]
                }
            });
        });
    }
    async getCommitFiles(commitHash) {
        const files = await this.gitManager.getCommitFileChanges(commitHash);
        if (files.length === 0) {
            return [new GitGraphTreeItem('No file changes', vscode.TreeItemCollapsibleState.None, { iconPath: new vscode.ThemeIcon('info') })];
        }
        return files.map(file => {
            const fileName = file.path.split('/').pop() || file.path;
            const dir = file.path.includes('/') ? file.path.substring(0, file.path.lastIndexOf('/')) : '';
            let statusIcon;
            let statusColor;
            switch (file.status) {
                case 'added':
                    statusIcon = 'diff-added';
                    statusColor = 'gitDecoration.addedResourceForeground';
                    break;
                case 'deleted':
                    statusIcon = 'diff-removed';
                    statusColor = 'gitDecoration.deletedResourceForeground';
                    break;
                case 'renamed':
                    statusIcon = 'diff-renamed';
                    statusColor = 'gitDecoration.renamedResourceForeground';
                    break;
                default:
                    statusIcon = 'diff-modified';
                    statusColor = 'gitDecoration.modifiedResourceForeground';
                    break;
            }
            const stats = file.binary
                ? 'binary'
                : `+${file.insertions} -${file.deletions}`;
            return new GitGraphTreeItem(fileName, vscode.TreeItemCollapsibleState.None, {
                commitHash,
                filePath: file.path,
                description: `${dir ? dir + '/' : ''}  ${stats}`,
                contextValue: 'graph-file',
                iconPath: new vscode.ThemeIcon(statusIcon, new vscode.ThemeColor(statusColor)),
                command: {
                    command: 'vibeCodeGuardian.showGitGraphFileDiff',
                    title: 'Show Diff',
                    arguments: [commitHash, file.path]
                }
            });
        });
    }
    getRelativeDate(dateStr) {
        const now = Date.now();
        const date = new Date(dateStr).getTime();
        const diff = now - date;
        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        if (seconds < 60) {
            return 'just now';
        }
        if (minutes < 60) {
            return `${minutes}m ago`;
        }
        if (hours < 24) {
            return `${hours}h ago`;
        }
        if (days < 30) {
            return `${days}d ago`;
        }
        return new Date(dateStr).toLocaleDateString();
    }
}
exports.GitGraphTreeProvider = GitGraphTreeProvider;
//# sourceMappingURL=gitGraphTreeProvider.js.map