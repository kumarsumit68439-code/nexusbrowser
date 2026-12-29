[![NexusBots CI](https://github.com)](https://github.com)

# ⚡ NexusBrowser & NexusBots OS v6.0

**License:** MIT | **Platform:** Android (Termux) • Linux • Windows • macOS

![NexusBrowser Banner](./assets/nexusbrowser-banner.svg)

## 🌐 1. NexusBrowser Engine (How It Works)
- **Stealth HTTP & Session Cookies:** Har domain ke liye session cookies save rakhta hai taaki login sessions active rahein.
- **Virtual DOM & JS Sandbox:** Webpage scripts run karta hai aur HTML ko clean Markdown mein convert karta hai.
- **Auto Form Detection & Submit:** Forms ko auto-fill karke GET/POST requests submit karta hai.

![NexusAI Agents](./assets/nexusai-agents.svg)

## 🧠 2. NexusAI-Agents (Autonomous Core)
- **Universal AI Support:** Groq, OpenRouter, Google Gemini, NVIDIA NIM, Kimi, Hugging Face, Local Ollama/OmniRoute aur koi bhi Custom OpenAI URL support karta hai.
- **Auto-Fallback Pool:** Primary API key fail hone par bina ruke backup keys par switch hota hai.
- **MCP Server Mode:** `node mcp.js` ke through Claude Desktop aur Cursor se connect hota hai.

![NexusBots Device Controller](./assets/nexusbots-device.svg)

## 🤖 3. NexusBots Device Controller
- **Cross-Platform Control:** Android (Termux), Windows, Linux aur macOS par apps launch karna, real phone calls karna, system/battery/network scan karna, aur bash commands chalana.
- **Mini-Computer File Ops:** Real permissions ke saath files ko `read`, `write`, `copy`, `cut`, aur `delete` karta hai.

![Dashboard Pages Preview](./assets/dashboard-preview.svg)

## 🖥️ 4. Secured Localhost & Remote Dashboard
- **Custom Password Lock:** Settings page se apna password set karein taaki localhost aur Cloudflare Tunnel URL dono secure rahein.
- **Live Sync:** Dashboard aur CLI (`nexusbots`) ek hi provider aur fallback configuration share karte hain.

## 🚀 Quick Installation
1. `git clone https://github.com/kumarsumit68439-code/nexusbrowser.git && cd nexusbrowser`
2. `npm install && npm link`
3. **CLI Agent:** `nexusbots`
4. **Localhost Dashboard:** `node server.js` (`http://127.0.0.1:9222`)
5. **Remote Access Tunnel:** `bash tunnel.sh`

## 📄 License
Licensed under the [MIT License](./LICENSE) — Copyright (c) 2026 Sumit Jilowa.