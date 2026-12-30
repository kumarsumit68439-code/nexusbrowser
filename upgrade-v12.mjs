// Repo folder me chalao:  node upgrade-v12.mjs
import fs from 'fs';

const css = `<style>
    :root { --bg:#07071a; --glass:rgba(22,22,48,.72); --line:rgba(139,123,255,.28); --a:#8b5cf6; --b:#22d3ee; --text:#e8e9ff; }
    * { box-sizing:border-box; }
    body { margin:auto; max-width:940px; padding:16px; min-height:100vh; color:var(--text); font-family:system-ui,sans-serif; background:var(--bg); }
    body::before { content:""; position:fixed; inset:-20%; z-index:-1; background:radial-gradient(circle at 20% 20%,#4c1d9566,transparent 40%),radial-gradient(circle at 80% 70%,#0e749066,transparent 40%); animation:drift 14s ease-in-out infinite alternate; }
    @keyframes drift { to { transform:translate(6%,-5%) scale(1.1); } }
    @keyframes rise { from { opacity:0; transform:translateY(14px); } }
    @keyframes shine { to { background-position:200% 0; } }
    h2 { background:linear-gradient(90deg,var(--a),var(--b),var(--a)); background-size:200% 0; -webkit-background-clip:text; background-clip:text; color:transparent; animation:shine 5s linear infinite; }
    h3 { margin-top:0; color:#c4b5fd; }
    .card { background:var(--glass); border:1px solid var(--line); border-radius:16px; padding:18px; margin-bottom:16px; backdrop-filter:blur(14px); box-shadow:0 12px 40px #0006; animation:rise .45s ease both; }
    textarea,input,select { width:100%; margin:6px 0; padding:12px; border-radius:10px; background:#0b0b22; color:var(--text); border:1px solid var(--line); font-family:inherit; transition:.2s; }
    textarea:focus,input:focus,select:focus { outline:none; border-color:var(--b); box-shadow:0 0 0 3px #22d3ee33; }
    input[type=checkbox] { width:auto; accent-color:var(--a); }
    button { margin-top:6px; padding:10px 16px; border:0; border-radius:10px; cursor:pointer; font-weight:600; color:#fff; background:linear-gradient(135deg,var(--a),#4f46e5); transition:.2s; }
    button:hover { transform:translateY(-2px); box-shadow:0 8px 22px #8b5cf666; }
    button:active { transform:scale(.97); }
    button.sec { background:linear-gradient(135deg,#0891b2,#2563eb); }
    button.del { background:linear-gradient(135deg,#e11d48,#be123c); font-size:12px; padding:7px 12px; }
    .tabs { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px; }
    .tab-btn { background:var(--glass); border:1px solid var(--line); }
    .tab-btn.active { background:linear-gradient(135deg,var(--a),var(--b)); }
    .fb-row { background:#0b0b22; border:1px solid var(--line); border-radius:10px; padding:12px; margin-top:8px; }
    label { display:inline-block; margin:6px 12px 0 0; }
    pre { background:#04040f; border:1px solid var(--line); border-radius:12px; padding:14px; white-space:pre-wrap; overflow-x:auto; color:#86efac; }
    .small { font-size:12px; color:#9ca3c7; }
    .hidden { display:none; }
    #lock-screen { max-width:420px; margin:12vh auto; text-align:center; }
    img.preview { max-width:100%; border-radius:12px; border:1px solid var(--line); margin-top:10px; }
    @media (prefers-reduced-motion:reduce) { * { animation:none !important; transition:none !important; } }
  </style>`;

const server = fs.readFileSync('server.js', 'utf8');
if (!/<style>[\s\S]*?<\/style>/.test(server)) { console.error('❌ server.js me <style> nahi mila'); process.exit(1); }
fs.writeFileSync('server.js', server.replace(/<style>[\s\S]*?<\/style>/, () => css).replace(/NexusBots OS v6\.0/g, 'NexusBots OS v12'));

fs.writeFileSync('screenshots.mjs', `// Pehle: NEXUS_PASSWORD=demo12345 node server.js   Phir naye terminal me: node screenshots.mjs
import puppeteer from 'puppeteer-core';
import { NexusEngine } from './engine.js';
const executablePath = process.env.CHROME_PATH || new NexusEngine().findChromiumPath();
const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
await page.goto('http://127.0.0.1:9222');
await page.screenshot({ path: 'assets/screen-login.png' });
await page.evaluate(() => localStorage.setItem('nexus_pass', 'demo12345'));
await page.reload({ waitUntil: 'networkidle0' });
await page.screenshot({ path: 'assets/screen-console.png' });
await page.click('#btn-cron');
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: 'assets/screen-scheduler.png' });
await browser.close();
console.log('✅ assets/ me 3 screenshots ban gaye');
`);

const F = '```';
const sh = c => `${F}bash\n${c}\n${F}`;
const clone = 'git clone https://github.com/kumarsumit68439-code/nexusbrowser\ncd nexusbrowser\nnpm install && npm link';

fs.writeFileSync('README.md', `# ⚡ NexusBrowser & NexusBots OS v12.0.0.0.1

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
${sh(`pkg update && pkg install git nodejs\n${clone}\nnode server.js`)}

### Linux (Ubuntu / Debian)
${sh(`sudo apt install git nodejs npm\n${clone}\nnode server.js`)}

### macOS
${sh(`brew install git node\n${clone}\nnode server.js`)}

### Windows (PowerShell)
Git aur Node.js install karke:
${F}powershell
git clone https://github.com/kumarsumit68439-code/nexusbrowser
cd nexusbrowser
npm install
npm link
node server.js
${F}

Node.js 20 ya naya rakho. Phir browser me http://127.0.0.1:9222 kholo aur password banao.

## Commands
| Command | Kaam |
|---|---|
| \`nexusbots\` | Terminal AI agent |
| \`node server.js\` | Dashboard |
| \`node mcp.js\` | MCP server (Claude, Cursor) |
| \`bash tunnel.sh\` | Remote access (Termux, password zaroori) |
| \`pm2 start ecosystem.config.cjs\` | 24/7 background |

## Native engine
${sh('cd native-engine\ncargo build --release\n./target/release/nexus-engine fetch https://example.com\n./target/release/nexus-engine fetch https://example.com --dump html\n./target/release/nexus-engine fetch https://example.com --selector h1')}

## Test status
| Platform | Status |
|---|---|
| Railway (Docker) | ✅ Deploy aur server start verified |
| Termux | ⬜ Poora test baaki |
| Linux | ⬜ Poora test baaki |
| macOS | ⬜ Poora test baaki |
| Windows | ⬜ Poora test baaki |

## Security
Strong password rakho, \`allowTerminal\` zarurat par hi on karo, aur API keys commit mat karo.

## License
MIT — see [LICENSE](./LICENSE). Copyright (c) 2026 Sumit Jilowa.
`);
console.log('✅ Theme, README aur screenshots.mjs ready');
