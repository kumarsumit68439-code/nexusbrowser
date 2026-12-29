#!/usr/bin/env node
import readline from 'readline';
import { NexusEngine } from './engine.js';
import { NexusDeviceController } from './device_controller.js';
import { MiniComputer } from './minicomputer.js';

const browser = new NexusEngine();
const device = new NexusDeviceController();
const pc = new MiniComputer();

const rl = readline.createInterface({ input: process.stdin, terminal: false });

function send(id, result, error = null) {
  const msg = { jsonrpc: '2.0', id };
  if (error) msg.error = { code: -32000, message: error };
  else msg.result = result;
  process.stdout.write(JSON.stringify(msg) + '\n');
}

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }

  const { id, method, params } = req;

  try {
    if (method === 'initialize') {
      return send(id, {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'nexusbrowser-mcp', version: '3.0.0' },
        capabilities: { tools: {} }
      });
    }

    if (method === 'tools/list') {
      return send(id, {
        tools: [
          { name: 'browser_fetch', description: 'Fetch URL as Markdown & forms', inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
          { name: 'browser_submit_form', description: 'Auto-fill and submit form', inputSchema: { type: 'object', properties: { formIndex: { type: 'number' }, fields: { type: 'object' } }, required: ['fields'] } },
          { name: 'web_search', description: 'Search web via DuckDuckGo', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
          { name: 'scan_device', description: 'Scan device hardware & battery', inputSchema: { type: 'object', properties: {} } },
          { name: 'terminal_exec', description: 'Run Termux/OS command', inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] } }
        ]
      });
    }

    if (method === 'tools/call') {
      const { name, arguments: args } = params;
      let out;
      if (name === 'browser_fetch') out = await browser.fetchPage(args.url);
      else if (name === 'browser_submit_form') out = await browser.submitForm(args);
      else if (name === 'web_search') out = await browser.searchWeb(args.query);
      else if (name === 'scan_device') out = await device.scanSystem(args || {});
      else if (name === 'terminal_exec') out = await pc.runCommand(args.command);
      else throw new Error(`Unknown MCP tool: ${name}`);

      return send(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
    }
  } catch (err) {
    if (id !== undefined) send(id, null, err.message);
  }
});
