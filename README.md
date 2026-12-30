# NexusBrowser & NexusBots OS v12.1.0

An autonomous multi-engine headless browser, native Rust engine, and AI device OS that automates web tasks across your system.

![Banner](https://githubusercontent.com)

## Key Features
* **Multi-Engine Architecture:** Supports 9 browser engines alongside a compiled native Rust engine (`nexus-engine`) [0.1.2].
* **Omnichannel Control:** Operate via the web dashboard, terminal CLI, MCP server, or chat integrations (Telegram, Discord, WhatsApp) [0.1.2].
* **Built-in Automation:** Includes task scheduling, persistent memory, and Chrome DevTools Protocol (CDP) support [0.1.2].

## Screenshots
![Login](https://githubusercontent.com)
![AI Console](https://githubusercontent.com)
![Scheduler](https://githubusercontent.com)

## How It Works
1. Submit a task from the web dashboard, CLI, MCP server, or a messaging bot [0.1.2].
2. The AI model selects the right tool for the job [0.1.2].
3. After verifying permissions, the tool executes browser, search, file, or terminal actions [0.1.2].
4. Results return to the AI model, which delivers your final response [0.1.2].

![Engines](https://githubusercontent.com)

## Installation & Setup
Requires **Node.js 20+** [0.1.2]. Clone the [NexusBrowser repository](https://github.com/kumarsumit68439-code/nexusbrowser "kumarsumit68439-code nexusbrowser github") and install dependencies:

* **Android (Termux):** `pkg update && pkg install git nodejs` then clone, run `npm install && npm link`, copy `providers.default.json` to `providers.json`, and start with `node server.js` [0.1.2].
* **Linux (Ubuntu/Debian):** `sudo apt install git nodejs npm` then clone, install dependencies, configure `providers.json`, and run `node server.js` [0.1.2].
* **macOS:** `brew install git node` then clone, install dependencies, configure `providers.json`, and run `node server.js` [0.1.2].
* **Windows (PowerShell):** Install Git and Node.js, clone `https://github.com/kumarsumit68439-code/nexusbrowser`, run `npm install`, copy `providers.default.json` to `providers.json`, and run `node server.js` [0.1.2].

Open `http://127.0.0.1:9222` in your browser and set up your password [0.1.2].

## Usage Commands
* `nexusbots` — Launch the terminal AI agent [0.1.2].
* `node server.js` — Start the web dashboard [0.1.2].
* `node mcp.js` — Run the MCP server for Claude or Cursor [0.1.2].
* `bash tunnel.sh` — Enable password-protected remote access on Termux [0.1.2].
* `pm2 start ecosystem.config.cjs` — Run continuously in the background [0.1.2].

## Native Rust Engine
Build and run the standalone Rust engine from the `native-engine` folder using `cargo build --release`, then execute `./target/release/nexus-engine fetch https://example.com` (supports `--dump html` and `--selector` flags) [0.1.2].

## Security & License
Use a strong password, enable `allowTerminal` only when required, and never commit API keys [0.1.2]. Released under the MIT License (Copyright © 2026 Sumit Jilowa) [0.1.2].
