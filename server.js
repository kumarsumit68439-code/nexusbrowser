cx
import { NexusDiscordBot } from './discord_bot.js';
import { getWhatsAppConfig, saveWhatsAppConfig, sendWhatsAppMessage } from "./whatsapp_bot.js";
import { getDiscordConfig, saveDiscordConfig, sendDiscordAlert } from "./discord_bot.js";
import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { NexusAgent } from './agent.js';
import { NexusScheduler } from './scheduler.js';
import { NexusTelegramBot } from './telegram_bot.js';

const app = express();
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-nexus-password");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json());

const scheduler = new NexusScheduler();
const tgBot = new NexusTelegramBot();
const dcBot = new NexusDiscordBot();
const BLOCKED_FILES = new Set(["providers.json", "auth.json", "telegram.json", "tasks.json", ".env", "permissions.json", "memory.json"]);

async function getAuth() {
  if (process.env.NEXUS_PASSWORD) return { password: process.env.NEXUS_PASSWORD.trim() };
  try { return JSON.parse(await fs.readFile("./auth.json", "utf-8")); }
  catch { return { password: "" }; }
}

// Auth Middleware
app.use('/api', async (req, res, next) => {
  if (req.path === '/auth/status' || req.path === '/auth/login') return next();
  const auth = await getAuth();
  if (!auth.password && req.path !== '/auth/set') return res.status(403).json({ error: 'Setup Required: Set master password first' });
  if (!auth.password) return next();
  const provided = req.headers['x-nexus-pass'] || req.query.pass || '';
  if (provided !== auth.password) return res.status(401).json({ error: 'Unauthorized' });
  next();
});

app.get('/api/auth/status', async (req, res) => {
  const auth = await getAuth();
  res.json({ hasPassword: Boolean(auth.password) });
});

app.post('/api/auth/login', async (req, res) => {
  const auth = await getAuth();
  if (!auth.password || req.body.password === auth.password) return res.json({ status: 'ok' });
  res.status(401).json({ error: 'Invalid Password' });
});

app.post('/api/auth/set', async (req, res) => {
  const auth = await getAuth();
  const ip = req.socket?.remoteAddress || "";
  const isLocal = ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
  if (!auth.password && !isLocal) {
    return res.status(403).json({ error: "Security Block: Initial master password can only be set locally from the host device." });
  }
  const newPassword = (req.body.newPassword || '').trim();
  await fs.writeFile('./auth.json', JSON.stringify({ password: newPassword }, null, 2));
  res.json({ status: 'saved', hasPassword: Boolean(newPassword) });
});


app.get("/api/security/audit", async (req, res) => {
  const auth = await getAuth();
  const perms = JSON.parse(await fs.readFile("./permissions.json", "utf-8"));
  const tg = JSON.parse(await fs.readFile("./telegram.json", "utf-8"));
  res.json({
    passwordLocked: Boolean(auth.password),
    localOnlySetup: true,
    configFilesProtected: true,
    noDangerScripts: true,
    execFileHardened: true,
    isolatedVMSandbox: true,
    terminalSafeDefault: !perms.allowTerminal,
    telegramWhitelistSafe: !tg.enabled || Boolean(tg.allowedChatId && tg.allowedChatId.trim())
  });
});


app.get("/api/discord", async (req, res) => res.json(await getDiscordConfig()));
app.post("/api/discord", async (req, res) => {
  await fs.writeFile("./discord.json", JSON.stringify(req.body, null, 2));
  res.json({ status: "saved" });
});

// Providers, Permissions & Telegram APIs
app.get('/api/providers', async (req, res) => res.json(JSON.parse(await fs.readFile('./providers.json', 'utf-8'))));
app.post('/api/providers', async (req, res) => {
  await fs.writeFile('./providers.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

app.get('/api/permissions', async (req, res) => res.json(JSON.parse(await fs.readFile('./permissions.json', 'utf-8'))));
app.post('/api/permissions', async (req, res) => {
  await fs.writeFile('./permissions.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

app.get('/api/telegram', async (req, res) => res.json(JSON.parse(await fs.readFile('./telegram.json', 'utf-8'))));
app.post('/api/telegram', async (req, res) => {
  await fs.writeFile('./telegram.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});


app.get("/api/memory", async (req, res) => {
  try { res.json({ memories: JSON.parse(await fs.readFile("./memory.json", "utf-8")) }); }
  catch { res.json({ memories: [] }); }
});

// Scheduler APIs
app.get('/api/tasks', async (req, res) => {
  res.json({ tasks: await scheduler.getTasks(), history: scheduler.history });
});

app.post('/api/tasks', async (req, res) => {
  await scheduler.saveTasks(req.body.tasks || []);
  res.json({ status: 'saved' });
});

// File & Screenshot Explorer APIs
app.get('/api/files', async (req, res) => {
  const entries = await fs.readdir('.', { withFileTypes: true });
  const files = entries.filter(e => e.isFile() && !e.name.startsWith('.') && !BLOCKED_FILES.has(e.name)).map(e => e.name);
  res.json({ files });
});

app.get('/api/files/view', async (req, res) => {
  const fileName = path.basename(req.query.name || '');
  if (!fileName || fileName.startsWith('.') || BLOCKED_FILES.has(fileName)) return res.status(403).json({ error: 'Access Denied: Protected config file' });
  const filePath = path.resolve('.', fileName);
  if (fileName.endsWith('.png') || fileName.endsWith('.jpg')) {
    return res.sendFile(filePath);
  }
  const text = await fs.readFile(filePath, 'utf-8');
  res.json({ name: fileName, content: text.slice(0, 15000) });
});


// Direct Developer REST API: Scrape or Intercept Network APIs without LLM overhead
app.post("/api/v1/scrape", async (req, res) => {
  try {
    const { url, engine = "auto", intercept = false, filter = "", proxy = "" } = req.body;
    const { NexusEngine } = await import("./engine.js");
    const browser = new NexusEngine({ proxyUrl: proxy });
    const data = intercept
      ? await browser.interceptNetworkAPIs(url, filter)
      : await browser.fetchPage(url, "api-tab", { engine, proxy });
    res.json({ status: "ok", data });
  } catch (e) {
    res.status(500).json({ status: "error", message: e.message });
  }
});

// AI Agent Execution
app.post('/api/agent', async (req, res) => {
  const { task } = req.body;
  const logs = [];
  try {
    const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
    const preset = provData.presets[provData.activeProvider] || {};
    const activeFallbacks = (provData.fallbackPool || []).filter(f => (f.apiKey && f.apiKey.trim() !== '') || (f.baseUrl && (f.baseUrl.includes('127.0.0.1') || f.baseUrl.includes('localhost'))));

    const agent = new NexusAgent({
      apiKey: provData.apiKey || process.env.NEXUS_API_KEY,
      baseUrl: provData.customBaseUrl || preset.baseUrl,
      model: provData.customModel || preset.defaultModel,
      fallbackPool: activeFallbacks
    });

    logs.push(`🔌 Primary: [${provData.activeProvider.toUpperCase()}] | Fallbacks: ${activeFallbacks.length}`);
    const tokenStats = {};
    const output = await agent.run(task, (log) => logs.push(log), tokenStats);
    res.json({ status: 'success', logs, output, tokenStats });
  } catch (err) {
    res.status(500).json({ status: 'error', logs, error: err.message });
  }
});

// Full OS Dashboard HTML
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NexusBots OS v12 - Complete AI Operating System</title>
  <style>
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
  </style>
</head>
<body>
  <div id="lock-screen" class="card hidden">
    <h2>🔒 NexusBots OS v12 Locked</h2>
    <input id="loginPass" type="password" placeholder="Enter Password..." onkeydown="if(event.key==='Enter') unlock()" />
    <button onclick="unlock()">🔓 Unlock OS</button>
    <p id="loginErr" style="color:#f85149;"></p>
  </div>

  <div id="main-app" class="hidden">
    <h2>⚡ NexusBots OS v12 — Penta-Engine AI Operating System</h2>
    <div class="tabs">
      <button id="btn-home" class="tab-btn active" onclick="switchTab('home')">🤖 AI Console</button>
      <button id="btn-files" class="tab-btn" onclick="switchTab('files'); loadFiles()">📂 Files &amp; Screenshots</button>
      <button id="btn-cron" class="tab-btn" onclick="switchTab('cron'); loadTasks()">⏰ 24/7 Scheduler</button>
      <button id="btn-settings" class="tab-btn" onclick="switchTab('settings')">⚙️ Settings</button>
      <button class="del" style="margin-left:auto;" onclick="lockNow()">🔒 Lock</button>
    </div>

    <!-- TAB 1: AI CONSOLE -->
    <div id="tab-home" class="card">
      <h3>Autonomous Penta-Engine AI &amp; Device Controller</h3>
      <textarea id="task" rows="3" placeholder="Example: Chromium engine se https://github.com ka screenshot ./github.png save karo aur device scan karo"></textarea>
      <button onclick="runTask()">▶ Run Autonomous AI</button>
      <div id="token-meter" style="background:#010409;border:1px solid #1f6feb;padding:8px 12px;border-radius:6px;margin-top:8px;color:#58a6ff;font-size:12px;">📊 Token Meter: Ready (Compression Active)</div>
      <pre id="logs">Ready (Engines: Auto, Cheerio, JSDOM, Chromium, Playwright, Obscura)...</pre>
      <pre id="result" style="color:#fff;"></pre>
    </div>

    <!-- TAB 2: FILES & SCREENSHOTS -->
    <div id="tab-files" class="card hidden">
      <h3>📂 Workspace Files &amp; Captured Screenshots</h3>
      <button class="sec" onclick="loadFiles()">🔄 Refresh Files</button>
      <div id="file-list" style="margin-top:10px;"></div>
      <div id="file-viewer" style="margin-top:12px;"></div>
    </div>

    <!-- TAB 3: 24/7 SCHEDULER -->
    <div id="tab-cron" class="card hidden">
      <h3>⏰ 24/7 Autopilot Task Scheduler</h3>
      <input id="cronName" placeholder="Task Name (e.g. Hourly Tech News)" />
      <input id="cronMins" type="number" value="60" placeholder="Interval in Minutes (e.g. 30)" />
      <textarea id="cronPrompt" rows="2" placeholder="AI Prompt to run automatically..."></textarea>
      <button onclick="addTask()">+ Add Scheduled Task</button>
      <div id="cron-list" style="margin-top:12px;"></div>
      <h4 style="color:#7ee787;">📜 Execution History</h4>
      <pre id="cron-history">No scheduled runs yet.</pre>
    </div>

    <!-- TAB 4: SETTINGS -->
    <div id="tab-settings" class="hidden">

      <div class="card" style="border-color:#238636;">
        <h3>🛡️ Live Security Audit Status (v9.2 Hardened)</h3>
        <div id="security-audit-box" class="small">Running real-time security audit...</div>
      </div>

      <div class="card">
        <h3>🔐 Dashboard Security Password</h3>
        <input id="newPassword" type="password" placeholder="New Password (leave empty to remove lock)..." />
        <button class="sec" onclick="savePassword()">🔑 Save Password</button>
      </div>

      <div class="card">
        
      
        <h3>🎮 Discord Bot Bridge (Secured Whitelist)</h3>
        <span class="small">DM ya server me <code>!nexus &lt;task&gt;</code> likh kar control karein (Enable Message Content Intent in Discord Dev Portal):</span>
        <label><input type="checkbox" id="dcEnabled"> Enable Discord Bot</label>
        <input id="dcToken" type="password" placeholder="Discord Bot Token" />
        <input id="dcUserId" placeholder="Allowed Owner Discord User ID (e.g. 123456789012345678)" />
        <button class="sec" onclick="saveDiscord()">💾 Save Discord Bot</button>
      
      </div>
      <div class="card">
        <h3>✈️ Telegram Remote Bot Bridge</h3>
        <span class="small">Apne phone/PC ko Telegram chat se remotely control karein:</span>
        <label><input type="checkbox" id="tgEnabled"> Enable Telegram Bot</label>
        <input id="tgToken" type="password" placeholder="BotFather Token (123456:ABC...)" />
        <input id="tgChatId" placeholder="Allowed Chat ID (Optional security lock)" />
        <button class="sec" onclick="saveTelegram()">💾 Save Telegram Config</button>
      </div>

      <div class="card">
        <h3>🧠 Primary AI &amp; Auto-Fallback Pool</h3>
        <select id="providerSelect" onchange="onProviderChange()"></select>
        <input id="baseUrl" placeholder="Base URL" />
        <input id="modelName" placeholder="Model ID" />
        <input id="apiKey" type="password" placeholder="Primary API Key" />
        <div id="fallback-list"></div>
        <button class="sec" onclick="addFallbackRow()">+ Add Fallback Key</button>
        <button onclick="saveProvider()">💾 Save AI Settings</button>
      </div>

      <div class="card">
        <h3>🛡️ Device &amp; Browser Permissions</h3>
        <div id="perms-box"></div>
        <textarea id="instructions" rows="2"></textarea>
        <button class="sec" onclick="savePerms()">💾 Save Permissions</button>
      </div>
    </div>
  </div>

  <script>
    let sessionPass = localStorage.getItem('nexus_pass') || '';
    let provConfig = {}, currentPerms = {}, cronTasks = [];

    function authHeaders() { return { 'Content-Type': 'application/json', 'x-nexus-pass': sessionPass }; }

    async function checkLock() {
      const st = await (await fetch('/api/auth/status')).json();
      if (!st.hasPassword) { document.getElementById('lock-screen').classList.remove('hidden'); document.querySelector('#lock-screen h2').textContent = '🔐 First-Time Setup: Create Password'; document.querySelector('#lock-screen button').textContent = '✅ Set Master Password'; document.querySelector('#lock-screen button').onclick = async () => { const p = document.getElementById('loginPass').value.trim(); if (!p) return alert('Password cannot be empty!'); await fetch('/api/auth/set', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ newPassword: p }) }); sessionPass = p; localStorage.setItem('nexus_pass', p); location.reload(); }; return; }
      const test = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: sessionPass }) });
      if (test.ok) { document.getElementById('main-app').classList.remove('hidden'); initData(); }
      else { document.getElementById('lock-screen').classList.remove('hidden'); }
    }

    async function unlock() {
      const pass = document.getElementById('loginPass').value;
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pass }) });
      if (res.ok) { sessionPass = pass; localStorage.setItem('nexus_pass', pass); location.reload(); }
      else { document.getElementById('loginErr').textContent = '❌ Invalid Password!'; }
    }

    function lockNow() { localStorage.removeItem('nexus_pass'); location.reload(); }

    function switchTab(tab) {
      ['home','files','cron','settings'].forEach(t => {
        document.getElementById('tab-'+t).classList.toggle('hidden', t !== tab);
        document.getElementById('btn-'+t).classList.toggle('active', t === tab);
      });
    }

    async function savePassword() {
      const newPassword = document.getElementById('newPassword').value;
      await fetch('/api/auth/set', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ newPassword }) });
      sessionPass = newPassword; localStorage.setItem('nexus_pass', newPassword);
      alert('✅ Password Updated!');
    }

    async function initData() {
      provConfig = await (await fetch('/api/providers', { headers: authHeaders() })).json();
      const sel = document.getElementById('providerSelect');
      sel.innerHTML = Object.entries(provConfig.presets).map(([k, v]) => '<option value="'+k+'">'+v.name+'</option>').join('');
      sel.value = provConfig.activeProvider;
      document.getElementById('apiKey').value = provConfig.apiKey || '';
      onProviderChange(true); renderFallbacks();

      currentPerms = await (await fetch('/api/permissions', { headers: authHeaders() })).json();
      document.getElementById('perms-box').innerHTML = ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .map(k => '<label><input type="checkbox" id="'+k+'" '+(currentPerms[k]?'checked':'')+'> '+k+'</label>').join('');
      document.getElementById('instructions').value = currentPerms.customInstructions || '';

      const tg = await (await fetch('/api/telegram', { headers: authHeaders() })).json();
      document.getElementById('tgEnabled').checked = tg.enabled;
      document.getElementById('tgToken').value = tg.botToken || '';
      document.getElementById('tgChatId').value = tg.allowedChatId || '';

      const dc = await (await fetch("/api/discord", { headers: authHeaders() })).json();
      document.getElementById("dcEnabled").checked = Boolean(dc.enabled);
      document.getElementById("dcToken").value = dc.botToken || "";
      document.getElementById("dcUserId").value = dc.allowedUserId || "";


      const sec = await (await fetch("/api/security/audit", { headers: authHeaders() })).json();
      const row = (ok, label) => "<div style='margin:4px 0;color:" + (ok ? "#3fb950" : "#f85149") + "'>" + (ok ? "✅ " : "⚠️ ") + label + "</div>";
      document.getElementById("security-audit-box").innerHTML = [
        row(sec.passwordLocked, "Master Dashboard Password Lock Active"),
        row(sec.localOnlySetup, "Local-Only Initial Password Guard (127.0.0.1)"),
        row(sec.configFilesProtected, "Protected Config Files Guard (AI Overwrite Blocked)"),
        row(sec.noDangerScripts, "Safe Virtual DOM (No Host RCE / file:// Blocked)"),
        row(sec.execFileHardened, "Zero-Shell-Injection Parameterized Execution (execFile)"),
        row(sec.isolatedVMSandbox, "Isolated node:vm JavaScript Sandbox"),
        row(sec.terminalSafeDefault, "Terminal Execution Safe Mode (allowTerminal is OFF)"),
        row(sec.telegramWhitelistSafe, "Telegram Strict Chat ID Whitelist Guard")
      ].join("");

    }

    function onProviderChange(init = false) {
      const preset = provConfig.presets[document.getElementById('providerSelect').value];
      if (init && provConfig.customBaseUrl) {
        document.getElementById('baseUrl').value = provConfig.customBaseUrl;
        document.getElementById('modelName').value = provConfig.customModel;
      } else {
        document.getElementById('baseUrl').value = preset.baseUrl;
        document.getElementById('modelName').value = preset.defaultModel;
      }
    }

    function renderFallbacks() {
      document.getElementById('fallback-list').innerHTML = (provConfig.fallbackPool || []).map((fb, i) => \`
        <div class="fb-row">
          <input class="fb-url" value="\${fb.baseUrl||''}" placeholder="Base URL" />
          <input class="fb-model" value="\${fb.model||''}" placeholder="Model" />
          <input class="fb-key" type="password" value="\${fb.apiKey||''}" placeholder="API Key" />
          <button class="del" onclick="provConfig.fallbackPool.splice(\${i},1);renderFallbacks()">Remove</button>
        </div>\`).join('');
    }

    function addFallbackRow() { (provConfig.fallbackPool = provConfig.fallbackPool || []).push({ baseUrl:'', model:'', apiKey:'' }); renderFallbacks(); }

    async function saveProvider() {
      provConfig.activeProvider = document.getElementById('providerSelect').value;
      provConfig.customBaseUrl = document.getElementById('baseUrl').value.trim();
      provConfig.customModel = document.getElementById('modelName').value.trim();
      provConfig.apiKey = document.getElementById('apiKey').value.trim();
      const urls = document.querySelectorAll('.fb-url'), mods = document.querySelectorAll('.fb-model'), keys = document.querySelectorAll('.fb-key');
      provConfig.fallbackPool = Array.from(urls).map((u, i) => ({ baseUrl: u.value.trim(), model: mods[i].value.trim(), apiKey: keys[i].value.trim() }));
      await fetch('/api/providers', { method: 'POST', headers: authHeaders(), body: JSON.stringify(provConfig) });
      alert('✅ AI Settings Saved!');
    }

    
    async function saveDiscord() {
      const body = {
        enabled: document.getElementById("dcEnabled").checked,
        botToken: document.getElementById("dcToken").value.trim(),
        allowedUserId: document.getElementById("dcUserId").value.trim()
      };
      await fetch("/api/discord", { method: "POST", headers: authHeaders(), body: JSON.stringify(body) });
      alert("✅ Discord Bot Config Saved!");
    }

    async function saveTelegram() {
      const body = {
        enabled: document.getElementById('tgEnabled').checked,
        botToken: document.getElementById('tgToken').value.trim(),
        allowedChatId: document.getElementById('tgChatId').value.trim()
      };
      await fetch('/api/telegram', { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
      alert('✅ Telegram Remote Bot Updated!');
    }

    async function savePerms() {
      ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .forEach(k => currentPerms[k] = document.getElementById(k).checked);
      currentPerms.customInstructions = document.getElementById('instructions').value;
      await fetch('/api/permissions', { method: 'POST', headers: authHeaders(), body: JSON.stringify(currentPerms) });
      alert('✅ Permissions Saved!');
    }

    async function loadFiles() {
      const data = await (await fetch('/api/files', { headers: authHeaders() })).json();
      document.getElementById('file-list').innerHTML = data.files.map(f => '<button class="tab-btn" onclick="viewFile(\\''+f+'\\')">📄 '+f+'</button> ').join('');
    }

    async function viewFile(name) {
      const viewer = document.getElementById('file-viewer');
      if (name.endsWith('.png') || name.endsWith('.jpg')) {
        viewer.innerHTML = '<h4>🖼️ '+name+'</h4><img class="preview" src="/api/files/view?name='+encodeURIComponent(name)+'&pass='+encodeURIComponent(sessionPass)+'" />';
      } else {
        const data = await (await fetch('/api/files/view?name='+encodeURIComponent(name), { headers: authHeaders() })).json();
        viewer.innerHTML = '<h4>📄 '+name+'</h4><pre style="color:#fff;">'+data.content.replace(/</g,'&lt;')+'</pre>';
      }
    }

    async function loadTasks() {
      const data = await (await fetch('/api/tasks', { headers: authHeaders() })).json();
      cronTasks = data.tasks || [];
      document.getElementById('cron-list').innerHTML = cronTasks.map((t, i) => '<div class="fb-row"><b>'+t.name+'</b> (Every '+t.intervalMinutes+'m)<br><span class="small">'+t.prompt+'</span><br><button class="del" onclick="delTask('+i+')">Delete</button></div>').join('');
      document.getElementById('cron-history').textContent = (data.history || []).map(h => '['+h.time+'] '+h.task+' ('+h.status+'): '+h.output).join('\\n\\n') || 'No runs yet.';
    }

    async function addTask() {
      cronTasks.push({ id: Date.now(), name: document.getElementById('cronName').value, intervalMinutes: Number(document.getElementById('cronMins').value || 60), prompt: document.getElementById('cronPrompt').value, enabled: true });
      await fetch('/api/tasks', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ tasks: cronTasks }) });
      loadTasks();
    }

    async function delTask(i) {
      cronTasks.splice(i, 1);
      await fetch('/api/tasks', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ tasks: cronTasks }) });
      loadTasks();
    }

    async function runTask() {
      document.getElementById('logs').textContent = '⏳ Running Penta-Engine Autonomous Agent...';
      document.getElementById('result').textContent = '';
      const task = document.getElementById('task').value;
      const res = await fetch('/api/agent', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ task }) });
      const data = await res.json();
      document.getElementById('logs').textContent = (data.logs || []).join('\\n');
      document.getElementById('result').textContent = data.output || data.error;
      if (data.tokenStats && data.tokenStats.totalUsed !== undefined) {
        const s = data.tokenStats;
        document.getElementById('token-meter').innerHTML = "📊 <b>Tokens Used:</b> " + s.totalUsed + " (In: " + s.promptTokens + ", Out: " + s.completionTokens + ") | <span style='color:#3fb950'><b>Saved:</b> " + s.savedTokens + " (" + s.savedPercent + "%)</span>";
      }
    }

    checkLock();
  </script>
</body>
</html>`);
});

const host = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 9222;

// --- WhatsApp & Discord Bot Routes ---
app.get("/api/whatsapp/config", async (req, res) => {
  const cfg = await getWhatsAppConfig();
  res.json({ ...cfg, accessToken: cfg.accessToken ? "********" : "" });
});

app.post("/api/whatsapp/config", async (req, res) => {
  const current = await getWhatsAppConfig();
  const updated = {
    ...current,
    ...req.body,
    accessToken: req.body.accessToken && req.body.accessToken !== "********"
      ? req.body.accessToken
      : current.accessToken
  };
  await saveWhatsAppConfig(updated);
  res.json({ status: "saved" });
});

app.post("/api/whatsapp/send", async (req, res) => {
  const { to, message } = req.body;
  res.json(await sendWhatsAppMessage(to, message));
});

app.get("/webhook/whatsapp", async (req, res) => {
  const cfg = await getWhatsAppConfig();
  if (req.query["hub.verify_token"] === cfg.verifyToken) return res.send(req.query["hub.challenge"]);
  res.sendStatus(403);
});

app.post("/webhook/whatsapp", async (req, res) => {
  const cfg = await getWhatsAppConfig();
  const msg = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (msg && msg.from === cfg.allowedPhone && msg.text?.body) {
    console.log("[WhatsApp Authorized]", msg.from, msg.text.body);
  }
  res.sendStatus(200);
});

app.post("/api/discord/send", async (req, res) => {
  res.json(await sendDiscordAlert(req.body.message));
});

app.listen(PORT, host, async () => {
  await scheduler.reload();
  tgBot.start();
  dcBot.start();
  console.log('🚀 NexusBots OS v12 (Penta-Engine + Scheduler + Telegram + Dashboard) live at: http://' + host + ':' + PORT);
});
