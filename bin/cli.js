#!/usr/bin/env node
"use strict";

/*
 * unreal-mcp-setup
 * ----------------
 * One-command setup for Unreal Engine MCP in any UE 5.8+ project.
 *
 *   - Enables the required engine plugins in the target .uproject
 *   - Writes MCP client configs for Claude Code, Cursor, VS Code, Gemini, Codex
 *
 * No external dependencies — only Node.js built-ins, so `npx` runs instantly.
 *
 * Usage:
 *   npx unreal-mcp-setup [projectPathOrDir] [options]
 *
 * Options:
 *   --port <n>        MCP server port      (default: 8000)
 *   --url-path <p>    MCP server URL path  (default: /mcp)
 *   --clients <list>  Comma list or "all" (default: all)
 *                     valid: claude,cursor,vscode,gemini,codex
 *   --dry-run         Show what would change without writing
 *   -h, --help        Show help
 */

const fs = require("fs");
const path = require("path");

// Engine plugins that the MCP toolset stack needs.
const REQUIRED_PLUGINS = [
  "ModelContextProtocol", // the MCP server itself
  "AIAssistant",          // editor AI assistant context
  "AllToolsets",          // aggregator: Scene/Actor/Blueprint/Niagara/UMG/GAS/... toolsets
];

const ALL_CLIENTS = ["claude", "cursor", "vscode", "gemini", "codex"];

function parseArgs(argv) {
  const opts = {
    target: null,
    port: 8000,
    urlPath: "/mcp",
    clients: ALL_CLIENTS.slice(),
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--port") opts.port = parseInt(argv[++i], 10);
    else if (a === "--url-path") opts.urlPath = argv[++i];
    else if (a === "--clients") {
      const v = (argv[++i] || "").trim().toLowerCase();
      opts.clients = v === "all" ? ALL_CLIENTS.slice() : v.split(",").map((s) => s.trim()).filter(Boolean);
    } else if (!a.startsWith("-") && opts.target === null) {
      opts.target = a;
    } else {
      fail(`Unknown argument: ${a}`);
    }
  }
  if (!opts.urlPath.startsWith("/")) opts.urlPath = "/" + opts.urlPath;
  if (!Number.isInteger(opts.port) || opts.port <= 0) fail(`Invalid --port`);
  const bad = opts.clients.filter((c) => !ALL_CLIENTS.includes(c));
  if (bad.length) fail(`Unknown client(s): ${bad.join(", ")}. Valid: ${ALL_CLIENTS.join(", ")}`);
  return opts;
}

function HELP() {
  return `unreal-mcp-setup — set up Unreal Engine MCP in a UE project

Usage:
  npx unreal-mcp-setup [projectPathOrDir] [options]

Arguments:
  projectPathOrDir   Path to a .uproject file, or a folder containing one.
                     Defaults to the current directory.

Options:
  --port <n>         MCP server port (default: 8000)
  --url-path <p>     MCP server URL path (default: /mcp)
  --clients <list>   "all" or comma list of: ${ALL_CLIENTS.join(", ")} (default: all)
  --dry-run          Print planned changes without writing files
  -h, --help         Show this help

Examples:
  cd MyGame && npx unreal-mcp-setup
  npx unreal-mcp-setup C:/Work/find-me --port 8123
  npx unreal-mcp-setup ./MyGame --clients claude,cursor
`;
}

function fail(msg) {
  console.error(`\x1b[31merror:\x1b[0m ${msg}`);
  process.exit(1);
}
function info(msg) { console.log(msg); }
function ok(msg) { console.log(`\x1b[32m✓\x1b[0m ${msg}`); }

// Locate the .uproject from a file path, a dir, or cwd.
function findUproject(target) {
  const start = target ? path.resolve(target) : process.cwd();
  let stat;
  try { stat = fs.statSync(start); } catch (_) { fail(`Path not found: ${start}`); }
  if (stat.isFile()) {
    if (!start.toLowerCase().endsWith(".uproject")) fail(`Not a .uproject file: ${start}`);
    return start;
  }
  const matches = fs.readdirSync(start).filter((f) => f.toLowerCase().endsWith(".uproject"));
  if (matches.length === 0) fail(`No .uproject found in ${start}\nRun this from your UE project folder, or pass the path.`);
  if (matches.length > 1) fail(`Multiple .uproject files in ${start}: ${matches.join(", ")}. Pass one explicitly.`);
  return path.join(start, matches[0]);
}

// UE files use tab indentation; match it.
function stringifyUE(obj) {
  return JSON.stringify(obj, null, "\t") + "\n";
}

function enablePlugins(uprojectPath, dryRun) {
  const raw = fs.readFileSync(uprojectPath, "utf8");
  let data;
  try { data = JSON.parse(raw); } catch (e) { fail(`.uproject is not valid JSON: ${e.message}`); }
  if (!Array.isArray(data.Plugins)) data.Plugins = [];

  const changes = [];
  for (const name of REQUIRED_PLUGINS) {
    const existing = data.Plugins.find((p) => p && p.Name === name);
    if (existing) {
      if (existing.Enabled !== true) { existing.Enabled = true; changes.push(`enabled ${name}`); }
    } else {
      data.Plugins.push({ Name: name, Enabled: true });
      changes.push(`added ${name}`);
    }
  }
  if (changes.length === 0) {
    ok(`.uproject already has all MCP plugins enabled`);
    return;
  }
  if (dryRun) { info(`[dry-run] .uproject: ${changes.join(", ")}`); return; }
  fs.writeFileSync(uprojectPath, stringifyUE(data));
  ok(`.uproject: ${changes.join(", ")}`);
}

function writeFileSafe(filePath, content, dryRun) {
  if (dryRun) { info(`[dry-run] write ${filePath}`); return; }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  ok(`wrote ${path.relative(process.cwd(), filePath) || filePath}`);
}

// Merge a nested key into an existing JSON file without clobbering other servers.
function mergeJson(filePath, mutator) {
  let obj = {};
  if (fs.existsSync(filePath)) {
    try { obj = JSON.parse(fs.readFileSync(filePath, "utf8")); } catch (_) { obj = {}; }
  }
  mutator(obj);
  return stringifyUE(obj);
}

function writeClientConfigs(projectDir, url, clients, dryRun) {
  const SERVER = "unreal-mcp";

  if (clients.includes("claude")) {
    const p = path.join(projectDir, ".mcp.json");
    const c = mergeJson(p, (o) => { (o.mcpServers ||= {})[SERVER] = { type: "http", url }; });
    writeFileSafe(p, c, dryRun);
  }
  if (clients.includes("vscode")) {
    const p = path.join(projectDir, ".vscode", "mcp.json");
    const c = mergeJson(p, (o) => { (o.servers ||= {})[SERVER] = { type: "http", url }; });
    writeFileSafe(p, c, dryRun);
  }
  if (clients.includes("cursor")) {
    const p = path.join(projectDir, ".cursor", "mcp.json");
    const c = mergeJson(p, (o) => { (o.mcpServers ||= {})[SERVER] = { url }; });
    writeFileSafe(p, c, dryRun);
  }
  if (clients.includes("gemini")) {
    const p = path.join(projectDir, ".gemini", "settings.json");
    const c = mergeJson(p, (o) => { (o.mcpServers ||= {})[SERVER] = { httpUrl: url }; });
    writeFileSafe(p, c, dryRun);
  }
  if (clients.includes("codex")) {
    // TOML — keep it simple: replace our block if present, else append.
    const p = path.join(projectDir, ".codex", "config.toml");
    const block = `[mcp_servers.${SERVER}]\nurl = "${url}"\n`;
    let content = block;
    if (fs.existsSync(p)) {
      const prev = fs.readFileSync(p, "utf8");
      const re = new RegExp(`\\[mcp_servers\\.${SERVER}\\][^\\[]*`, "g");
      content = re.test(prev) ? prev.replace(re, block) : prev.replace(/\s*$/, "\n\n") + block;
    }
    writeFileSafe(p, content, dryRun);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { info(HELP()); return; }

  const uproject = findUproject(opts.target);
  const projectDir = path.dirname(uproject);
  const url = `http://127.0.0.1:${opts.port}${opts.urlPath}`;

  info(`Project:  ${uproject}`);
  info(`Server:   ${url}`);
  info(`Clients:  ${opts.clients.join(", ")}`);
  if (opts.dryRun) info(`(dry-run — no files written)\n`); else info("");

  enablePlugins(uproject, opts.dryRun);
  writeClientConfigs(projectDir, url, opts.clients, opts.dryRun);

  info(`\nDone. Next steps:`);
  info(`  1. Open the .uproject in Unreal Editor (rebuild plugins if prompted).`);
  info(`  2. Editor Preferences → General → Model Context Protocol → enable "Auto Start Server".`);
  info(`     (or run "ModelContextProtocol.StartServer" in the editor console)`);
  info(`  3. Launch your AI agent from the project folder — it picks up the config.`);
}

main();
