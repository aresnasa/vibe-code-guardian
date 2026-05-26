"use strict";
/**
 * Vibe Code Guardian - Git Manager
 * Handle Git operations for checkpoint versioning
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
exports.GitManager = void 0;
const vscode = __importStar(require("vscode"));
const simple_git_1 = require("simple-git");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const child_process_1 = require("child_process");
const types_1 = require("./types");
class GitManager {
    git = null;
    workspaceRoot;
    _gitInstalled = false;
    _gitVersion;
    constructor() {
        this.checkGitInstallation();
        this.initializeGit();
    }
    /**
     * Check if Git is installed on the system
     */
    checkGitInstallation() {
        try {
            const version = (0, child_process_1.execSync)('git --version', { encoding: 'utf8' });
            this._gitInstalled = true;
            this._gitVersion = version.trim().replace('git version ', '');
            console.log(`Git detected: ${this._gitVersion}`);
            return true;
        }
        catch {
            this._gitInstalled = false;
            this._gitVersion = undefined;
            console.warn('Git is not installed or not in PATH');
            return false;
        }
    }
    /**
     * Check if Git is installed
     */
    isGitInstalled() {
        return this._gitInstalled;
    }
    /**
     * Get Git version
     */
    getGitVersion() {
        return this._gitVersion;
    }
    /**
     * Show Git installation instructions based on OS
     */
    async showGitInstallInstructions() {
        const platform = process.platform;
        let instructions = '';
        let installCommand = '';
        switch (platform) {
            case 'darwin':
                instructions = 'Install Git on macOS using Homebrew or Xcode Command Line Tools';
                installCommand = 'brew install git';
                break;
            case 'win32':
                instructions = 'Download and install Git for Windows from https://git-scm.com/download/win';
                installCommand = 'winget install Git.Git';
                break;
            case 'linux':
                instructions = 'Install Git using your package manager';
                installCommand = 'sudo apt install git  # or: sudo yum install git';
                break;
            default:
                instructions = 'Please install Git from https://git-scm.com/';
        }
        const selection = await vscode.window.showErrorMessage(`Git is not installed. ${instructions}`, 'Copy Install Command', 'Open Git Website', 'Check Again');
        if (selection === 'Copy Install Command') {
            await vscode.env.clipboard.writeText(installCommand);
            vscode.window.showInformationMessage(`Copied to clipboard: ${installCommand}`);
        }
        else if (selection === 'Open Git Website') {
            vscode.env.openExternal(vscode.Uri.parse('https://git-scm.com/downloads'));
        }
        else if (selection === 'Check Again') {
            if (this.checkGitInstallation()) {
                vscode.window.showInformationMessage(`Git detected: version ${this._gitVersion}`);
                this.initializeGit();
            }
            else {
                vscode.window.showErrorMessage('Git is still not detected. Please install it and restart VS Code.');
            }
        }
    }
    /**
     * Detect project type from workspace files
     */
    async detectProjectType() {
        const info = {
            type: 'unknown',
            name: 'Unknown Project',
            hasGit: false,
            hasGitignore: false
        };
        if (!this.workspaceRoot) {
            return info;
        }
        // Check if Git repo exists
        info.hasGit = fs.existsSync(path.join(this.workspaceRoot, '.git'));
        info.hasGitignore = fs.existsSync(path.join(this.workspaceRoot, '.gitignore'));
        // Detect project type based on config files
        const files = fs.readdirSync(this.workspaceRoot);
        // Node.js / JavaScript / TypeScript
        if (files.includes('package.json')) {
            info.type = 'nodejs';
            try {
                const pkg = JSON.parse(fs.readFileSync(path.join(this.workspaceRoot, 'package.json'), 'utf8'));
                info.name = pkg.name || 'Node.js Project';
                // Detect framework
                const deps = { ...pkg.dependencies, ...pkg.devDependencies };
                if (deps['next']) {
                    info.framework = 'Next.js';
                }
                else if (deps['react']) {
                    info.framework = 'React';
                }
                else if (deps['vue']) {
                    info.framework = 'Vue';
                }
                else if (deps['@angular/core']) {
                    info.framework = 'Angular';
                }
                else if (deps['express']) {
                    info.framework = 'Express';
                }
                else if (deps['vscode']) {
                    info.framework = 'VS Code Extension';
                }
                // Detect package manager
                if (files.includes('pnpm-lock.yaml')) {
                    info.packageManager = 'pnpm';
                }
                else if (files.includes('yarn.lock')) {
                    info.packageManager = 'yarn';
                }
                else if (files.includes('package-lock.json')) {
                    info.packageManager = 'npm';
                }
            }
            catch {
                info.name = 'Node.js Project';
            }
        }
        // Python
        else if (files.includes('requirements.txt') || files.includes('setup.py') ||
            files.includes('pyproject.toml') || files.includes('Pipfile')) {
            info.type = 'python';
            info.name = path.basename(this.workspaceRoot);
            if (files.includes('pyproject.toml')) {
                info.packageManager = 'poetry';
            }
            else if (files.includes('Pipfile')) {
                info.packageManager = 'pipenv';
            }
            else {
                info.packageManager = 'pip';
            }
        }
        // Go
        else if (files.includes('go.mod')) {
            info.type = 'go';
            try {
                const goMod = fs.readFileSync(path.join(this.workspaceRoot, 'go.mod'), 'utf8');
                const match = goMod.match(/module\s+(.+)/);
                info.name = match ? match[1] : path.basename(this.workspaceRoot);
            }
            catch {
                info.name = path.basename(this.workspaceRoot);
            }
        }
        // Rust
        else if (files.includes('Cargo.toml')) {
            info.type = 'rust';
            info.packageManager = 'cargo';
            try {
                const cargo = fs.readFileSync(path.join(this.workspaceRoot, 'Cargo.toml'), 'utf8');
                const match = cargo.match(/name\s*=\s*"([^"]+)"/);
                info.name = match ? match[1] : path.basename(this.workspaceRoot);
            }
            catch {
                info.name = path.basename(this.workspaceRoot);
            }
        }
        // Java
        else if (files.includes('pom.xml') || files.includes('build.gradle') || files.includes('build.gradle.kts')) {
            info.type = 'java';
            info.packageManager = files.includes('pom.xml') ? 'maven' : 'gradle';
            info.name = path.basename(this.workspaceRoot);
        }
        // .NET
        else if (files.some(f => f.endsWith('.csproj') || f.endsWith('.sln'))) {
            info.type = 'dotnet';
            info.packageManager = 'nuget';
            info.name = path.basename(this.workspaceRoot);
        }
        // Ruby
        else if (files.includes('Gemfile')) {
            info.type = 'ruby';
            info.packageManager = 'bundler';
            info.name = path.basename(this.workspaceRoot);
        }
        // PHP
        else if (files.includes('composer.json')) {
            info.type = 'php';
            info.packageManager = 'composer';
            info.name = path.basename(this.workspaceRoot);
        }
        else {
            info.name = path.basename(this.workspaceRoot);
        }
        return info;
    }
    /**
     * Initialize Git repository with smart defaults
     */
    async initializeRepository() {
        if (!this._gitInstalled) {
            await this.showGitInstallInstructions();
            return false;
        }
        if (!this.workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return false;
        }
        // Check if already a Git repo
        if (fs.existsSync(path.join(this.workspaceRoot, '.git'))) {
            vscode.window.showInformationMessage('This folder is already a Git repository');
            return true;
        }
        const projectInfo = await this.detectProjectType();
        // Ask user for confirmation
        const result = await vscode.window.showInformationMessage(`Initialize Git repository for ${projectInfo.name}?`, {
            modal: true,
            detail: `Project type: ${projectInfo.type}${projectInfo.framework ? ` (${projectInfo.framework})` : ''}\n` +
                `This will create a .git folder and a comprehensive .gitignore file.`
        }, 'Initialize', 'Cancel');
        if (result === 'Cancel' || !result) {
            return false;
        }
        try {
            // Initialize git
            this.git = (0, simple_git_1.simpleGit)(this.workspaceRoot);
            await this.git.init();
            // Always create .gitignore automatically
            await this.createGitignore(projectInfo.type);
            // Create initial commit
            await this.git.add('.');
            await this.git.commit('🎮 Initial commit by Vibe Code Guardian');
            vscode.window.showInformationMessage(`✅ Git repository initialized for ${projectInfo.name}!`);
            return true;
        }
        catch (error) {
            console.error('Failed to initialize Git:', error);
            vscode.window.showErrorMessage(`Failed to initialize Git: ${error}`);
            return false;
        }
    }
    /**
     * Create .gitignore based on project type
     */
    async createGitignore(projectType) {
        if (!this.workspaceRoot) {
            return;
        }
        const gitignorePath = path.join(this.workspaceRoot, '.gitignore');
        // Don't overwrite existing
        if (fs.existsSync(gitignorePath)) {
            return;
        }
        // Common ignore patterns for all project types
        const commonIgnore = `# Logs
*.log
logs/
*.log.*
log/
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*
.pnpm-debug.log

# Cache and temporary files
.cache/
*.tmp
*.temp
tmp/
temp/
.DS_Store
Thumbs.db
desktop.ini

# IDE and Editor
.vscode/
!.vscode/settings.json
!.vscode/tasks.json
!.vscode/launch.json
!.vscode/extensions.json
.idea/
*.swp
*.swo
*~
.project
.classpath
.c9/
*.sublime-workspace
.netbeans/

# OS specific
.DS_Store
.DS_Store?
._*
.Spotlight-V100
.Trashes
ehthumbs.db
Thumbs.db

# Testing and Coverage
coverage/
.nyc_output/
.pytest_cache/
.coverage
htmlcov/
*.lcov
.tested

# Playwright
playwright-session/
.pw-cache/
test-results/
blob-report/
playwright/.cache/

# Node.js specific patterns
dist/
out/
build/
`;
        let content = commonIgnore;
        switch (projectType) {
            case 'nodejs':
                content += `# Dependencies
node_modules/
npm-list.json
package-lock.json
yarn.lock
pnpm-lock.yaml

# Build outputs
*.js.map
*.ts.map

# Environment
.env
.env.local
.env.*.local

# Testing
.mocha_output
.jest_cache
`;
                break;
            case 'python':
                content += `# Byte-compiled / optimized / DLL files
__pycache__/
*.py[cod]
*$py.class
*.so

# Virtual environments
venv/
env/
.venv/
ENV/
env.bak/
venv.bak/
.env
.venv

# Distribution / packaging
dist/
build/
*.egg-info/
*.egg
*.whl

# Testing
.pytest_cache/
.tox/
.coverage
htmlcov/
.hypothesis/

# Jupyter Notebook
.ipynb_checkpoints/
*.ipynb

# PyCharm
.idea/

# mypy
.mypy_cache/
.dmypy.json
dmypy.json

# Compiler outputs
*.pyc
`;
                break;
            case 'go':
                content += `# Go binaries for different platforms
/bin/
/dist/
*.exe
*.exe~
*.dll
*.so
*.so.*
*.dylib

# Test binary
*.test

# Output from go coverage
*.out
*.prof

# Dependency directories
vendor/
go.sum

# IDE specific Go settings
.idea/

# vscode Go settings
.vscode/

# Go work files
go.work
go.work.sum

# Generated code
*.pb.go
`;
                break;
            case 'rust':
                content += `# Generated by Cargo
/target/
Cargo.lock
*.rlib

# IDE
.idea/
.vscode/

# Rust test outputs
*.profraw
*.profdata

# Generated docs
/target/doc
`;
                break;
            case 'java':
                content += `# Compiled class files
*.class

# Log Files
log/
logs/

# gradle files
.gradle/
build/
out/

# Maven
target/
pom.xml.tag
pom.xml.releaseBackup
pom.xml.versionsBackup
pom.xml.next
release.properties

# IntelliJ
.idea/
*.iml
*.iws
*.ipr
.classpath
.project
.settings/

# NetBeans
nbproject/private/
build/
nbbuild/
dist/
nbdist/
.nb-gradle/

# VS Code
.vscode/
`;
                break;
            case 'dotnet':
                content += `# Build Results
[Dd]ebug/
[Dd]ebugPublic/
[Rr]elease/
[Rr]eleases/
x64/
x86/
[Ww][Ii][Nn]32/
[Aa][Rr][Mm]/
[Aa][Rr][Mm]64/

# Visual Studio cache/options
.vs/
.vscode/

# Visual Studio Code cache
.vscode/

# User-specific files
*.rsuser
*.suo
*.user
*.userosscache
*.sln.docstates

# NuGet
*.nupkg
*.snupkg
packages/
.nuget/

# Test Results
TestResults/
`;
                break;
            case 'ruby':
                content += `# Gem
Gemfile.lock
*.gem
.gem/

# Rails
log/
tmp/
db/*.sqlite3
db/*.sqlite3-journal
vendor/bundle/

# IDE
.idea/
.vscode/

# RVM/rbenv
.rvmrc
.ruby-version
`;
                break;
            case 'php':
                content += `# Composer
vendor/
composer.lock

# PHP
.php_cs.cache

# IDE
.idea/
.vscode/

# Laravel
.env
.env.local
storage/
bootstrap/cache/

# Symfony
var/
public/bundles/
`;
                break;
            default:
                // Generic fallback with comprehensive patterns already included
                break;
        }
        fs.writeFileSync(gitignorePath, content, 'utf8');
        console.log(`Created comprehensive .gitignore for ${projectType} project`);
    }
    /**
     * Initialize Git instance for the workspace
     */
    initializeGit() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (workspaceFolders && workspaceFolders.length > 0) {
            this.workspaceRoot = workspaceFolders[0].uri.fsPath;
            this.git = (0, simple_git_1.simpleGit)(this.workspaceRoot);
        }
    }
    /**
     * Find the Git root directory for a given file path
     * This walks up the directory tree to find the .git folder
     */
    findGitRoot(filePath) {
        let currentDir = path.dirname(filePath);
        while (currentDir !== path.dirname(currentDir)) { // Stop at filesystem root
            const gitDir = path.join(currentDir, '.git');
            if (fs.existsSync(gitDir)) {
                return currentDir;
            }
            currentDir = path.dirname(currentDir);
        }
        return undefined;
    }
    /**
     * Get a Git instance for a specific file, ensuring we use the correct repository
     */
    getGitForFile(filePath) {
        const gitRoot = this.findGitRoot(filePath);
        if (gitRoot) {
            return (0, simple_git_1.simpleGit)(gitRoot);
        }
        return this.git;
    }
    /**
     * Re-initialize Git for the current active workspace folder
     * Call this when the active editor changes to a different workspace
     */
    reinitializeForActiveEditor() {
        const activeEditor = vscode.window.activeTextEditor;
        if (activeEditor) {
            const filePath = activeEditor.document.uri.fsPath;
            const gitRoot = this.findGitRoot(filePath);
            if (gitRoot && gitRoot !== this.workspaceRoot) {
                this.workspaceRoot = gitRoot;
                this.git = (0, simple_git_1.simpleGit)(gitRoot);
                console.log(`Git re-initialized for: ${gitRoot}`);
            }
        }
    }
    /**
     * Get the current workspace root
     */
    getWorkspaceRoot() {
        return this.workspaceRoot;
    }
    /**
     * Check if current workspace is a Git repository
     */
    async isGitRepository() {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.revparse(['--git-dir']);
            return true;
        }
        catch {
            return false;
        }
    }
    /**
     * Get current branch name
     */
    async getCurrentBranch() {
        if (!this.git) {
            return undefined;
        }
        try {
            const branch = await this.git.revparse(['--abbrev-ref', 'HEAD']);
            const trimmed = branch.trim();
            return trimmed === 'HEAD' ? undefined : trimmed;
        }
        catch {
            return undefined;
        }
    }
    /**
     * Get status of the repository
     */
    async getStatus() {
        if (!this.git) {
            return undefined;
        }
        try {
            return await this.git.status();
        }
        catch {
            return undefined;
        }
    }
    /**
     * Create a new commit with the given files
     */
    async createCommit(files, message) {
        if (!this.git || !this.workspaceRoot) {
            return undefined;
        }
        try {
            // Convert absolute paths to paths relative to git root
            const relativePaths = files.map(file => {
                if (path.isAbsolute(file)) {
                    // Check if file is within the workspace root
                    if (file.startsWith(this.workspaceRoot)) {
                        return path.relative(this.workspaceRoot, file);
                    }
                    else {
                        // File is outside current git repository - skip it
                        console.warn(`Skipping file outside repository: ${file}`);
                        return null;
                    }
                }
                return file;
            }).filter((f) => f !== null);
            // Stage the files
            if (relativePaths.length > 0) {
                await this.git.add(relativePaths);
            }
            else {
                // Stage all changes
                await this.git.add('.');
            }
            // Check if there are changes to commit
            const status = await this.git.status();
            if (status.staged.length === 0) {
                return undefined;
            }
            // Create commit
            const result = await this.git.commit(message);
            return result.commit || undefined;
        }
        catch (error) {
            console.error('Git commit failed:', error);
            return undefined;
        }
    }
    /**
     * Create a new branch
     */
    async createBranch(branchName) {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.checkoutLocalBranch(branchName);
            return true;
        }
        catch (error) {
            console.error('Failed to create branch:', error);
            return false;
        }
    }
    /**
     * Switch to a branch
     */
    async switchBranch(branchName) {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.checkout(branchName);
            return true;
        }
        catch (error) {
            console.error('Failed to switch branch:', error);
            return false;
        }
    }
    /**
     * Check if remote origin exists
     */
    async hasRemote(remoteName = 'origin') {
        if (!this.git) {
            return false;
        }
        try {
            const remotes = await this.git.getRemotes(true);
            return remotes.some(r => r.name === remoteName);
        }
        catch {
            return false;
        }
    }
    /**
     * Push commits to remote repository
     * @param remoteName Remote name (default: 'origin')
     * @param branchName Branch to push (default: current branch)
     * @param force Whether to force push
     * @returns Object with success status and message
     */
    async pushToRemote(remoteName = 'origin', branchName, force = false) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            // Check if remote exists
            const hasRemoteRepo = await this.hasRemote(remoteName);
            if (!hasRemoteRepo) {
                return { success: false, message: `Remote '${remoteName}' not found` };
            }
            // Get current branch if not specified
            const branch = branchName || await this.getCurrentBranch();
            if (!branch) {
                return { success: false, message: 'Could not determine current branch' };
            }
            // Push to remote
            const options = force ? ['--force'] : [];
            await this.git.push(remoteName, branch, options);
            return {
                success: true,
                message: `Successfully pushed to ${remoteName}/${branch}`
            };
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.error('Git push failed:', errorMessage);
            return { success: false, message: `Push failed: ${errorMessage}` };
        }
    }
    async commitAndPushAllRemotes() {
        if (!this.git) {
            return this.createPushAllResult(false, 'Git not initialized');
        }
        const branch = await this.getCurrentBranch();
        if (!branch) {
            return this.createPushAllResult(false, 'Cannot push-all from detached HEAD. Checkout a branch first.');
        }
        const remotes = await this.getRemoteList();
        const pushRemotes = remotes.filter(remote => remote.pushUrl || remote.fetchUrl).map(remote => remote.name);
        if (pushRemotes.length === 0) {
            return this.createPushAllResult(false, 'No Git remotes configured', branch);
        }
        let commitHash;
        let commitMessage;
        if (await this.hasUncommittedChanges()) {
            commitMessage = await this.generateChangeDescription();
            commitHash = await this.createCommit(['.'], commitMessage);
            if (!commitHash) {
                return this.createPushAllResult(false, 'Could not create commit from current changes', branch, undefined, commitMessage, pushRemotes);
            }
        }
        const pushed = [];
        const failed = [];
        for (const remote of pushRemotes) {
            const result = await this.pushToRemote(remote, branch);
            if (result.success) {
                pushed.push({ remote, message: result.message });
            }
            else {
                failed.push({ remote, message: result.message });
            }
        }
        const success = pushed.length > 0 && failed.length === 0;
        const message = success
            ? `Committed and pushed ${branch} to ${pushed.length} remote(s)`
            : `Pushed to ${pushed.length}/${pushRemotes.length} remote(s); ${failed.length} failed`;
        return {
            success,
            message,
            branch,
            commitHash,
            commitMessage,
            remotes: pushRemotes,
            pushed,
            failed
        };
    }
    async generateChangeDescription() {
        if (!this.git) {
            return 'chore: update project files';
        }
        try {
            const status = await this.git.status();
            const changedFiles = [
                ...status.staged,
                ...status.modified,
                ...status.created,
                ...status.deleted,
                ...status.renamed.map(file => file.to),
                ...status.not_added,
            ];
            const uniqueFiles = Array.from(new Set(changedFiles)).filter(Boolean);
            if (uniqueFiles.length === 0) {
                return 'chore: sync current branch';
            }
            const dominantArea = this.describeDominantArea(uniqueFiles);
            const verb = status.created.length > 0 && status.modified.length === 0 ? 'add' : 'update';
            const sample = uniqueFiles.slice(0, 3).map(file => path.basename(file)).join(', ');
            const suffix = uniqueFiles.length > 3 ? ` and ${uniqueFiles.length - 3} more` : '';
            return `chore: ${verb} ${dominantArea} (${sample}${suffix})`;
        }
        catch {
            return 'chore: update project files';
        }
    }
    createPushAllResult(success, message, branch, commitHash, commitMessage, remotes = []) {
        return { success, message, branch, commitHash, commitMessage, remotes, pushed: [], failed: [] };
    }
    describeDominantArea(files) {
        const topLevelCounts = new Map();
        for (const file of files) {
            const normalized = file.split(path.sep).join('/');
            const topLevel = normalized.includes('/') ? normalized.split('/')[0] : path.extname(normalized) || 'project';
            topLevelCounts.set(topLevel, (topLevelCounts.get(topLevel) ?? 0) + 1);
        }
        const [area] = [...topLevelCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['project'];
        switch (area) {
            case 'src':
                return 'source code';
            case 'scripts':
                return 'automation scripts';
            case 'docs':
                return 'documentation';
            case 'test':
            case 'tests':
                return 'tests';
            case '.github':
                return 'GitHub workflow config';
            default:
                return area === 'project' ? 'project files' : `${area} files`;
        }
    }
    /**
     * Get list of changed files
     */
    async getChangedFiles() {
        if (!this.git) {
            return [];
        }
        try {
            const status = await this.git.status();
            return [
                ...status.staged,
                ...status.modified,
                ...status.created,
                ...status.deleted,
                ...status.renamed.map(r => r.to),
                ...status.not_added
            ];
        }
        catch {
            return [];
        }
    }
    /**
     * Get detailed changed files info from Git status
     * This synchronizes with actual Git state before saving checkpoints
     * Large files are automatically filtered out
     */
    async getDetailedChangedFiles(maxFileSize) {
        if (!this.git) {
            return [];
        }
        try {
            const status = await this.git.status();
            const files = [];
            // Modified files
            for (const file of status.modified) {
                if (!this.isLargeFile(file, maxFileSize)) {
                    files.push({ path: file, changeType: 'modified', staged: false });
                }
            }
            // Staged modified files
            for (const file of status.staged) {
                if (!files.find(f => f.path === file) && !this.isLargeFile(file, maxFileSize)) {
                    files.push({ path: file, changeType: 'modified', staged: true });
                }
            }
            // Created/new files
            for (const file of status.created) {
                if (!this.isLargeFile(file, maxFileSize)) {
                    files.push({ path: file, changeType: 'added', staged: true });
                }
            }
            // Untracked files (not yet added)
            for (const file of status.not_added) {
                if (!files.find(f => f.path === file) && !this.isLargeFile(file, maxFileSize)) {
                    files.push({ path: file, changeType: 'added', staged: false });
                }
            }
            // Deleted files (no need to check size for deleted files)
            for (const file of status.deleted) {
                files.push({ path: file, changeType: 'deleted', staged: false });
            }
            // Renamed files
            for (const renamed of status.renamed) {
                if (!this.isLargeFile(renamed.to, maxFileSize)) {
                    files.push({ path: renamed.to, changeType: 'renamed', staged: true });
                }
            }
            return files;
        }
        catch (error) {
            console.error('Failed to get detailed changed files:', error);
            return [];
        }
    }
    /**
     * Sync check: verify file exists in Git history or working tree
     */
    async fileExistsInGit(filePath, commitHash) {
        if (!this.git) {
            return false;
        }
        try {
            if (commitHash) {
                // Check if file exists at specific commit
                await this.git.show([`${commitHash}:${filePath}`]);
                return true;
            }
            else {
                // Check if file is tracked
                const result = await this.git.raw(['ls-files', filePath]);
                return result.trim().length > 0;
            }
        }
        catch {
            return false;
        }
    }
    /**
     * Stage all changes and create commit - returns actual changed files
     */
    async stageAndCommitAll(message, maxFileSize) {
        if (!this.git) {
            return { success: false, changedFiles: [], skippedLargeFiles: [] };
        }
        try {
            // Get changed files BEFORE staging
            const changedFiles = await this.getChangedFiles();
            if (changedFiles.length === 0) {
                return { success: false, changedFiles: [], skippedLargeFiles: [] };
            }
            // Filter out large files
            const { kept, skipped } = this.filterLargeFiles(changedFiles, maxFileSize);
            if (skipped.length > 0) {
                console.log(`⏭️  Skipped ${skipped.length} large file(s) from commit: ${skipped.join(', ')}`);
            }
            if (kept.length === 0) {
                console.log('No files to commit after filtering large files');
                return { success: false, changedFiles: [], skippedLargeFiles: skipped };
            }
            // Stage only non-large files (use relative paths)
            const relativePaths = kept.map(f => {
                if (path.isAbsolute(f) && this.workspaceRoot) {
                    return path.relative(this.workspaceRoot, f);
                }
                return f;
            });
            await this.git.add(relativePaths);
            // Commit
            const result = await this.git.commit(message);
            return {
                success: true,
                commitHash: result.commit,
                changedFiles: kept,
                skippedLargeFiles: skipped
            };
        }
        catch (error) {
            console.error('Failed to stage and commit:', error);
            return { success: false, changedFiles: [], skippedLargeFiles: [] };
        }
    }
    /**
     * Rollback to a specific commit
     */
    async rollbackToCommit(commitHash, hard = false) {
        if (!this.git) {
            return false;
        }
        try {
            if (hard) {
                await this.git.reset(['--hard', commitHash]);
            }
            else {
                await this.git.reset(['--soft', commitHash]);
            }
            return true;
        }
        catch (error) {
            console.error('Failed to rollback:', error);
            return false;
        }
    }
    /**
     * Checkout to a specific commit (detached HEAD) or restore files
     * This is safer than reset for viewing previous states
     */
    async checkoutCommit(commitHash) {
        if (!this.git) {
            return false;
        }
        try {
            // First stash any uncommitted changes
            const status = await this.git.status();
            const hasChanges = status.modified.length > 0 || status.staged.length > 0;
            if (hasChanges) {
                await this.git.stash(['push', '-m', 'Vibe Guardian: auto-stash before checkout']);
            }
            // Checkout the commit
            await this.git.checkout(commitHash);
            return true;
        }
        catch (error) {
            console.error('Failed to checkout:', error);
            return false;
        }
    }
    /**
     * Restore all tracked files to a specific commit state without changing HEAD.
     * This leaves history intact and stages the resulting file changes.
     */
    async restoreToCommit(commitHash) {
        if (!this.git) {
            return { success: false, restoredFiles: [], errors: ['Git not initialized'] };
        }
        const restoredFiles = [];
        const errors = [];
        try {
            const nameStatus = await this.git.raw(['diff', '--name-status', commitHash, 'HEAD']);
            const changes = this.parseNameStatus(nameStatus);
            if (changes.length === 0) {
                return { success: true, restoredFiles: [], errors: [] };
            }
            for (const change of changes) {
                try {
                    if (change.status === 'A') {
                        await this.removeTrackedFile(change.path);
                        restoredFiles.push(change.path);
                    }
                    else if (change.status.startsWith('R') && change.oldPath) {
                        await this.removeTrackedFile(change.path);
                        await this.git.checkout([commitHash, '--', change.oldPath]);
                        restoredFiles.push(change.path, change.oldPath);
                    }
                    else {
                        await this.git.checkout([commitHash, '--', change.path]);
                        restoredFiles.push(change.path);
                    }
                }
                catch (fileError) {
                    const displayPath = change.oldPath ? `${change.oldPath} -> ${change.path}` : change.path;
                    errors.push(`Failed to restore ${displayPath}: ${fileError}`);
                }
            }
            return {
                success: restoredFiles.length > 0 || errors.length === 0,
                restoredFiles,
                errors
            };
        }
        catch (error) {
            return {
                success: false,
                restoredFiles,
                errors: [`Failed to restore: ${error}`]
            };
        }
    }
    parseNameStatus(raw) {
        return raw.trim().split('\n')
            .filter(line => line.trim().length > 0)
            .map(line => {
            const parts = line.split('\t');
            const status = parts[0] || '';
            if (status.startsWith('R') && parts.length >= 3) {
                return { status, oldPath: parts[1], path: parts[2] };
            }
            return { status, path: parts[1] || '' };
        })
            .filter(change => change.status && change.path);
    }
    async removeTrackedFile(filePath) {
        if (!this.git) {
            return;
        }
        try {
            await this.git.rm(['--', filePath]);
            return;
        }
        catch {
            // Fall back to filesystem removal for paths that Git cannot remove directly.
        }
        const absolutePath = this.workspaceRoot && !path.isAbsolute(filePath)
            ? path.join(this.workspaceRoot, filePath)
            : filePath;
        if (fs.existsSync(absolutePath)) {
            fs.rmSync(absolutePath, { recursive: true, force: true });
        }
        try {
            await this.git.raw(['add', '-A', '--', filePath]);
        }
        catch {
            // Best effort: the working tree removal still represents the rollback.
        }
    }
    /**
     * Get all files in the repository at a specific commit
     */
    async getFilesAtCommit(commitHash) {
        if (!this.git) {
            return [];
        }
        try {
            const result = await this.git.raw(['ls-tree', '-r', '--name-only', commitHash]);
            return result.trim().split('\n').filter(f => f.length > 0);
        }
        catch {
            return [];
        }
    }
    /**
     * Get diff between two commits
     */
    async getDiff(fromCommit, toCommit) {
        if (!this.git) {
            return '';
        }
        try {
            if (toCommit) {
                return await this.git.diff([fromCommit, toCommit]);
            }
            else {
                return await this.git.diff([fromCommit]);
            }
        }
        catch {
            return '';
        }
    }
    /**
     * Get diff for a specific file between commits
     */
    async getFileDiff(filePath, fromCommit, toCommit) {
        if (!this.git) {
            return undefined;
        }
        try {
            let diff;
            if (toCommit) {
                diff = await this.git.diff([fromCommit, toCommit, '--', filePath]);
            }
            else {
                diff = await this.git.diff([fromCommit, '--', filePath]);
            }
            return this.parseDiff(filePath, diff);
        }
        catch {
            return undefined;
        }
    }
    /**
     * Parse diff output into structured format
     */
    parseDiff(filePath, diff) {
        const hunks = [];
        let linesAdded = 0;
        let linesRemoved = 0;
        const hunkRegex = /@@ -(\d+),?(\d*) \+(\d+),?(\d*) @@/g;
        const lines = diff.split('\n');
        let currentHunk = null;
        let hunkContent = [];
        for (const line of lines) {
            const hunkMatch = hunkRegex.exec(line);
            if (hunkMatch) {
                if (currentHunk) {
                    currentHunk.content = hunkContent.join('\n');
                    hunks.push(currentHunk);
                }
                currentHunk = {
                    oldStart: parseInt(hunkMatch[1], 10),
                    oldLines: parseInt(hunkMatch[2] || '1', 10),
                    newStart: parseInt(hunkMatch[3], 10),
                    newLines: parseInt(hunkMatch[4] || '1', 10),
                    content: ''
                };
                hunkContent = [line];
                hunkRegex.lastIndex = 0;
            }
            else if (currentHunk) {
                hunkContent.push(line);
                if (line.startsWith('+') && !line.startsWith('+++')) {
                    linesAdded++;
                }
                else if (line.startsWith('-') && !line.startsWith('---')) {
                    linesRemoved++;
                }
            }
        }
        if (currentHunk) {
            currentHunk.content = hunkContent.join('\n');
            hunks.push(currentHunk);
        }
        return {
            filePath,
            hunks,
            linesAdded,
            linesRemoved
        };
    }
    /**
     * Get file content at a specific commit
     */
    async getFileAtCommit(filePath, commitHash) {
        if (!this.git) {
            return undefined;
        }
        try {
            const relativePath = this.workspaceRoot
                ? path.relative(this.workspaceRoot, filePath)
                : filePath;
            return await this.git.show([`${commitHash}:${relativePath}`]);
        }
        catch {
            return undefined;
        }
    }
    /**
     * Restore a file to a specific commit version
     */
    async restoreFile(filePath, commitHash) {
        if (!this.git) {
            return false;
        }
        try {
            const relativePath = this.workspaceRoot
                ? path.relative(this.workspaceRoot, filePath)
                : filePath;
            await this.git.checkout([commitHash, '--', relativePath]);
            return true;
        }
        catch (error) {
            console.error('Failed to restore file:', error);
            return false;
        }
    }
    /**
     * Get commit history
     */
    async getCommitHistory(maxCount = 50) {
        if (!this.git) {
            return [];
        }
        try {
            const log = await this.git.log({ maxCount });
            return log.all.map(commit => ({
                hash: commit.hash,
                date: commit.date,
                message: commit.message,
                author: commit.author_name
            }));
        }
        catch {
            return [];
        }
    }
    /**
     * Check if a commit exists
     */
    async commitExists(commitHash) {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.revparse([commitHash]);
            return true;
        }
        catch {
            return false;
        }
    }
    /**
     * Get Vibe Guardian commits from git history
     */
    async getVibeGuardianCommits(maxCount = 100) {
        if (!this.git) {
            return [];
        }
        try {
            const log = await this.git.log({ maxCount, '--grep': '[Vibe Guardian]' });
            return log.all.map(commit => ({
                hash: commit.hash,
                date: commit.date,
                message: commit.message
            }));
        }
        catch {
            return [];
        }
    }
    /**
     * Clean up orphaned Vibe Guardian commits (optional, use with caution)
     * This removes commits that are no longer needed
     */
    async cleanupOrphanedCommits() {
        // This is a dangerous operation, just return info for now
        return {
            success: true,
            message: 'Git history cleanup should be done manually with git commands for safety'
        };
    }
    /**
     * Stash current changes
     */
    async stash(message) {
        if (!this.git) {
            return false;
        }
        try {
            if (message) {
                await this.git.stash(['push', '-m', message]);
            }
            else {
                await this.git.stash();
            }
            return true;
        }
        catch (error) {
            console.error('Failed to stash:', error);
            return false;
        }
    }
    /**
     * Pop stash
     */
    async stashPop() {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.stash(['pop']);
            return true;
        }
        catch (error) {
            console.error('Failed to pop stash:', error);
            return false;
        }
    }
    /**
     * Check if there are uncommitted changes
     */
    async hasUncommittedChanges() {
        if (!this.git) {
            return false;
        }
        try {
            const status = await this.git.status();
            return status.modified.length > 0 ||
                status.staged.length > 0 ||
                status.not_added.length > 0 ||
                status.deleted.length > 0;
        }
        catch {
            return false;
        }
    }
    /**
     * Checkout a branch
     */
    async checkoutBranch(branchName) {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.checkout(branchName);
            return true;
        }
        catch (error) {
            console.error('Failed to checkout branch:', error);
            return false;
        }
    }
    /**
     * Get HEAD info - whether in detached state and current commit
     */
    async getHeadInfo() {
        if (!this.git) {
            return { isDetached: false, currentCommit: '' };
        }
        try {
            const status = await this.git.status();
            const commit = await this.git.revparse(['HEAD']);
            // If status.current is null or starts with HEAD, we're detached
            const isDetached = !status.current || status.current === 'HEAD' || status.detached;
            return {
                isDetached: isDetached || false,
                currentCommit: commit.trim(),
                branch: isDetached ? undefined : status.current || undefined
            };
        }
        catch {
            return { isDetached: false, currentCommit: '' };
        }
    }
    /**
     * Create a new branch from current HEAD
     */
    async createBranchFromHere(branchName) {
        if (!this.git) {
            return false;
        }
        try {
            await this.git.checkoutLocalBranch(branchName);
            return true;
        }
        catch (error) {
            console.error('Failed to create branch:', error);
            return false;
        }
    }
    /**
     * Check if a file exceeds the maximum allowed size for tracking
     * @param filePath Absolute or relative path to the file
     * @param maxSize Maximum size in bytes (default from DEFAULT_SETTINGS)
     * @returns true if the file is too large to track
     */
    isLargeFile(filePath, maxSize) {
        const limit = maxSize ?? types_1.DEFAULT_SETTINGS.maxFileSize;
        try {
            const absPath = path.isAbsolute(filePath)
                ? filePath
                : path.join(this.workspaceRoot || '', filePath);
            const stat = fs.statSync(absPath);
            return stat.size > limit;
        }
        catch {
            // File doesn't exist or can't be read, don't treat as large
            return false;
        }
    }
    /**
     * Filter out large files from a list of file paths
     * @param files Array of file paths (absolute or relative)
     * @param maxSize Maximum file size in bytes
     * @returns Filtered array with large files removed
     */
    filterLargeFiles(files, maxSize) {
        const kept = [];
        const skipped = [];
        for (const file of files) {
            if (this.isLargeFile(file, maxSize)) {
                skipped.push(file);
                console.log(`⏭️  Skipping large file: ${file}`);
            }
            else {
                kept.push(file);
            }
        }
        return { kept, skipped };
    }
    // ============================================
    // Git Graph Methods
    // ============================================
    /**
     * Get commits with parent info for graph visualization.
     * Uses git.raw() with custom --format to get parent hashes.
     */
    async getGraphCommits(maxCount = 200, guardianOnly = false) {
        if (!this.git) {
            return [];
        }
        try {
            const SEP = '<<GG_SEP>>';
            const RECORD_SEP = '<<GG_REC>>';
            const formatStr = [
                '%H', '%h', '%P', '%an', '%ae', '%aI', '%s', '%D'
            ].join(SEP);
            const args = [
                'log',
                '--all',
                `--max-count=${maxCount}`,
                `--format=${formatStr}${RECORD_SEP}`,
            ];
            if (guardianOnly) {
                args.push('--grep=[Vibe Guardian]');
            }
            const raw = await this.git.raw(args);
            if (!raw || !raw.trim()) {
                return [];
            }
            const records = raw.split(RECORD_SEP).filter(r => r.trim());
            return records.map(record => {
                const parts = record.trim().split(SEP);
                return {
                    hash: parts[0] || '',
                    abbreviatedHash: parts[1] || '',
                    parents: (parts[2] || '').split(' ').filter(p => p),
                    authorName: parts[3] || '',
                    authorEmail: parts[4] || '',
                    date: parts[5] || '',
                    message: parts[6] || '',
                    refs: parts[7] || ''
                };
            }).filter(c => c.hash);
        }
        catch {
            return [];
        }
    }
    /**
     * Get all branches (local and remote) with details
     */
    async getAllBranches() {
        if (!this.git) {
            return [];
        }
        try {
            const summary = await this.git.branch(['-a', '-v', '--no-abbrev']);
            return summary.all.map(branchName => {
                const branch = summary.branches[branchName];
                return {
                    name: branchName,
                    isCurrent: branch?.current ?? false,
                    commitHash: branch?.commit ?? '',
                    isRemote: branchName.startsWith('remotes/')
                };
            });
        }
        catch {
            return [];
        }
    }
    /**
     * Get all tags with their commit hashes
     */
    async getAllTags() {
        if (!this.git) {
            return [];
        }
        try {
            const tagResult = await this.git.tags();
            const result = [];
            for (const tag of tagResult.all) {
                try {
                    const hash = await this.git.raw(['rev-parse', tag]);
                    result.push({ name: tag, commitHash: hash.trim() });
                }
                catch {
                    result.push({ name: tag, commitHash: '' });
                }
            }
            return result;
        }
        catch {
            return [];
        }
    }
    /**
     * Get changed files with stats for a specific commit
     */
    async getCommitFileChanges(commitHash) {
        if (!this.git) {
            return [];
        }
        try {
            const numstat = await this.git.raw([
                'diff-tree', '--no-commit-id', '-r', '--numstat', commitHash
            ]);
            const nameStatus = await this.git.raw([
                'diff-tree', '--no-commit-id', '-r', '--name-status', commitHash
            ]);
            const statusMap = new Map();
            for (const line of nameStatus.trim().split('\n')) {
                if (!line.trim()) {
                    continue;
                }
                const parts = line.split('\t');
                if (parts.length >= 2) {
                    statusMap.set(parts[parts.length - 1], parts[0]);
                }
            }
            return numstat.trim().split('\n')
                .filter(line => line.trim())
                .map(line => {
                const parts = line.split('\t');
                const binary = parts[0] === '-';
                const filePath = parts[2] || '';
                const statusLetter = statusMap.get(filePath) || 'M';
                let status = 'modified';
                if (statusLetter === 'A') {
                    status = 'added';
                }
                else if (statusLetter === 'D') {
                    status = 'deleted';
                }
                else if (statusLetter.startsWith('R')) {
                    status = 'renamed';
                }
                else if (statusLetter.startsWith('C')) {
                    status = 'copied';
                }
                return {
                    path: filePath,
                    insertions: binary ? 0 : parseInt(parts[0] || '0', 10),
                    deletions: binary ? 0 : parseInt(parts[1] || '0', 10),
                    binary,
                    status
                };
            }).filter(f => f.path);
        }
        catch {
            return [];
        }
    }
    // ============================================
    // Multi-user / Multi-branch / Advanced Git Operations
    // ============================================
    /**
     * Get all contributors (unique authors) with commit statistics
     */
    async getContributors() {
        if (!this.git) {
            return [];
        }
        try {
            // Use git log with shortlog format
            const raw = await this.git.raw([
                'log', '--all', '--format=%an\t%ae\t%aI'
            ]);
            if (!raw.trim()) {
                return [];
            }
            const authorMap = new Map();
            for (const line of raw.trim().split('\n')) {
                if (!line.trim()) {
                    continue;
                }
                const parts = line.split('\t');
                if (parts.length < 3) {
                    continue;
                }
                const name = parts[0].trim();
                const email = parts[1].trim();
                const date = parts[2].trim();
                const key = email.toLowerCase();
                if (!authorMap.has(key)) {
                    authorMap.set(key, { name, email, commitCount: 0, dates: [] });
                }
                const entry = authorMap.get(key);
                entry.commitCount++;
                entry.dates.push(date);
            }
            return Array.from(authorMap.values()).map(a => ({
                name: a.name,
                email: a.email,
                commitCount: a.commitCount,
                firstCommitDate: a.dates[a.dates.length - 1] || '',
                lastCommitDate: a.dates[0] || ''
            })).sort((a, b) => b.commitCount - a.commitCount);
        }
        catch (error) {
            console.error('Failed to get contributors:', error);
            return [];
        }
    }
    /**
     * Get stash list
     */
    async getStashList() {
        if (!this.git) {
            return [];
        }
        try {
            const raw = await this.git.raw([
                'stash', 'list', '--format=%gd\t%an\t%aI\t%gs'
            ]);
            if (!raw.trim()) {
                return [];
            }
            return raw.trim().split('\n').map((line, index) => {
                const parts = line.split('\t');
                const ref = parts[0] || `stash@{${index}}`;
                const authorName = parts[1] || '';
                const date = parts[2] || '';
                const gs = parts[3] || '';
                // gs format: "WIP on <branch>: <hash> <message>" or "On <branch>: <message>"
                const branchMatch = gs.match(/^(?:WIP on|On)\s+([^:]+):/);
                const branch = branchMatch ? branchMatch[1] : '';
                const message = gs;
                return { index, ref, branch, message, authorName, date };
            });
        }
        catch {
            return [];
        }
    }
    /**
     * Apply a stash by index
     */
    async applyStash(index) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            await this.git.raw(['stash', 'apply', `stash@{${index}}`]);
            return { success: true, message: `Applied stash@{${index}}` };
        }
        catch (error) {
            return { success: false, message: `Apply stash failed: ${error}` };
        }
    }
    /**
     * Pop a stash by index
     */
    async popStash(index) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            await this.git.raw(['stash', 'pop', `stash@{${index}}`]);
            return { success: true, message: `Popped stash@{${index}}` };
        }
        catch (error) {
            return { success: false, message: `Pop stash failed: ${error}` };
        }
    }
    /**
     * Drop a stash by index
     */
    async dropStash(index) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            await this.git.raw(['stash', 'drop', `stash@{${index}}`]);
            return { success: true, message: `Dropped stash@{${index}}` };
        }
        catch (error) {
            return { success: false, message: `Drop stash failed: ${error}` };
        }
    }
    /**
     * Create a stash with optional message
     */
    async createStash(message) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            if (message) {
                await this.git.stash(['push', '-m', message]);
            }
            else {
                await this.git.stash(['push']);
            }
            return { success: true, message: 'Stash created' };
        }
        catch (error) {
            return { success: false, message: `Create stash failed: ${error}` };
        }
    }
    /**
     * Get list of remotes with URLs
     */
    async getRemoteList() {
        if (!this.git) {
            return [];
        }
        try {
            const remotes = await this.git.getRemotes(true);
            return remotes.map(r => ({
                name: r.name,
                fetchUrl: r.refs.fetch || '',
                pushUrl: r.refs.push || ''
            }));
        }
        catch {
            return [];
        }
    }
    /**
     * Fetch from a remote (or all remotes)
     */
    async fetchRemote(remote = '--all') {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            if (remote === '--all') {
                await this.git.fetch(['--all', '--prune']);
            }
            else {
                await this.git.fetch([remote, '--prune']);
            }
            return { success: true, message: `Fetched from ${remote}` };
        }
        catch (error) {
            return { success: false, message: `Fetch failed: ${error}` };
        }
    }
    /**
     * Pull a branch from remote
     */
    async pullBranch(remote = 'origin', branch, rebase = false) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            const options = rebase ? ['--rebase'] : [];
            if (branch) {
                await this.git.pull(remote, branch, options);
            }
            else {
                await this.git.pull(remote, undefined, options);
            }
            return { success: true, message: `Pulled from ${remote}${branch ? `/${branch}` : ''}` };
        }
        catch (error) {
            return { success: false, message: `Pull failed: ${error}` };
        }
    }
    /**
     * Merge a branch into current branch
     */
    async mergeBranch(branch, strategy = 'no-ff') {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            const args = ['merge'];
            if (strategy === 'no-ff') {
                args.push('--no-ff');
            }
            if (strategy === 'squash') {
                args.push('--squash');
            }
            args.push(branch);
            await this.git.raw(args);
            return { success: true, message: `Merged '${branch}' (${strategy})` };
        }
        catch (error) {
            return { success: false, message: `Merge failed: ${error}` };
        }
    }
    /**
     * Rebase current branch onto another
     */
    async rebaseBranch(baseBranch) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            await this.git.rebase([baseBranch]);
            return { success: true, message: `Rebased onto '${baseBranch}'` };
        }
        catch (error) {
            return { success: false, message: `Rebase failed: ${error}` };
        }
    }
    /**
     * Delete a branch
     */
    async deleteBranch(branch, force = false) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            const args = force ? ['-D', branch] : ['-d', branch];
            await this.git.branch(args);
            return { success: true, message: `Deleted branch '${branch}'` };
        }
        catch (error) {
            return { success: false, message: `Delete branch failed: ${error}` };
        }
    }
    /**
     * Rename a branch
     */
    async renameBranch(oldName, newName) {
        if (!this.git) {
            return { success: false, message: 'Git not initialized' };
        }
        try {
            await this.git.branch(['-m', oldName, newName]);
            return { success: true, message: `Renamed '${oldName}' to '${newName}'` };
        }
        catch (error) {
            return { success: false, message: `Rename branch failed: ${error}` };
        }
    }
    /**
     * Push a branch to remote
     */
    async pushBranch(remote, branch, force = false) {
        const result = await this.pushToRemote(remote, branch, force);
        return result;
    }
    /**
     * Get branches with tracking info (ahead/behind counts)
     */
    async getBranchDetails() {
        if (!this.git) {
            return [];
        }
        try {
            const raw = await this.git.raw([
                'branch', '-vv', '--all', '--no-abbrev'
            ]);
            if (!raw.trim()) {
                return [];
            }
            const results = [];
            for (const line of raw.trim().split('\n')) {
                if (!line.trim()) {
                    continue;
                }
                const isCurrent = line.startsWith('* ');
                const stripped = line.replace(/^\*?\s+/, '');
                // Format: name hash [tracking: ahead X, behind Y] message
                const parts = stripped.split(/\s+/);
                const name = parts[0];
                const hash = parts[1] || '';
                const isRemote = name.startsWith('remotes/');
                // Parse ahead/behind from bracket info
                const bracketMatch = line.match(/\[([^\]]+)\]/);
                let tracking;
                let ahead = 0;
                let behind = 0;
                if (bracketMatch) {
                    const info = bracketMatch[1];
                    const trackMatch = info.match(/^([^:]+)/);
                    if (trackMatch) {
                        tracking = trackMatch[1].trim();
                    }
                    const aheadMatch = info.match(/ahead (\d+)/);
                    const behindMatch = info.match(/behind (\d+)/);
                    if (aheadMatch) {
                        ahead = parseInt(aheadMatch[1], 10);
                    }
                    if (behindMatch) {
                        behind = parseInt(behindMatch[1], 10);
                    }
                }
                results.push({ name, isCurrent, commitHash: hash, isRemote, ahead, behind, tracking });
            }
            return results;
        }
        catch {
            // Fall back to simple branch list
            return this.getAllBranches().then(branches => branches.map(b => ({
                ...b,
                ahead: 0,
                behind: 0,
                tracking: undefined
            })));
        }
    }
    dispose() {
        // Cleanup if needed
    }
}
exports.GitManager = GitManager;
//# sourceMappingURL=gitManager.js.map