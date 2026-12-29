import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

const app = express();
app.use(express.json());

// Get Provider Config
app.get('/api/providers', async (req, res) => {
  const data = await fs.readFile('./providers.json', 'utf-8');
  res.json(JSON.parse(data));
});

// Save Provider Config
app.post('/api/providers', async (req, res) => {
  await fs.writeFile('./providers.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

// Get Permissions
app.get('/api/permissions', async (req, res) => {
  const data = await fs.readFile('./permissions.json', 'utf-8');
  res.json(JSON.parse(data));
});

// Update Permissions
app.post('/api/permissions', async (req, res) => {
  await fs.writeFile('./permissions.json', JSON.stringify(req.body, null, 2));
  res.json({ status: 'saved' });
});

// Run Autonomous AI Agent
app.post('/api/agent', async (req, res) => {
  const { task } = req.body;
  const logs = [];
  try {
    const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
    const preset = provData.presets[provData.activeProvider] || {};

    const finalBaseUrl = provData.customBaseUrl || preset.baseUrl || process.env.NEXUS_BASE_URL;
    const finalModel = provData.customModel || preset.defaultModel || process.env.NEXUS_MODEL;
    const finalApiKey = provData.apiKey || process.env.NEXUS_API_KEY;

    const agent = new NexusAgent({
      apiKey: finalApiKey,
      baseUrl: finalBaseUrl,
      model: finalModel, fallbackPool: provData.fallbackPool || []
    });

    logs.push(`🔌 Connected to [${provData.activeProvider.toUpperCase()}] | Model: ${finalModel}`);
    const output = await agent.run(task, (log) => logs.push(log));
    res.json({ status: 'success', logs, output });
  } catch (err) {
    res.status(500).json({ status: 'error', logs, error: err.message });
  }
});

// Web UI
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NexusBrowser OS v2.5 - Universal AI Mini-Computer</title>
  <style>
    body { background: #0d1117; color: #c9d1d9; font-family: monospace; padding: 16px; max-width: 820px; margin: auto; }
    h2 { color: #58a6ff; }
    h3 { margin-top: 0; color: #79c0ff; }
    textarea, input, select { width: 100%; background: #010409; color: #fff; border: 1px solid #30363d; padding: 10px; border-radius: 6px; margin: 6px 0; box-sizing: border-box; font-family: monospace; }
    button { background: #238636; color: #fff; border: none; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-weight: bold; margin-top: 6px; }
    button.sec { background: #1f6feb; }
    .card { background: #161b22; border: 1px solid #30363d; padding: 14px; border-radius: 8px; margin-bottom: 16px; }
    label { display: inline-block; margin-right: 12px; margin-top: 6px; }
    pre { background: #010409; padding: 12px; border-radius: 6px; overflow-x: auto; white-space: pre-wrap; color: #7ee787; border: 1px solid #21262d; }
    .small { font-size: 12px; color: #8b949e; }
  </style>
</head>
<body>
  <h2>⚡ NexusBrowser v2.5 — Universal AI Mini-Computer</h2>

  <div class="card">
    <h3>1. AI Provider & Model Settings (All Providers + Custom)</h3>
    <span class="small">Select AI Provider:</span>
    <select id="providerSelect" onchange="onProviderChange()"></select>

    <span class="small">API Base URL (Auto-filled or enter Custom URL):</span>
    <input id="baseUrl" placeholder="https://groq.com" />

    <span class="small">Model Name (Any model ID supported by your provider):</span>
    <input id="modelName" placeholder="llama-3.3-70b-versatile / gemini-2.5-flash / gpt-4o" />

    <span class="small">API Key:</span>
    <input id="apiKey" type="password" placeholder="sk-... / gsk_... / AIza..." />

    <button class="sec" onclick="saveProvider()">💾 Save AI Provider & Model</button>
  </div>

  <div class="card">
    <h3>2. Autonomous AI Command Center</h3>
    <textarea id="task" rows="3" placeholder="Example: Web par latest tech news search karo, top link fetch karo, aur summary ko ~/news.txt file me write karo"></textarea>
    <button onclick="runTask()">▶ Execute AI Agent</button>
    <pre id="logs">Ready...</pre>
    <pre id="result" style="color:#fff;"></pre>
  </div>

  <div class="card">
    <h3>3. Mini-Computer Permissions & Custom Instructions</h3>
    <div id="perms-box"></div>
    <textarea id="instructions" rows="3"></textarea>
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

    async function saveProvider() {
      provConfig.activeProvider = document.getElementById('providerSelect').value;
      provConfig.customBaseUrl = document.getElementById('baseUrl').value.trim();
      provConfig.customModel = document.getElementById('modelName').value.trim();
      provConfig.apiKey = document.getElementById('apiKey').value.trim();
      await fetch('/api/providers', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(provConfig) });
      alert('AI Provider & Model Saved!');
    }

    async function savePerms() {
      ['allowBrowser','allowSearch','allowTerminal','allowFileRead','allowFileWrite','allowFileDelete','allowAppControl','allowSystemScan','allowPhoneCall']
        .forEach(k => currentPerms[k] = document.getElementById(k).checked);
      currentPerms.customInstructions = document.getElementById('instructions').value;
      await fetch('/api/permissions', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(currentPerms) });
      alert('Permissions Updated!');
    }

    async function runTask() {
      document.getElementById('logs').textContent = '⏳ Running autonomous agent...';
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

const PORT = process.env.PORT || 9222;
app.listen(PORT, '127.0.0.1', () => {
  console.log("🚀 NexusBrowser v2.5 live at: http://127.0.0.1:" + PORT);
});
