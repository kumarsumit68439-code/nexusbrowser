[![NexusBots CI](https://github.com)](https://github.com)

# ⚡ NexusBrowser & NexusBots OS v9.1 (Hardened Developer Edition)

**License:** MIT | **Platform:** Android (Termux) • Linux • Windows • macOS

![NexusBrowser Banner](./assets/nexusbrowser-banner.svg)

## 🚀 1. Octa-Engine Universal Browser Architecture
![Octa Engine Matrix](./assets/octa-engine-matrix.svg)
- **8 Specialized Engines:** `auto` (3-Stage Cascade), `cheerio` (Static), `jsdom` (Safe V-DOM + Cookies + Forms), `chromium` (Stealth Puppeteer), `playwright`, `obscura` (Native Rust/V8 Bridge), `tls-stealth` (JA3 Anti-WAF), and `cdp-raw` (Direct DevTools WebSocket).
- **Network XHR / GraphQL Interceptor:** Captures background JSON/GraphQL API endpoints directly.

## 🛠️ 2. Developer God-Mode & Cognitive Swarm
![Developer God Mode](./assets/dev-god-mode.svg)
- **Isolated VM Sandbox:** Runs JavaScript inside a restricted `node:vm` context without host OS access.
- **Multi-Agent Swarm & Long-Term Brain:** Parallel worker sub-agents + persistent semantic recall (`memory.js`).
- **Token-Saver Compression:** Saves up to 70% tokens with live usage metrics and 60s cooldown key rotation.

![NexusAI Agents](./assets/nexusai-agents.svg)

## 🤖 3. Hardened NexusBots Device Controller
![NexusBots Device Controller](./assets/nexusbots-device.svg)
- **Zero Shell Injection:** Uses parameterized `execFile` arrays instead of raw shell strings.
- **Protected Config Guard:** Blocks AI file tools from reading or overwriting `permissions.json`, `auth.json`, `providers.json`, and `telegram.json`.

## 🖥️ 4. Secured Localhost & Remote Dashboard
![Dashboard Pages Preview](./assets/dashboard-preview.svg)
- **Local-Only Initial Password Setup:** Prevents remote password hijacking on exposed tunnels.
- **Strict Telegram Whitelist:** Rejects all commands unless `allowedChatId` is explicitly configured.

## ⚡ Quick Installation
1. `git clone https://github.com/kumarsumit68439-code/nexusbrowser.git && cd nexusbrowser`
2. `npm install && npm link`
3. **CLI Agent:** `nexusbots`
4. **Localhost Dashboard:** `node server.js` (`http://127.0.0.1:9222`)
5. **24/7 Background Service:** `pm2 start ecosystem.config.cjs`
6. **Remote Access Tunnel:** `bash tunnel.sh`

## 📄 License
Licensed under the [MIT License](./LICENSE) — Copyright (c) 2026 Sumit Jilowa.