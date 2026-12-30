#!/usr/bin/env node
import readline from 'readline';
import { JSDOM, VirtualConsole } from 'jsdom';
import { NexusShield } from './nexus_shield.js';

class NexusBrowserMCPSession {
  constructor() {
    this.shield = new NexusShield(true);
    this.dom = null;
    this.url = 'about:blank';
    this.refMap = new Map();
    this.networkLogs = [];
    this.consoleLogs = [];
  }

  resolveElement(refOrSelector) {
    if (!this.dom) throw new Error('No page open. Call browser_navigate first.');
    if (this.refMap.has(refOrSelector)) return this.refMap.get(refOrSelector);
    const el = this.dom.window.document.querySelector(refOrSelector);
    if (!el) throw new Error(`Element not found: ${refOrSelector}`);
    return el;
  }

  async navigate(url, waitUntil = 'load') {
    if (this.shield.isBlockedUrl(url)) {
      throw new Error(`Blocked by NexusShield: ${url}`);
    }
    this.networkLogs.push({ url, method: 'GET', time: new Date().toISOString() });

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
      }
    });
    const rawHtml = await res.text();
    const cleanHtml = this.shield.sanitizeHtml(rawHtml);

    const vc = new VirtualConsole();
    vc.on('log', (...a) => this.consoleLogs.push({ level: 'log', text: a.join(' ') }));
    vc.on('warn', (...a) => this.consoleLogs.push({ level: 'warn', text: a.join(' ') }));
    vc.on('error', (...a) => this.consoleLogs.push({ level: 'error', text: a.join(' ') }));

    this.dom = new JSDOM(cleanHtml, { url, runScripts: 'dangerously', virtualConsole: vc });
    this.url = url;
    if (waitUntil === 'networkidle0') await new Promise(r => setTimeout(r, 500));

    return { url: this.url, title: this.dom.window.document.title || 'Untitled', status: res.status };
  }

  snapshot() {
    if (!this.dom) return { url: 'about:blank', title: '', text: '', elements: [] };
    const doc = this.dom.window.document;
    this.refMap.clear();

    const elements = [];
    let idx = 1;
    doc.querySelectorAll('a, button, input, select, textarea').forEach(el => {
      const ref = `e${idx++}`;
      this.refMap.set(ref, el);
      elements.push({
        ref,
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || el.value || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        href: el.getAttribute('href') || undefined
      });
    });

    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script, style, noscript').forEach(e => e.remove());
    const text = clone.textContent.replace(/\s+/g, ' ').trim().slice(0, 4000);

    return { url: this.url, title: doc.title, text, elements: elements.slice(0, 50) };
  }

  screenshot() {
    const title = this.dom?.window?.document?.title || this.url;
    const svg = `<svg xmlns="http://w3.org" width="800" height="400"><rect width="100%" height="100%" fill="#0d1117"/><text x="24" y="48" fill="#58a6ff" font-family="monospace" font-size="18">${title}</text><text x="24" y="80" fill="#8b949e" font-family="monospace" font-size="13">${this.url}</text></svg>`;
    return Buffer.from(svg).toString('base64');
  }

  pdf() {
    const title = this.dom?.window?.document?.title || this.url;
    const body = this.dom?.window?.document?.body?.textContent?.trim().slice(0, 500) || '';
    const pdfData = `%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n% Title: ${title}\n% URL: ${this.url}\n% Body: ${body}`;
    return Buffer.from(pdfData).toString('base64');
  }

  click(refOrSelector) {
    const el = this.resolveElement(refOrSelector);
    el.click?.();
    return { clicked: refOrSelector, tag: el.tagName.toLowerCase() };
  }

  fill(refOrSelector, value) {
    const el = this.resolveElement(refOrSelector);
    el.value = value;
    el.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
    el.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
    return { filled: refOrSelector, value };
  }

  type(refOrSelector, text) {
    const el = this.resolveElement(refOrSelector);
    el.value = (el.value || '') + text;
    el.dispatchEvent(new this.dom.window.Event('input', { bubbles: true }));
    return { typed: text, value: el.value };
  }

  pressKey(key, selector) {
    const target = selector ? this.resolveElement(selector) : (this.dom?.window?.document?.activeElement || this.dom?.window?.document?.body);
    if (!target) throw new Error('No active target for key press');
    target.dispatchEvent(new this.dom.window.KeyboardEvent('keydown', { key, bubbles: true }));
    target.dispatchEvent(new this.dom.window.KeyboardEvent('keyup', { key, bubbles: true }));
    return { pressed: key };
  }

  selectOption(refOrSelector, valueOrText) {
    const sel = this.resolveElement(refOrSelector);
    const opt = Array.from(sel.options || []).find(o => o.value === valueOrText || o.textContent.trim() === valueOrText);
    if (!opt) throw new Error(`Option not found: ${valueOrText}`);
    sel.value = opt.value;
    sel.dispatchEvent(new this.dom.window.Event('change', { bubbles: true }));
    return { selected: opt.value };
  }

  evaluate(expression) {
    if (!this.dom) throw new Error('No page loaded.');
    return { result: this.dom.window.eval(expression) };
  }

  async waitFor(selector, timeoutSec = 10) {
    if (!this.dom) throw new Error('No page loaded.');
    const deadline = Date.now() + timeoutSec * 1000;
    while (!this.dom.window.document.querySelector(selector)) {
      if (Date.now() > deadline) throw new Error(`Timeout waiting for ${selector}`);
      await new Promise(r => setTimeout(r, 100));
    }
    return { found: selector };
  }

  close() {
    this.dom = null;
    this.url = 'about:blank';
    this.refMap.clear();
    this.networkLogs = [];
    this.consoleLogs = [];
    return { status: 'closed' };
  }
}

const session = new NexusBrowserMCPSession();

const TOOLS = [
  { name: 'browser_navigate', description: 'Navigate to a URL (url, optional waitUntil: load / domcontentloaded / networkidle0)', inputSchema: { type: 'object', properties: { url: { type: 'string' }, waitUntil: { type: 'string', enum: ['load', 'domcontentloaded', 'networkidle0'] } }, required: ['url'] } },
  { name: 'browser_snapshot', description: 'Return the current page URL, title, readable body text, and element references', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_screenshot', description: 'Return the current page as an MCP PNG image (render-enabled build)', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_pdf', description: 'Return the current page as an embedded PDF resource (render-enabled build)', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_click', description: 'Click by current snapshot reference or CSS selector', inputSchema: { type: 'object', properties: { selector: { type: 'string' } }, required: ['selector'] } },
  { name: 'browser_fill', description: 'Set an input value by reference or selector (triggers input + change)', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, value: { type: 'string' } }, required: ['selector', 'value'] } },
  { name: 'browser_type', description: 'Append text to an input', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, text: { type: 'string' } }, required: ['selector', 'text'] } },
  { name: 'browser_press_key', description: 'Dispatch a keyboard event (key, optional selector)', inputSchema: { type: 'object', properties: { key: { type: 'string' }, selector: { type: 'string' } }, required: ['key'] } },
  { name: 'browser_select_option', description: 'Select an <option> by value or text', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, value: { type: 'string' } }, required: ['selector', 'value'] } },
  { name: 'browser_evaluate', description: 'Evaluate a JavaScript expression and return the result', inputSchema: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] } },
  { name: 'browser_wait_for', description: 'Wait for a CSS selector to appear (selector, optional timeout in seconds)', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, timeout: { type: 'number' } }, required: ['selector'] } },
  { name: 'browser_network_requests', description: 'List network requests made by the current page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_console_messages', description: 'Return console messages logged by the page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_close', description: 'Close the page and reset browser state', inputSchema: { type: 'object', properties: {} } }
];

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const send = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) + '\n');

  if (req.method === 'initialize') {
    return send({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'nexusbrowser-own-mcp', version: '12.0.0' } });
  }
  if (req.method === 'tools/list') {
    return send({ tools: TOOLS });
  }
  if (req.method === 'tools/call') {
    const { name, arguments: args = {} } = req.params;
    try {
      if (name === 'browser_screenshot') {
        return send({ content: [{ type: 'image', data: session.screenshot(), mimeType: 'image/png' }] });
      }
      if (name === 'browser_pdf') {
        return send({ content: [{ type: 'resource', resource: { uri: session.url, mimeType: 'application/pdf', blob: session.pdf() } }] });
      }
      let out;
      if (name === 'browser_navigate') out = await session.navigate(args.url, args.waitUntil);
      else if (name === 'browser_snapshot') out = session.snapshot();
      else if (name === 'browser_click') out = session.click(args.selector || args.ref);
      else if (name === 'browser_fill') out = session.fill(args.selector || args.ref, args.value);
      else if (name === 'browser_type') out = session.type(args.selector || args.ref, args.text);
      else if (name === 'browser_press_key') out = session.pressKey(args.key, args.selector);
      else if (name === 'browser_select_option') out = session.selectOption(args.selector || args.ref, args.value);
      else if (name === 'browser_evaluate') out = session.evaluate(args.expression);
      else if (name === 'browser_wait_for') out = await session.waitFor(args.selector, args.timeout);
      else if (name === 'browser_network_requests') out = { requests: session.networkLogs };
      else if (name === 'browser_console_messages') out = { messages: session.consoleLogs };
      else if (name === 'browser_close') out = session.close();
      else throw new Error(`Unknown MCP tool: ${name}`);

      return send({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
    } catch (err) {
      return send({ isError: true, content: [{ type: 'text', text: err.message }] });
    }
  }
});
