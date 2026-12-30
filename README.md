# NexusBrowser v12.1.0

Autonomous multi-engine headless browser, native Rust engine, and AI device OS.

## Key Features
* **Multi-Engine Core:** Runs 9 browser engines plus a native Rust binary.
* **Omnichannel Control:** Works via web dashboard, CLI, MCP server, Telegram, Discord, and WhatsApp.
* **Automation & CDP:** Includes task scheduling, memory, and Chrome DevTools Protocol support.

[![npm version](https://shields.io/npm/v/nexusbrowser.svg)](https://www.npmjs.com/package/nexusbrowser)

## Installation

- **Quick Install:** `npm install -g nexusbrowser`
1. Install Node.js 20+ and Git.
2. Clone the repository and run `npm install`.
3. Copy `providers.default.json` to `providers.json`.
4. Start the dashboard with `node server.js` and open `http://127.0.0.1:9222`.

## Commands
* `nexusbots` — Launch terminal AI agent
* `node server.js` — Start web dashboard
* `node mcp.js` — Start MCP server
* `bash tunnel.sh` — Start remote tunnel
* `pm2 start ecosystem.config.cjs` — Run in background

## License
MIT License
