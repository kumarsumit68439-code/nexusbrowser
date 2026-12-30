# ⚡ NexusBrowser & NexusBots OS v12.0.0.0.1

AI agent jo web browse karta hai aur aapke device par kaam karta hai.

![Banner](./assets/nexusbrowser-banner.svg)

## Screenshots
![Login](./assets/screen-login.png)
![AI Console](./assets/screen-console.png)
![Scheduler](./assets/screen-scheduler.png)

## Ye kaise kaam karta hai
1. Aap dashboard, CLI, Telegram ya MCP se task dete ho.
2. AI model decide karta hai ki kaunsa tool chalana hai.
3. Permission check hone ke baad tool chalta hai (browser, search, files, terminal).
4. Result wapas AI ko jata hai, aur kaam poora hone par jawab milta hai.

![Engines](./assets/octa-engine-matrix.svg)

## Install aur Run

### Android (Termux)
```bash
pkg update && pkg install git nodejs
git clone https://github.com/kumarsumit68439-code/nexusbrowser
cd nexusbrowser
npm install && npm link
node server.js
```

### Linux (Ubuntu / Debian)
```bash
sudo apt install git nodejs npm
git clone https://github.com/kumarsumit68439-code/nexusbrowser
cd nexusbrowser
npm install && npm link
node server.js
```

### macOS
```bash
brew install git node
git clone https://github.com/kumarsumit68439-code/nexusbrowser
cd nexusbrowser
npm install && npm link
node server.js
```

### Windows (PowerShell)
Git aur Node.js install karke:
```powershell
git clone https://github.com/kumarsumit68439-code/nexusbrowser
cd nexusbrowser
npm install
npm link
node server.js
```

Node.js 20 ya naya rakho. Phir browser me http://127.0.0.1:9222 kholo aur password banao.

## Commands
| Command | Kaam |
|---|---|
| `nexusbots` | Terminal AI agent |
| `node server.js` | Dashboard |
| `node mcp.js` | MCP server (Claude, Cursor) |
| `bash tunnel.sh` | Remote access (Termux, password zaroori) |
| `pm2 start ecosystem.config.cjs` | 24/7 background |

## Native engine
```bash
cd native-engine
cargo build --release
./target/release/nexus-engine fetch https://example.com
./target/release/nexus-engine fetch https://example.com --dump html
./target/release/nexus-engine fetch https://example.com --selector h1
```

## Test status
| Platform | Status |
|---|---|
| Railway (Docker) | ✅ Deploy aur server start verified |
| Termux | ⬜ Poora test baaki |
| Linux | ⬜ Poora test baaki |
| macOS | ⬜ Poora test baaki |
| Windows | ⬜ Poora test baaki |

## Security
Strong password rakho, `allowTerminal` zarurat par hi on karo, aur API keys commit mat karo.

## License
MIT — see [LICENSE](./LICENSE). Copyright (c) 2026 Sumit Jilowa.
