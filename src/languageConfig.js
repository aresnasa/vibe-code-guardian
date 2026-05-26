"use strict";
/**
 * Language configuration for commit messages
 * Supports English and Chinese with auto-detection from VS Code locale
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
exports.detectVSCodeLanguage = detectVSCodeLanguage;
exports.getEffectiveLanguage = getEffectiveLanguage;
exports.getLanguageStrings = getLanguageStrings;
exports.generateLocalizedCheckpointName = generateLocalizedCheckpointName;
exports.getLanguageDisplayName = getLanguageDisplayName;
exports.getNextLanguage = getNextLanguage;
exports.getNotificationLevelDisplayName = getNotificationLevelDisplayName;
exports.getNextNotificationLevel = getNextNotificationLevel;
exports.getPushStrategyDisplayName = getPushStrategyDisplayName;
exports.getNextPushStrategy = getNextPushStrategy;
exports.getTrackingModeDisplayName = getTrackingModeDisplayName;
exports.getNextTrackingMode = getNextTrackingMode;
const vscode = __importStar(require("vscode"));
const types_1 = require("./types");
/** English language strings */
const EN_STRINGS = {
    typeEmoji: {
        [types_1.CheckpointType.Auto]: '🔄',
        [types_1.CheckpointType.Manual]: '💾',
        [types_1.CheckpointType.AIGenerated]: '🤖',
        [types_1.CheckpointType.SessionStart]: '🎮',
        [types_1.CheckpointType.AutoSave]: '⏰'
    },
    typeLabel: {
        [types_1.CheckpointType.Auto]: 'Auto',
        [types_1.CheckpointType.Manual]: 'Manual',
        [types_1.CheckpointType.AIGenerated]: 'AI',
        [types_1.CheckpointType.SessionStart]: 'Session Start',
        [types_1.CheckpointType.AutoSave]: 'AutoSave'
    },
    sourceLabel: {
        [types_1.CheckpointSource.User]: 'Manual',
        [types_1.CheckpointSource.Copilot]: 'Copilot',
        [types_1.CheckpointSource.Claude]: 'Claude',
        [types_1.CheckpointSource.Cline]: 'Cline',
        [types_1.CheckpointSource.OtherAI]: 'AI',
        [types_1.CheckpointSource.AutoSave]: 'AutoSave',
        [types_1.CheckpointSource.FileWatcher]: 'Watcher',
        [types_1.CheckpointSource.Unknown]: 'Unknown'
    },
    commitPrefix: '[Vibe Guardian]',
    sessionStart: 'Session Start',
    quickSave: 'Quick Save',
    autoSave: 'Auto Save',
    manualCheckpoint: 'Manual Checkpoint',
    aiCheckpoint: 'AI Checkpoint'
};
/** Chinese language strings */
const ZH_STRINGS = {
    typeEmoji: {
        [types_1.CheckpointType.Auto]: '🔄',
        [types_1.CheckpointType.Manual]: '💾',
        [types_1.CheckpointType.AIGenerated]: '🤖',
        [types_1.CheckpointType.SessionStart]: '🎮',
        [types_1.CheckpointType.AutoSave]: '⏰'
    },
    typeLabel: {
        [types_1.CheckpointType.Auto]: '自动',
        [types_1.CheckpointType.Manual]: '手动',
        [types_1.CheckpointType.AIGenerated]: 'AI',
        [types_1.CheckpointType.SessionStart]: '会话开始',
        [types_1.CheckpointType.AutoSave]: '自动保存'
    },
    sourceLabel: {
        [types_1.CheckpointSource.User]: '手动',
        [types_1.CheckpointSource.Copilot]: 'Copilot',
        [types_1.CheckpointSource.Claude]: 'Claude',
        [types_1.CheckpointSource.Cline]: 'Cline',
        [types_1.CheckpointSource.OtherAI]: 'AI',
        [types_1.CheckpointSource.AutoSave]: '自动保存',
        [types_1.CheckpointSource.FileWatcher]: '监视器',
        [types_1.CheckpointSource.Unknown]: '未知'
    },
    commitPrefix: '[Vibe Guardian]',
    sessionStart: '会话开始',
    quickSave: '快速保存',
    autoSave: '自动保存',
    manualCheckpoint: '手动存档',
    aiCheckpoint: 'AI 存档'
};
/**
 * Detects VS Code's current display language
 * @returns 'zh' if Chinese, 'en' otherwise
 */
function detectVSCodeLanguage() {
    const locale = vscode.env.language;
    // Check for Chinese locales: zh-CN, zh-TW, zh-HK, etc.
    if (locale.startsWith('zh')) {
        return 'zh';
    }
    return 'en';
}
/**
 * Gets the effective language based on settings
 * @param commitLanguage The configured language setting
 * @returns The resolved language ('en' or 'zh')
 */
function getEffectiveLanguage(commitLanguage) {
    if (commitLanguage === 'auto') {
        return detectVSCodeLanguage();
    }
    return commitLanguage;
}
/**
 * Gets language strings based on the language setting
 * @param commitLanguage The configured language setting
 * @returns Language strings object
 */
function getLanguageStrings(commitLanguage) {
    const effectiveLang = getEffectiveLanguage(commitLanguage);
    return effectiveLang === 'zh' ? ZH_STRINGS : EN_STRINGS;
}
/**
 * Generates a checkpoint name using the appropriate language
 * @param type Checkpoint type
 * @param source Checkpoint source
 * @param commitLanguage Language setting
 * @returns Formatted checkpoint name
 */
function generateLocalizedCheckpointName(type, source, commitLanguage) {
    const strings = getLanguageStrings(commitLanguage);
    const effectiveLang = getEffectiveLanguage(commitLanguage);
    const now = new Date();
    const timestamp = now.toLocaleString(effectiveLang === 'zh' ? 'zh-CN' : 'en-US', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    }).replace(/\//g, '-');
    return `${strings.typeEmoji[type]} ${strings.sourceLabel[source]} @ ${timestamp}`;
}
/**
 * Gets the display name for the current language setting
 * @param commitLanguage The language setting
 * @returns Display name with icon
 */
function getLanguageDisplayName(commitLanguage) {
    switch (commitLanguage) {
        case 'zh':
            return '🇨🇳 中文';
        case 'en':
            return '🇺🇸 English';
        case 'auto':
            const detected = detectVSCodeLanguage();
            return detected === 'zh' ? '🔄 自动 (中文)' : '🔄 Auto (English)';
        default:
            // Handle undefined or invalid values by defaulting to 'auto'
            const defaultDetected = detectVSCodeLanguage();
            return defaultDetected === 'zh' ? '🔄 自动 (中文)' : '🔄 Auto (English)';
    }
}
/**
 * Gets the next language in the cycle: auto -> en -> zh -> auto
 * @param current Current language setting
 * @returns Next language setting
 */
function getNextLanguage(current) {
    switch (current) {
        case 'auto':
            return 'en';
        case 'en':
            return 'zh';
        case 'zh':
            return 'auto';
        default:
            // Handle undefined or invalid values by defaulting to 'auto' -> 'en'
            return 'en';
    }
}
/**
 * Gets the display name for the notification level
 * @param level Notification level
 * @returns Display name with icon
 */
function getNotificationLevelDisplayName(level) {
    switch (level) {
        case 'all':
            return '🔔 All';
        case 'milestone':
            return '🔕 Milestone Only';
        case 'none':
            return '🔇 Silent';
    }
}
/**
 * Gets the next notification level in the cycle: milestone -> all -> none -> milestone
 * @param current Current notification level
 * @returns Next notification level
 */
function getNextNotificationLevel(current) {
    switch (current) {
        case 'milestone':
            return 'all';
        case 'all':
            return 'none';
        case 'none':
            return 'milestone';
    }
}
/**
 * Gets the display name for push strategy
 * @param strategy Push strategy
 * @returns Display name with icon
 */
function getPushStrategyDisplayName(strategy) {
    switch (strategy) {
        case 'all':
            return '📤 Push All';
        case 'milestone':
            return '🎯 Milestone Only';
        case 'none':
            return '🚫 No Push';
    }
}
/**
 * Gets the next push strategy in the cycle: milestone -> all -> none -> milestone
 * @param current Current push strategy
 * @returns Next push strategy
 */
function getNextPushStrategy(current) {
    switch (current) {
        case 'milestone':
            return 'all';
        case 'all':
            return 'none';
        case 'none':
            return 'milestone';
    }
}
/**
 * Gets the display name for tracking mode
 * @param mode Tracking mode
 * @returns Display name with icon
 */
function getTrackingModeDisplayName(mode) {
    switch (mode) {
        case 'full':
            return '$(git-commit) Full Tracking';
        case 'local-only':
            return '$(archive) Local Backup';
    }
}
/**
 * Gets the next tracking mode in the cycle: full -> local-only -> full
 * @param current Current tracking mode
 * @returns Next tracking mode
 */
function getNextTrackingMode(current) {
    switch (current) {
        case 'full':
            return 'local-only';
        case 'local-only':
            return 'full';
    }
}
//# sourceMappingURL=languageConfig.js.map