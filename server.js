import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

const app = express();
app.use(express.json());

async function getAuth() {
  try {
    return JSON.parse(await fs.readFile('./auth.json', 'utf-8'));
  } catch {
    return { password: '' };
  }
}

// Password Verification Middleware for all /api/* routes (except auth check/login)
app.use('/api', async (req, res, next) => {
  if (req.path === '/auth/status' || req.path === '/auth/login') return next();
  const auth = await getAuth();
  if (!auth.password) return next(); // No password set yet -> allow access

  const provided = req.headers['x-nexus-pass'] || '';
  if (provided !== auth.password) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Password' });
  }
  next();
});

// Auth Status & Login
app.get('/api/auth/status', async (req, res) => {
  const auth = await getAuth();
  res.json({ hasPassword: Boolean(auth.password) });
});

app.post('/api/auth/login', async (req, res) => {
  const { password } = req.body;
  const auth = await getAuth();
  if (!auth.password || password === auth.password) {
    return res.json({ status: 'ok' });
  }
  res.status(401).json({ error: 'Galat Password!' });
});

// Set or Change Password from Settings
app.post('/api/auth/set', async (req, res) => {
  const { newPassword } = req.body;
  await fs.writeFile('./auth.json', JSON.stringify({ password: (newPassword || '').trim() }, null, 2));
  res.json({ status: 'saved', hasPassword: Boolean((newPassword || '').trim()) });
});

// Providers & Fallbacks
app.get('/api/providers', async (req, res) => {
  const data = await fs.readFile('./providers.json', 'utf-8');
  res.json(JSON.parse(data));
});

app.post('/api/providers', async (req, res) => {
  await fs.writeFile('./providers.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

// Permissions
app.get('/api/permissions', async (req, res) => {
  const data = await fs.readFile('./permissions.json', 'utf-8');
  res.json(JSON.parse(data));
});

app.post('/api/permissions', async (req, res) => {
  await fs.writeFile('./permissions.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

// Autonomous AI Agent
app.post('/api/agent', async (req, res) => {
  const { task } = req.body;
  const logs = [];
  try {
    const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
    const preset = provData.presets[provData.activeProvider] || {};

    const finalBaseUrl = provData.customBaseUrl || preset.baseUrl || process.env.NEXUS_BASE_URL;
    const finalModel = provData.customModel || preset.defaultModel || process.env.NEXUS_MODEL;
    const finalApiKey = provData.apiKey || process.env.NEXUS_API_KEY;
    const activeFallbacks = (provData.fallbackPool || []).filter(f => f.apiKey && f.apiKey.trim() !== '');

    const agent = new NexusAgent({
      apiKey: finalApiKey,
      baseUrl: finalBaseUrl,
      model: finalModel,
      fallbackPool: activeFallbacks
    });

    logs.push(`🔌 Primary: [${provData.activeProvider.toUpperCase()}] ${finalModel} | Fallbacks Ready: ${activeFallbacks.length}`);
    const output = await agent.run(task, (log) => logs.push(log));
    res.json({ status: 'success', logs, output });
  } catch (err) {
    res.status(500).json({ status: 'error', logs, error: err.message });
  }
});

// Dashboard UI with Lock Screen & Settings Tab
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NexusBots OS v3.3 - Secured AI Mini-Computer</title>
  <style>
    body { background: #0d1117; color: #c9d1d9; font-family: monospace; padding: 16px; max-width: 860px; margin: auto; }
    h2 { color: #58a6ff; margin-bottom: 8px; }
    h3 { margin-top: 0; color: #79c0ff; }
    textarea, input, select { width: 100%; background: #010409; color: #fff; border: 1px solid #30363d; padding: 10px; border-radius: 6px; margin: 5px 0; box-sizing: border-box; font-family: monospace; }
    button { background: #238636; color: #fff; border: none; padding: 10px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; margin-top: 6px; }
    button.sec { background: #1f6feb; }
    button.del { background: #da3633; padding: 6px 10px; font-size: 12px; }
    .tabs { display: flex; gap: 8px; margin-bottom: 16px; }
    .tab-btn { background: #21262d; border: 1px solid #30363d; }
    .tab-btn.active { background: #1f6feb; border-color: #58a6ff; }
    .card { background: #161b22; border: 1px solid #30363d; padding: 14px; border-radius: 8px; margin-bottom: 16px; }
    .fb-row { background: #0d1117; border: 1px solid #30363d; padding: 10px; border-radius: 6px; margin-top: 8px; }
    label { display: inline-block; margin-right: 12px; margin-top: 6px; }
    pre { background: #010409; padding: 12px; border-radius: 6px; overflow-x: auto; white-space: pre-wrap; color: #7ee787; border: 1px solid #21262d; }
    .small { font-size: 12px; color: #8b949e; }
    .hidden { display: none; }
    #lock-screen { max-width: 400px; margin: 60px auto; text-align: center; }
  </style>
</head>
<body>

  <!-- LOCK SCREEN -->
  <div id="lock-screen" class="card hidden">
    <h2>🔒 NexusBots OS Locked</h2>
    <p class="small">Dashboard open karne ke liye apna password dalein:</p>
    <input id="loginPass" type="password" placeholder="Enter Password..." onkeydown="if(event.key==='Enter') unlock()" />
    <button onclick="unlock()">🔓 Unlock Dashboard</button>
    <p id="loginErr" style="color:#f85149;"></p>
  </div>

  <!-- MAIN APP -->
  <div id="main-app" class="hidden">
    <h2>⚡ NexusBots OS v3.3 — AI Mini-Computer</h2>
    <div class="tabs">
      <button id="tab-home-btn" class="tab-btn active" onclick="switchTab('home')">🤖 AI Command Center</button>
      <button id="tab-settings-btn" class="tab-btn" onclick="switchTab('settings')">⚙️ Settings (Password, AI & Permissions)</button>
      <button class="del" style="margin-left:auto;" onclick="lockNow()">🔒 Lock</button>
    </div>

    <!-- HOME TAB -->
    <div id="tab-home">
      <div class="card">
        <h3>Autonomous AI Agent & Device Controller</h3>
        <textarea id="task" rows="3" placeholder="Example: Scan my device, search latest AI news, and save summary to ~/report.txt"></textarea>
        <button onclick="runTask()">▶ Run Autonomous AI</button>
        <pre id="logs">Ready...</pre>
        <pre id="result" style="color:#fff;"></pre>
      </div>
    </div>

    <!-- SETTINGS TAB -->
    <div id="tab-settings" class="hidden">
      <div class="card">
        <h3>🔐 Dashboard Security Password</h3>
        <span class="small">Apna custom password set karein. Set karne ke baad dashboard aur Cloudflare remote link isi password se khulega (Khali chhod kar save karne par lock hat jayega):</span>
        <input id="newPassword" type="password" placeholder="Naya Password likhein..." />
        <button class="sec" onclick="savePassword()">🔑 Set / Update Password</button>
      </div>

      <div class="card">
        <h3>🧠 Primary AI Provider & Auto-Fallback Pool</h3>
        <span class="small">Primary Provider:</span>
        <select id="providerSelect" onchange="onProviderChange()"></select>
        <input id="baseUrl" placeholder="Base URL" />
        <input id="modelName" placeholder="Model ID" />
        <input id="apiKey" type="password" placeholder="Primary API Key" />

        <h4 style="color:#d2a8ff; margin-bottom:4px;">🔄 Backup Fallback Keys</h4>
        <div id="fallback-list"></div>
        <button class="sec" onclick="addFallbackRow()">+ Add Fallback Key</button>
        <button onclick="saveProvider()">💾 Save AI Settings</button>
      </div>

      <div class="card">
        <h3>🛡️ Device & Browser Permissions</h3>
        <div id="perms-box"></div>
        <textarea id="instructions" rows="2"></textarea>
        <button class="sec" onclick="savePerms()">💾 Save Permissions</button>
      </div>
    </div>
  </div>

  <script>
    let sessionPass = localStorage.getItem('nexus_pass') || '';
    let provConfig = {};
    let currentPerms = {};

    function authHeaders() {
      return { 'Content-Type': 'application/json', 'x-nexus-pass': sessionPass };
    }

    async function checkLock() {
      const st = await (await fetch('/api/auth/status')).json();
      if (!st.hasPassword) {
        document.getElementById('main-app').classList.remove('hidden');
        initData();
        return;
      }
      const test = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: sessionPass })
      });
      if (test.ok) {
        document.getElementById('main-app').classList.remove('hidden');
        initData();
      } else {
        document.getElementById('lock-screen').classList.remove('hidden');
      }
    }

    async function unlock() {
      const pass = document.getElementById('loginPass').value;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pass })
      });
      if (res.ok) {
        sessionPass = pass;
        localStorage.setItem('nexus_pass', pass);
        document.getElementById('lock-screen').classList.add('hidden');
        document.getElementById('main-app').classList.remove('hidden');
        initData();
      } else {
        document.getElementById('loginErr').textContent = '❌ Galat Password! Dobara koshish karein.';
      }
    }

    function lockNow() {
      localStorage.removeItem('nexus_pass');
      location.reload();
    }

    function switchTab(tab) {
      document.getElementById('tab-home').classList.toggle('hidden', tab !== 'home');
      document.getElementById('tab-settings').classList.toggle('hidden', tab !== 'settings');
      document.getElementById('tab-home-btn').classList.toggle('active', tab === 'home');
      document.getElementById('tab-settings-btn').classList.toggle('active', tab === 'settings');
    }

    async function savePassword() {
      const newPassword = document.getElementById('newPassword').value;
      const res = await fetch('/api/auth/set', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ newPassword })
      });
      if (res.ok) {
        sessionPass = newPassword;
        localStorage.setItem('nexus_pass', newPassword);
        alert(newPassword ? '✅ Password Set! Ab dashboard isi password se khulega.' : '🔓 Password Removed!');
      }
    }

    async function initData() {
      const pRes = await fetch('/api/providers', { headers: authHeaders() });
      provConfig = await pRes.json();
      const sel = document.getElementById('providerSelect');
      sel.innerHTML = Object.entries(provConfig.presets)
        .map(([key, val]) => '<option value="'+key+'">'+val.name+'</option>').join('');
      sel.value = provConfig.activeProvider;
      document.getElementById('apiKey').value = provConfig.apiKey || '';
      onProviderChange(true);
      renderFallbacks();

      const permRes = await fetch('/api/permissions', { headers: authHeaders() });
      currentPerms = await permRes.json();
      document.getElementById('perms-box').innerHTML = ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .map(k => '<label><input type="checkbox" id="'+k+'" '+(currentPerms[k]?'checked':'')+'> '+k+'</label>').join('');
      document.getElementById('instructions').value = currentPerms.customInstructions || '';
    }

    function onProviderChange(initial = false) {
      const key = document.getElementById('providerSelect').value;
      const preset = provConfig.presets[key];
      if (initial && provConfig.customBaseUrl) {
        document.getElementById('baseUrl').value = provConfig.customBaseUrl;
        document.getElementById('modelName').value = provConfig.customModel;
      } else {
        document.getElementById('baseUrl').value = preset.baseUrl;
        document.getElementById('modelName').value = preset.defaultModel;
      }
    }

    function renderFallbacks() {
      const list = document.getElementById('fallback-list');
      const pool = provConfig.fallbackPool || [];
      list.innerHTML = pool.map((fb, idx) => \`
        <div class="fb-row">
          <span class="small">Fallback #\${idx + 1}</span>
          <input class="fb-url" value="\${fb.baseUrl || ''}" placeholder="Base URL" />
          <input class="fb-model" value="\${fb.model || ''}" placeholder="Model ID" />
          <input class="fb-key" type="password" value="\${fb.apiKey || ''}" placeholder="Backup API Key" />
          <button class="del" onclick="removeFallback(\${idx})">Remove</button>
        </div>
      \`).join('');
    }

    function addFallbackRow() {
      if (!provConfig.fallbackPool) provConfig.fallbackPool = [];
      provConfig.fallbackPool.push({ baseUrl: '', model: '', apiKey: '' });
      renderFallbacks();
    }

    function removeFallback(idx) {
      provConfig.fallbackPool.splice(idx, 1);
      renderFallbacks();
    }

    async function saveProvider() {
      provConfig.activeProvider = document.getElementById('providerSelect').value;
      provConfig.customBaseUrl = document.getElementById('baseUrl').value.trim();
      provConfig.customModel = document.getElementById('modelName').value.trim();
      provConfig.apiKey = document.getElementById('apiKey').value.trim();

      const urls = document.querySelectorAll('.fb-url');
      const models = document.querySelectorAll('.fb-model');
      const keys = document.querySelectorAll('.fb-key');
      provConfig.fallbackPool = Array.from(urls).map((u, i) => ({
        name: 'Fallback ' + (i + 1),
        baseUrl: u.value.trim(),
        model: models[i].value.trim(),
        apiKey: keys[i].value.trim()
      }));

      await fetch('/api/providers', { method: 'POST', headers: authHeaders(), body: JSON.stringify(provConfig) });
      alert('✅ AI Providers & Fallbacks Saved!');
    }

    async function savePerms() {
      ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .forEach(k => currentPerms[k] = document.getElementById(k).checked);
      currentPerms.customInstructions = document.getElementById('instructions').value;
      await fetch('/api/permissions', { method: 'POST', headers: authHeaders(), body: JSON.stringify(currentPerms) });
      alert('✅ Permissions Updated!');
    }

    async function runTask() {
      document.getElementById('logs').textContent = '⏳ Executing autonomous agent...';
      document.getElementById('result').textContent = '';
      const task = document.getElementById('task').value;
      const res = await fetch('/api/agent', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ task }) });
      const data = await res.json();
      document.getElementById('logs').textContent = (data.logs || []).join('\\n');
      document.getElementById('result').textContent = data.output || data.error;
    }

    checkLock();
  </script>
</body>
</html>`);
});

const host = ['127', '0', '0', '1'].join('.');
const PORT = process.env.PORT || 9222;
app.listen(PORT, host, () => {
  console.log('🚀 NexusBots OS v3.3 (Secured) live at: http://' + host + ':' + PORT);
});
