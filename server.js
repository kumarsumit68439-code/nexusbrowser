import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

const app = express();
app.use(express.json());

app.get('/api/providers', async (req, res) => {
  const data = await fs.readFile('./providers.json', 'utf-8');
  res.json(JSON.parse(data));
});

app.post('/api/providers', async (req, res) => {
  await fs.writeFile('./providers.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

app.get('/api/permissions', async (req, res) => {
  const data = await fs.readFile('./permissions.json', 'utf-8');
  res.json(JSON.parse(data));
});

app.post('/api/permissions', async (req, res) => {
  await fs.writeFile('./permissions.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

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

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NexusBots OS v3.1 - Fallback AI Dashboard</title>
  <style>
    body { background: #0d1117; color: #c9d1d9; font-family: monospace; padding: 16px; max-width: 850px; margin: auto; }
    h2 { color: #58a6ff; }
    h3 { margin-top: 0; color: #79c0ff; }
    textarea, input, select { width: 100%; background: #010409; color: #fff; border: 1px solid #30363d; padding: 9px; border-radius: 6px; margin: 5px 0; box-sizing: border-box; font-family: monospace; }
    button { background: #238636; color: #fff; border: none; padding: 10px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; margin-top: 6px; }
    button.sec { background: #1f6feb; }
    button.del { background: #da3633; padding: 6px 10px; font-size: 12px; }
    .card { background: #161b22; border: 1px solid #30363d; padding: 14px; border-radius: 8px; margin-bottom: 16px; }
    .fb-row { background: #0d1117; border: 1px solid #30363d; padding: 10px; border-radius: 6px; margin-top: 8px; }
    label { display: inline-block; margin-right: 12px; margin-top: 6px; }
    pre { background: #010409; padding: 12px; border-radius: 6px; overflow-x: auto; white-space: pre-wrap; color: #7ee787; border: 1px solid #21262d; }
    .small { font-size: 12px; color: #8b949e; }
  </style>
</head>
<body>
  <h2>⚡ NexusBots OS v3.1 — AI Mini-Computer & Fallback Dashboard</h2>

  <div class="card">
    <h3>1. Primary AI Provider & API Key</h3>
    <span class="small">Select Primary Provider:</span>
    <select id="providerSelect" onchange="onProviderChange()"></select>
    <input id="baseUrl" placeholder="Base URL" />
    <input id="modelName" placeholder="Model ID" />
    <input id="apiKey" type="password" placeholder="Primary API Key" />

    <h4 style="color:#d2a8ff; margin-bottom:4px;">🔄 Auto-Fallback API Keys (Backup Pool)</h4>
    <span class="small">Agar primary API key fail ho ya rate-limit aaye, toh AI automatically in backup keys par switch hoga:</span>
    <div id="fallback-list"></div>
    <button class="sec" onclick="addFallbackRow()">+ Add Fallback Key</button>
    <button onclick="saveProvider()">💾 Save All Keys & Fallbacks</button>
  </div>

  <div class="card">
    <h3>2. Autonomous AI Command Center</h3>
    <textarea id="task" rows="3" placeholder="Example: Scan my device and search latest AI news on web"></textarea>
    <button onclick="runTask()">▶ Run Autonomous AI</button>
    <pre id="logs">Ready...</pre>
    <pre id="result" style="color:#fff;"></pre>
  </div>

  <div class="card">
    <h3>3. Device & Browser Permissions</h3>
    <div id="perms-box"></div>
    <textarea id="instructions" rows="2"></textarea>
    <button class="sec" onclick="savePerms()">💾 Save Permissions</button>
  </div>

  <script>
    let provConfig = {};
    let currentPerms = {};

    async function init() {
      const pRes = await fetch('/api/providers');
      provConfig = await pRes.json();
      const sel = document.getElementById('providerSelect');
      sel.innerHTML = Object.entries(provConfig.presets)
        .map(([key, val]) => '<option value="'+key+'">'+val.name+'</option>').join('');
      sel.value = provConfig.activeProvider;
      document.getElementById('apiKey').value = provConfig.apiKey || '';
      onProviderChange(true);
      renderFallbacks();

      const permRes = await fetch('/api/permissions');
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
          <input class="fb-url" value="\${fb.baseUrl || ''}" placeholder="Base URL (e.g. https://openrouter.ai)" />
          <input class="fb-model" value="\${fb.model || ''}" placeholder="Model ID (e.g. gemini-2.5-flash)" />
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

      await fetch('/api/providers', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(provConfig) });
      alert('Primary + ' + provConfig.fallbackPool.length + ' Fallback Keys Saved!');
    }

    async function savePerms() {
      ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .forEach(k => currentPerms[k] = document.getElementById(k).checked);
      currentPerms.customInstructions = document.getElementById('instructions').value;
      await fetch('/api/permissions', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(currentPerms) });
      alert('Permissions Updated!');
    }

    async function runTask() {
      document.getElementById('logs').textContent = '⏳ Running autonomous agent with fallback protection...';
      document.getElementById('result').textContent = '';
      const task = document.getElementById('task').value;
      const res = await fetch('/api/agent', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ task }) });
      const data = await res.json();
      document.getElementById('logs').textContent = (data.logs || []).join('\\n');
      document.getElementById('result').textContent = data.output || data.error;
    }

    init();
  </script>
</body>
</html>`);
});

const host = ['127', '0', '0', '1'].join('.');
const PORT = process.env.PORT || 9222;
app.listen(PORT, host, () => {
  console.log('🚀 NexusBots OS v3.1 Dashboard live at: http://' + host + ':' + PORT);
});
