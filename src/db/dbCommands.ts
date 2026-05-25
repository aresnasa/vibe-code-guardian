/**
 * Database Commands Registration
 * Registers all database-related VS Code commands
 */

import * as vscode from "vscode";
import { DatabaseManager } from "./databaseManager";
import { DatabaseTreeProvider, DbTreeItem } from "./dbTreeProvider";
import { DbQueryWebview } from "./dbQueryWebview";
import { DbConnectionEditorWebview } from "./dbConnectionEditorWebview";
import { DatabaseType, DATABASE_TYPE_META, CliToolInfo } from "./types";
import { detectFormat, ConfigFileFormat } from "./configParser";

export function registerDbCommands(
  context: vscode.ExtensionContext,
  dbManager: DatabaseManager,
  dbTreeProvider: DatabaseTreeProvider,
): void {
  const queryWebview = new DbQueryWebview(dbManager);
  context.subscriptions.push({ dispose: () => queryWebview.dispose() });

  const connectionEditorWebview = new DbConnectionEditorWebview(dbManager);
  context.subscriptions.push({
    dispose: () => connectionEditorWebview.dispose(),
  });

  // Add Database Connection
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.addConnection",
      async () => {
        // Step 1: Choose database type
        const dbTypes = Object.values(DATABASE_TYPE_META);
        const selectedType = await vscode.window.showQuickPick(
          dbTypes.map((meta) => ({
            label: `${meta.icon} ${meta.label}`,
            description: meta.description,
            detail: `Default port: ${meta.defaultPort} · CLI: ${meta.cliTool}`,
            meta,
          })),
          {
            placeHolder: "Select database type",
            title: "Add Database Connection",
          },
        );
        if (!selectedType) {
          return;
        }

        const meta = selectedType.meta;

        // Step 2: Connection name
        const name = await vscode.window.showInputBox({
          prompt: "Connection name",
          value: `${meta.label} Connection`,
          placeHolder: "e.g., Production MySQL",
        });
        if (!name) {
          return;
        }

        // Step 3: Host
        const host = await vscode.window.showInputBox({
          prompt: "Host address",
          value: "localhost",
          placeHolder: "e.g., localhost or 192.168.1.100",
        });
        if (!host) {
          return;
        }

        // Step 4: Port
        const portStr = await vscode.window.showInputBox({
          prompt: "Port number",
          value: String(meta.defaultPort),
          placeHolder: String(meta.defaultPort),
        });
        if (!portStr) {
          return;
        }
        const port = parseInt(portStr, 10);
        if (isNaN(port)) {
          vscode.window.showErrorMessage("Invalid port number");
          return;
        }

        // Step 5: Username
        const username = await vscode.window.showInputBox({
          prompt: "Username (optional for some databases)",
          value:
            meta.type === "redis"
              ? ""
              : meta.type === "clickhouse"
                ? "default"
                : "root",
          placeHolder: "Username",
        });

        // Step 6: Password
        const password = await vscode.window.showInputBox({
          prompt: "Password (leave empty if none)",
          password: true,
          placeHolder: "Password",
        });

        // Step 7: Default database
        const database = await vscode.window.showInputBox({
          prompt: "Default database (optional)",
          placeHolder:
            meta.type === "redis" ? "DB index (0-15)" : "Database name",
        });

        // Add connection
        try {
          const conn = await dbManager.addConnection({
            name,
            type: meta.type,
            host,
            port,
            username: username || undefined,
            password: password || undefined,
            database: database || undefined,
          });

          vscode.window.showInformationMessage(
            `✅ Database connection "${name}" added`,
          );

          // Offer to test connection
          const testNow = await vscode.window.showInformationMessage(
            "Test the connection now?",
            "Test Now",
            "Later",
          );
          if (testNow === "Test Now") {
            await vscode.commands.executeCommand(
              "vibeCodeGuardian.db.connect",
              conn.id,
            );
          }
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to add connection: ${error}`);
        }
      },
    ),
  );

  // Connect to Database
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.connect",
      async (item?: DbTreeItem | string) => {
        const connectionId =
          typeof item === "string" ? item : item?.connectionId;
        if (!connectionId) {
          vscode.window.showWarningMessage(
            "Please select a connection to connect",
          );
          return;
        }

        const conn = dbManager.getConnection(connectionId);
        if (!conn) {
          return;
        }

        if (conn.status === "connected") {
          vscode.window.showInformationMessage(
            `Already connected to "${conn.name}"`,
          );
          return;
        }

        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Connecting to ${conn.name}...`,
            cancellable: false,
          },
          async () => {
            const success = await dbManager.connect(connectionId);
            if (success) {
              vscode.window.showInformationMessage(
                `🟢 Connected to ${conn.name}`,
              );
            } else {
              vscode.window.showErrorMessage(
                `🔴 Failed to connect to ${conn.name}. Check your connection settings and ensure the CLI tool is installed.`,
              );
            }
          },
        );
      },
    ),
  );

  // Disconnect from Database
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.disconnect",
      async (item?: DbTreeItem | string) => {
        const connectionId =
          typeof item === "string" ? item : item?.connectionId;
        if (!connectionId) {
          return;
        }

        await dbManager.disconnect(connectionId);
        const conn = dbManager.getConnection(connectionId);
        if (conn) {
          vscode.window.showInformationMessage(
            `Disconnected from ${conn.name}`,
          );
        }
      },
    ),
  );

  // Remove Database Connection
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.removeConnection",
      async (item?: DbTreeItem | string) => {
        const connectionId =
          typeof item === "string" ? item : item?.connectionId;
        if (!connectionId) {
          return;
        }

        const conn = dbManager.getConnection(connectionId);
        if (!conn) {
          return;
        }

        const confirm = await vscode.window.showWarningMessage(
          `Remove connection "${conn.name}"?`,
          { modal: true },
          "Remove",
          "Cancel",
        );

        if (confirm === "Remove") {
          await dbManager.removeConnection(connectionId);
          vscode.window.showInformationMessage(
            `🗑️ Connection "${conn.name}" removed`,
          );
        }
      },
    ),
  );

  // Edit Database Connection
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.editConnection",
      async (item?: DbTreeItem | string) => {
        const connectionId =
          typeof item === "string" ? item : item?.connectionId;
        if (!connectionId) {
          return;
        }
        connectionEditorWebview.editConnection(connectionId);
      },
    ),
  );

  // Test Connection
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.testConnection",
      async (item?: DbTreeItem | string) => {
        const connectionId =
          typeof item === "string" ? item : item?.connectionId;
        if (!connectionId) {
          return;
        }

        const conn = dbManager.getConnection(connectionId);
        if (!conn) {
          return;
        }

        const meta = DATABASE_TYPE_META[conn.type];
        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Testing connection to ${conn.name}...`,
            cancellable: false,
          },
          async () => {
            const success = await dbManager.testConnection(connectionId);
            if (success) {
              vscode.window.showInformationMessage(
                `✅ Connection to ${conn.name} (${meta.label}) successful!`,
              );
            } else {
              vscode.window.showErrorMessage(
                `❌ Connection to ${conn.name} failed. Check settings and ensure ${meta.cliTool} is installed.`,
              );
            }
          },
        );
      },
    ),
  );

  // Execute Query
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.executeQuery",
      async (item?: DbTreeItem | string) => {
        let connectionId: string | undefined;
        let database: string | undefined;

        if (typeof item === "string") {
          connectionId = item;
        } else if (item) {
          connectionId = item.connectionId;
          database = item.databaseName;
        }

        if (!connectionId) {
          // Let user pick from connected databases
          const connections = dbManager
            .getConnections()
            .filter((c) => c.status === "connected");
          if (connections.length === 0) {
            vscode.window.showWarningMessage(
              "No active connections. Please connect to a database first.",
            );
            return;
          }
          const selected = await vscode.window.showQuickPick(
            connections.map((c) => ({
              label: `${DATABASE_TYPE_META[c.type].icon} ${c.name}`,
              description: `${c.host}:${c.port}`,
              connectionId: c.id,
            })),
            { placeHolder: "Select a connection to query" },
          );
          if (!selected) {
            return;
          }
          connectionId = selected.connectionId;
        }

        const conn = dbManager.getConnection(connectionId);
        if (!conn) {
          return;
        }

        if (conn.status !== "connected") {
          const connect = await vscode.window.showWarningMessage(
            "Not connected. Connect first?",
            "Connect",
            "Cancel",
          );
          if (connect === "Connect") {
            const success = await dbManager.connect(connectionId);
            if (!success) {
              return;
            }
          } else {
            return;
          }
        }

        queryWebview.show(connectionId, database);
      },
    ),
  );

  // Quick Query (inline input)
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.quickQuery",
      async (item?: DbTreeItem) => {
        if (!item?.connectionId) {
          return;
        }

        const query = await vscode.window.showInputBox({
          prompt: "Enter query",
          placeHolder: "SELECT * FROM table_name LIMIT 10",
        });
        if (!query) {
          return;
        }

        try {
          const result = await dbManager.executeQuery(
            item.connectionId,
            query,
            item.databaseName,
          );
          if (result.error) {
            vscode.window.showErrorMessage(`Query error: ${result.error}`);
          } else if (result.rows && result.rows.length > 0) {
            // Show in output channel
            const outputChannel =
              vscode.window.createOutputChannel("DB Query Result");
            const columns = result.columns || Object.keys(result.rows[0]);
            const header = columns.join("\t");
            const rows = result.rows
              .map((r) => columns.map((c) => String(r[c] ?? "NULL")).join("\t"))
              .join("\n");
            outputChannel.appendLine(`${header}\n${rows}`);
            outputChannel.appendLine(
              `\n--- ${result.rowCount ?? result.rows.length} rows in ${result.executionTime}ms ---`,
            );
            outputChannel.show(true);
          } else {
            vscode.window.showInformationMessage(
              `Query executed in ${result.executionTime}ms. No results returned.`,
            );
          }
        } catch (error) {
          vscode.window.showErrorMessage(`Query failed: ${error}`);
        }
      },
    ),
  );

  // Refresh Database Tree
  context.subscriptions.push(
    vscode.commands.registerCommand("vibeCodeGuardian.db.refresh", () => {
      dbTreeProvider.refresh();
    }),
  );

  // Check CLI Tools
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.checkCliTools",
      async () => {
        const tools = await dbManager.checkCliTools();
        const items = tools.map((tool) => ({
          label: tool.available ? `✅ ${tool.name}` : `❌ ${tool.name}`,
          description: tool.version || "",
          detail: tool.available
            ? `Path: ${tool.path || "N/A"}${tool.version ? ` · Version: ${tool.version}` : ""}`
            : "Not found - install to enable this database type",
        }));

        await vscode.window.showQuickPick(items, {
          placeHolder: "Database CLI Tools Availability",
          title: "Database CLI Tools Check",
        });
      },
    ),
  );

  // Copy Connection String
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.copyConnectionString",
      async (item?: DbTreeItem) => {
        if (!item?.connectionId) {
          return;
        }
        const conn = dbManager.getConnection(item.connectionId);
        if (!conn) {
          return;
        }

        const connectionString = buildConnectionString(conn);
        await vscode.env.clipboard.writeText(connectionString);
        vscode.window.showInformationMessage(
          `📋 Connection string copied to clipboard`,
        );
      },
    ),
  );

  // Import Connections from Config File
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.importConnections",
      async () => {
        // Step 1: Choose import method
        const importMethod = await vscode.window.showQuickPick(
          [
            {
              label: "$(file) Select Config File",
              description: "Choose a JSON, YAML, or CSV file",
              detail: "Import connections from a local config file",
              method: "file" as const,
            },
            {
              label: "$(clipboard) Paste Config",
              description: "Paste JSON, YAML, or CSV content directly",
              detail: "Import connections from pasted text",
              method: "paste" as const,
            },
          ],
          {
            placeHolder: "How would you like to import connections?",
            title: "Import Database Connections",
          },
        );
        if (!importMethod) {
          return;
        }

        let content: string | undefined;
        let format: ConfigFileFormat | undefined;

        if (importMethod.method === "file") {
          // Open file picker
          const fileUris = await vscode.window.showOpenDialog({
            canSelectMany: false,
            openLabel: "Import",
            title: "Select Database Config File",
            filters: {
              "Config Files": ["json", "yaml", "yml", "csv"],
              JSON: ["json"],
              YAML: ["yaml", "yml"],
              CSV: ["csv"],
              "All Files": ["*"],
            },
          });
          if (!fileUris || fileUris.length === 0) {
            return;
          }

          const fileUri = fileUris[0];
          format = detectFormat(fileUri.fsPath);
          if (!format) {
            vscode.window.showErrorMessage(
              "Unsupported file format. Please use .json, .yaml/.yml, or .csv files.",
            );
            return;
          }

          try {
            const bytes = await vscode.workspace.fs.readFile(fileUri);
            content = new TextDecoder("utf-8").decode(bytes);
          } catch (error) {
            vscode.window.showErrorMessage(`Failed to read file: ${error}`);
            return;
          }
        } else {
          // Paste config
          const formatChoice = await vscode.window.showQuickPick(
            [
              { label: "JSON", format: "json" as ConfigFileFormat },
              { label: "YAML", format: "yaml" as ConfigFileFormat },
              { label: "CSV", format: "csv" as ConfigFileFormat },
            ],
            { placeHolder: "Select config format", title: "Config Format" },
          );
          if (!formatChoice) {
            return;
          }
          format = formatChoice.format;

          content = await vscode.window.showInputBox({
            prompt: `Paste your ${format.toUpperCase()} config`,
            placeHolder:
              format === "json"
                ? '{ "connections": [{ "name": "MyDB", "type": "mysql", "host": "localhost", "port": 3306 }] }'
                : format === "yaml"
                  ? "connections:\n  - name: MyDB\n    type: mysql\n    host: localhost\n    port: 3306"
                  : "name,type,host,port,username,password,database",
            title: `Paste ${format.toUpperCase()} Config`,
          });
          if (!content) {
            return;
          }
        }

        // Import the connections
        try {
          const result = await dbManager.importConnections(content!, format!);

          // Show results
          if (result.added > 0) {
            vscode.window.showInformationMessage(
              `✅ Imported ${result.added} connection(s) successfully!`,
            );
          }

          if (result.warnings.length > 0) {
            const showWarnings = await vscode.window.showWarningMessage(
              `⚠️ ${result.warnings.length} warning(s) during import`,
              "Show Details",
              "Dismiss",
            );
            if (showWarnings === "Show Details") {
              const outputChannel =
                vscode.window.createOutputChannel("DB Import Warnings");
              result.warnings.forEach((w) =>
                outputChannel.appendLine(`⚠️ ${w}`),
              );
              outputChannel.show(true);
            }
          }

          if (result.errors.length > 0) {
            const showErrors = await vscode.window.showErrorMessage(
              `❌ ${result.errors.length} error(s) during import. ${result.added} connection(s) were still added.`,
              "Show Errors",
              "Dismiss",
            );
            if (showErrors === "Show Errors") {
              const outputChannel =
                vscode.window.createOutputChannel("DB Import Errors");
              result.errors.forEach((e) => outputChannel.appendLine(`❌ ${e}`));
              result.warnings.forEach((w) =>
                outputChannel.appendLine(`⚠️ ${w}`),
              );
              outputChannel.show(true);
            }
          }

          if (result.added === 0 && result.errors.length > 0) {
            vscode.window.showErrorMessage(
              "No connections were imported due to errors. Please check the config file format.",
            );
          }
        } catch (error) {
          vscode.window.showErrorMessage(`Import failed: ${error}`);
        }
      },
    ),
  );

  // Database Manager Panel — opens a QuickPick for managing all connections
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.openManager",
      async () => {
        interface DbManagerItem extends vscode.QuickPickItem {
          action?: string;
          connectionId?: string;
        }

        const connections = dbManager.getConnections();
        const connectedCount = connections.filter(
          (c) => c.status === "connected",
        ).length;

        const items: DbManagerItem[] = [
          { label: "连接操作", kind: vscode.QuickPickItemKind.Separator },
          {
            label: "$(add) 添加新连接",
            description:
              "MySQL · PostgreSQL · Redis · MongoDB · Kafka · Cassandra · ClickHouse · Doris",
            action: "addConnection",
          },
          {
            label: "$(go-to-file) 导入连接配置",
            description: "从 JSON / YAML / CSV 文件导入",
            action: "importConnections",
          },
          {
            label: "$(export) 导出连接配置",
            description: `当前 ${connections.length} 个连接`,
            action: "exportConnections",
          },
          {
            label: "$(terminal) 检查 CLI 工具",
            description: "检查数据库客户端是否已安装",
            action: "checkCliTools",
          },
        ];

        // Add existing connections
        if (connections.length > 0) {
          items.push({
            label: `已保存的连接 (${connectedCount}/${connections.length} 已连接)`,
            kind: vscode.QuickPickItemKind.Separator,
          });
          for (const conn of connections) {
            const meta = DATABASE_TYPE_META[conn.type];
            const statusIcon =
              conn.status === "connected"
                ? "🟢"
                : conn.status === "error"
                  ? "🔴"
                  : "⚪";
            items.push({
              label: `${statusIcon} ${meta.icon} ${conn.name}`,
              description: `${meta.label} · ${conn.host}:${conn.port}`,
              detail: `状态: ${conn.status}${conn.database ? ` · 数据库: ${conn.database}` : ""}${conn.lastConnected ? ` · 上次连接: ${new Date(conn.lastConnected).toLocaleString()}` : ""}`,
              action:
                conn.status === "connected"
                  ? "manageConnected"
                  : "manageDisconnected",
              connectionId: conn.id,
            });
          }
        }

        const selected = await vscode.window.showQuickPick(items, {
          title: "🗄️ 数据库管理器",
          placeHolder: "选择操作或管理连接...",
          matchOnDescription: true,
          matchOnDetail: true,
        });

        if (!selected) {
          return;
        }

        switch (selected.action) {
          case "addConnection":
            await vscode.commands.executeCommand(
              "vibeCodeGuardian.db.addConnection",
            );
            break;
          case "importConnections":
            await vscode.commands.executeCommand(
              "vibeCodeGuardian.db.importConnections",
            );
            break;
          case "exportConnections":
            await vscode.commands.executeCommand(
              "vibeCodeGuardian.db.exportConnections",
            );
            break;
          case "checkCliTools":
            await vscode.commands.executeCommand(
              "vibeCodeGuardian.db.checkCliTools",
            );
            break;
          case "manageConnected":
          case "manageDisconnected": {
            const connId = selected.connectionId!;
            const conn = dbManager.getConnection(connId);
            if (!conn) {
              break;
            }
            const meta = DATABASE_TYPE_META[conn.type];

            const connectedActions: vscode.QuickPickItem[] = [
              { label: "$(play) 执行查询", description: "打开查询面板" },
              {
                label: "$(search) 快速查询",
                description: "输入 SQL/命令直接执行",
              },
              {
                label: "$(debug-disconnect) 断开连接",
                description: `断开 ${conn.name}`,
              },
              { label: "$(beaker) 测试连接", description: "重新测试连接" },
              { label: "$(edit) 编辑连接", description: "修改连接参数" },
              {
                label: "$(copy) 复制连接字符串",
                description: `${meta.protocolLabel}`,
              },
              { label: "$(trash) 删除连接", description: `删除 ${conn.name}` },
            ];
            const disconnectedActions: vscode.QuickPickItem[] = [
              { label: "$(plug) 连接", description: `连接到 ${conn.name}` },
              { label: "$(beaker) 测试连接", description: "测试连接是否可用" },
              { label: "$(edit) 编辑连接", description: "修改连接参数" },
              {
                label: "$(copy) 复制连接字符串",
                description: `${meta.protocolLabel}`,
              },
              { label: "$(trash) 删除连接", description: `删除 ${conn.name}` },
            ];

            const actionItems =
              conn.status === "connected"
                ? connectedActions
                : disconnectedActions;
            const action = await vscode.window.showQuickPick(actionItems, {
              title: `${meta.icon} ${conn.name} (${meta.label})`,
              placeHolder: "选择操作...",
            });

            if (!action) {
              break;
            }

            if (action.label.includes("执行查询")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.executeQuery",
                connId,
              );
            } else if (action.label.includes("快速查询")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.quickQuery",
                { connectionId: connId } as any,
              );
            } else if (action.label.includes("断开连接")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.disconnect",
                connId,
              );
            } else if (
              action.label.includes("连接") &&
              !action.label.includes("连接字符串")
            ) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.connect",
                connId,
              );
            } else if (action.label.includes("测试连接")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.testConnection",
                connId,
              );
            } else if (action.label.includes("编辑连接")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.editConnection",
                conn.id,
              );
            } else if (action.label.includes("复制连接字符串")) {
              const connectionString = buildConnectionString(conn);
              await vscode.env.clipboard.writeText(connectionString);
              vscode.window.showInformationMessage(
                `📋 Connection string copied to clipboard`,
              );
            } else if (action.label.includes("删除连接")) {
              await vscode.commands.executeCommand(
                "vibeCodeGuardian.db.removeConnection",
                connId,
              );
            }
            break;
          }
        }
      },
    ),
  );

  // Export Connections to Config File
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "vibeCodeGuardian.db.exportConnections",
      async () => {
        const connections = dbManager.getConnections();
        if (connections.length === 0) {
          vscode.window.showWarningMessage("No connections to export.");
          return;
        }

        // Choose export format
        const formatChoice = await vscode.window.showQuickPick(
          [
            {
              label: "$(json) JSON",
              description: "Structured JSON format",
              format: "json" as ConfigFileFormat,
            },
            {
              label: "$(file-code) YAML",
              description: "Human-readable YAML format",
              format: "yaml" as ConfigFileFormat,
            },
            {
              label: "$(table) CSV",
              description: "Spreadsheet-compatible CSV format",
              format: "csv" as ConfigFileFormat,
            },
          ],
          {
            placeHolder: "Select export format",
            title: "Export Database Connections",
          },
        );
        if (!formatChoice) {
          return;
        }

        const format = formatChoice.format;
        const content = dbManager.exportConnections(format);

        // Choose export destination
        const exportMethod = await vscode.window.showQuickPick(
          [
            {
              label: "$(file-directory) Save to File",
              description: "Save as a config file",
              method: "file" as const,
            },
            {
              label: "$(copy) Copy to Clipboard",
              description: "Copy config content to clipboard",
              method: "clipboard" as const,
            },
            {
              label: "$(eye) Preview in Editor",
              description: "Open in a new editor tab to review",
              method: "preview" as const,
            },
          ],
          { placeHolder: "How would you like to export?" },
        );
        if (!exportMethod) {
          return;
        }

        if (exportMethod.method === "file") {
          const ext = format === "yaml" ? "yaml" : format;
          const defaultName = `db-connections.${ext}`;
          const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(defaultName),
            filters: {
              [format.toUpperCase()]: [ext],
              "All Files": ["*"],
            },
            title: "Save Database Connections Config",
          });
          if (!uri) {
            return;
          }

          const encoder = new TextEncoder();
          await vscode.workspace.fs.writeFile(uri, encoder.encode(content));
          vscode.window.showInformationMessage(
            `✅ Exported ${connections.length} connection(s) to ${uri.fsPath}`,
          );
        } else if (exportMethod.method === "clipboard") {
          await vscode.env.clipboard.writeText(content);
          vscode.window.showInformationMessage(
            `📋 ${connections.length} connection(s) copied as ${format.toUpperCase()}`,
          );
        } else {
          // Preview
          const doc = await vscode.workspace.openTextDocument({
            content,
            language:
              format === "json"
                ? "json"
                : format === "yaml"
                  ? "yaml"
                  : "plaintext",
          });
          await vscode.window.showTextDocument(doc, { preview: true });
          vscode.window.showInformationMessage(
            `📋 Preview: ${connections.length} connection(s) exported as ${format.toUpperCase()}`,
          );
        }
      },
    ),
  );
}

function buildConnectionString(
  conn: import("./types").DatabaseConnection,
): string {
  switch (conn.type) {
    case "mysql":
    case "doris":
      return `mysql://${conn.username || "root"}${conn.password ? ":***" : ""}@${conn.host}:${conn.port}/${conn.database || ""}`;
    case "postgresql":
      return `postgresql://${conn.username || "postgres"}${conn.password ? ":***" : ""}@${conn.host}:${conn.port}/${conn.database || ""}`;
    case "redis":
      return `redis://${conn.password ? ":***@" : ""}${conn.host}:${conn.port}/${conn.database || "0"}`;
    case "mongodb":
      return `mongodb://${conn.username || ""}${conn.password ? ":***" : ""}@${conn.host}:${conn.port}/${conn.database || "admin"}`;
    case "kafka":
      return `${conn.host}:${conn.port}`;
    case "cassandra":
      return `cassandra://${conn.username || ""}@${conn.host}:${conn.port}/${conn.database || ""}`;
    case "clickhouse":
      return `clickhouse://${conn.username || "default"}${conn.password ? ":***" : ""}@${conn.host}:${conn.port}/${conn.database || ""}`;
    default:
      return `${conn.host}:${conn.port}`;
  }
}
