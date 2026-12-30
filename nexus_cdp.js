import { WebSocketServer } from 'ws';
import { JSDOM, VirtualConsole } from 'jsdom';
import crypto from 'crypto';
import { NexusShield } from './nexus_shield.js';

export class NexusCDPServer {
  constructor(options = {}) {
    this.stealth = options.stealth ?? true;
    this.shield = new NexusShield(this.stealth);
    this.contexts = new Map([['default', { id: 'default' }]]);
    this.targets = new Map();
    this.streams = new Map();
    this.cookies = new Map();
    this.extraHeaders = {};
    this.userAgent = this.stealth
      ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
      : 'NexusBrowser-CDP/12.0';
    this.fetchInterception = false;
    this.pausedRequests = new Map();
    this.screencastActive = false;

    // Create initial default tab/target
    this.createTarget('about:blank');
  }

  createTarget(url = 'about:blank', browserContextId = 'default') {
    const targetId = 'target-' + crypto.randomBytes(6).toString('hex');
    const dom = new JSDOM('<!DOCTYPE html><html><head><title>New Tab</title></head><body></body></html>', {
      url: url.startsWith('http') ? url : 'https://example.com',
      runScripts: 'dangerously',
      virtualConsole: new VirtualConsole()
    });
    const target = {
      targetId,
      type: 'page',
      title: 'New Tab',
      url,
      browserContextId,
      dom,
      nodeMap: new Map([[1, dom.window.document]]),
      nextNodeId: 2,
      networkEnabled: false
    };
    this.targets.set(targetId, target);
    return target;
  }

  getActiveTarget(targetId) {
    if (targetId && this.targets.has(targetId)) return this.targets.get(targetId);
    return Array.from(this.targets.values())[0];
  }

  registerNode(target, el) {
    const id = target.nextNodeId++;
    target.nodeMap.set(id, el);
    return id;
  }

  // Convert DOM to clean Markdown (LP.getMarkdown)
  domToMarkdown(doc) {
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script, style, noscript').forEach(e => e.remove());
    const out = [`# ${doc.title || 'Untitled'}\n`];
    clone.querySelectorAll('h1, h2, h3, p, li, a').forEach(el => {
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      if (!t) return;
      const tag = el.tagName.toLowerCase();
      if (tag === 'h1') out.push(`# ${t}`);
      else if (tag === 'h2') out.push(`## ${t}`);
      else if (tag === 'h3') out.push(`### ${t}`);
      else if (tag === 'li') out.push(`- ${t}`);
      else if (tag === 'a' && el.href) out.push(`[${t}](${el.href})`);
      else out.push(t);
    });
    return [...new Set(out)].join('\n');
  }

  // Execute CDP Domain.Method
  async handleCDPCommand(method, params = {}, emitEvent = () => {}) {
    const [domain, action] = method.split('.');
    const target = this.getActiveTarget(params.targetId);

    // 1. TARGET DOMAIN
    if (domain === 'Target') {
      if (action === 'createTarget') {
        const t = this.createTarget(params.url || 'about:blank', params.browserContextId);
        if (params.url?.startsWith('http')) await this.handleCDPCommand('Page.navigate', { url: params.url, targetId: t.targetId }, emitEvent);
        return { targetId: t.targetId };
      }
      if (action === 'closeTarget') {
        return { success: this.targets.delete(params.targetId) };
      }
      if (action === 'attachToTarget') {
        return { sessionId: 'session-' + params.targetId };
      }
      if (action === 'createBrowserContext') {
        const id = 'ctx-' + crypto.randomBytes(4).toString('hex');
        this.contexts.set(id, { id });
        return { browserContextId: id };
      }
      if (action === 'disposeBrowserContext') {
        this.contexts.delete(params.browserContextId);
        return {};
      }
    }

    // 2. PAGE DOMAIN
    if (domain === 'Page') {
      if (action === 'navigate') {
        const url = params.url;
        if (this.shield.isBlockedUrl(url)) {
          return { frameId: target.targetId, errorText: 'ERR_BLOCKED_BY_NEXUS_SHIELD' };
        }
        const cookieStr = Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
        const res = await fetch(url, {
          headers: {
            'User-Agent': this.userAgent,
            ...this.extraHeaders,
            ...(cookieStr ? { 'Cookie': cookieStr } : {})
          }
        });
        let html = await res.text();
        html = this.shield.sanitizeHtml(html);

        target.url = url;
        target.dom = new JSDOM(html, { url, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
        target.title = target.dom.window.document.title || url;
        target.nodeMap = new Map([[1, target.dom.window.document]]);
        target.nextNodeId = 2;

        emitEvent('Page.lifecycleEvent', { frameId: target.targetId, name: 'load', timestamp: Date.now() / 1000 });
        return { frameId: target.targetId, loaderId: crypto.randomBytes(4).toString('hex') };
      }
      if (action === 'getFrameTree') {
        return { frameTree: { frame: { id: target.targetId, url: target.url, securityOrigin: new URL(target.url.startsWith('http') ? target.url : 'https://example.com').origin } } };
      }
      if (action === 'lifecycleEvents') {
        return { events: ['init', 'DOMContentLoaded', 'load', 'networkIdle'] };
      }
      if (action === 'captureScreenshot') {
        // Returns lightweight SVG-to-Base64 structural snapshot for headless environments
        const svg = `<svg xmlns="http://w3.org" width="800" height="400"><rect width="100%" height="100%" fill="#0d1117"/><text x="20" y="40" fill="#58a6ff" font-family="monospace" font-size="18">${target.title}</text><text x="20" y="70" fill="#8b949e" font-family="monospace" font-size="12">${target.url}</text></svg>`;
        return { data: Buffer.from(svg).toString('base64') };
      }
      if (action === 'startScreencast') {
        this.screencastActive = true;
        return {};
      }
      if (action === 'stopScreencast') {
        this.screencastActive = false;
        return {};
      }
      if (action === 'printToPDF') {
        const text = target.dom.window.document.body.textContent.trim().slice(0, 500);
        const minimalPdf = `%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n% Title: ${target.title}\n% Content: ${text}`;
        return { data: Buffer.from(minimalPdf).toString('base64') };
      }
    }

    // 3. RUNTIME DOMAIN
    if (domain === 'Runtime') {
      if (action === 'evaluate') {
        const val = target.dom.window.eval(params.expression);
        return { result: { type: typeof val, value: val } };
      }
      if (action === 'callFunctionOn') {
        const fn = target.dom.window.eval(`(${params.functionDeclaration})`);
        const args = (params.arguments || []).map(a => a.value);
        const val = fn.apply(target.dom.window, args);
        return { result: { type: typeof val, value: val } };
      }
      if (action === 'getProperties') {
        return { result: [] };
      }
      if (action === 'addBinding') {
        target.dom.window[params.name] = (payload) => emitEvent('Runtime.bindingCalled', { name: params.name, payload });
        return {};
      }
    }

    // 4. DOM DOMAIN
    if (domain === 'DOM') {
      const doc = target.dom.window.document;
      if (action === 'getDocument') {
        return { root: { nodeId: 1, nodeName: '#document', documentURL: target.url } };
      }
      if (action === 'querySelector') {
        const parent = target.nodeMap.get(params.nodeId || 1) || doc;
        const el = parent.querySelector(params.selector);
        return { nodeId: el ? this.registerNode(target, el) : 0 };
      }
      if (action === 'querySelectorAll') {
        const parent = target.nodeMap.get(params.nodeId || 1) || doc;
        const els = Array.from(parent.querySelectorAll(params.selector));
        return { nodeIds: els.map(el => this.registerNode(target, el)) };
      }
      if (action === 'getOuterHTML') {
        const el = target.nodeMap.get(params.nodeId || 1) || doc.documentElement;
        return { outerHTML: el.outerHTML || target.dom.serialize() };
      }
      if (action === 'resolveNode') {
        const el = target.nodeMap.get(params.nodeId);
        return { object: { type: 'object', description: el ? el.tagName : 'null', objectId: String(params.nodeId) } };
      }
    }

    // 5. NETWORK & 8. STORAGE DOMAIN
    if (domain === 'Network' || domain === 'Storage') {
      if (action === 'enable') {
        target.networkEnabled = true;
        return {};
      }
      if (action === 'setCookies') {
        for (const c of params.cookies || []) this.cookies.set(c.name, c.value);
        return { success: true };
      }
      if (action === 'getCookies') {
        return { cookies: Array.from(this.cookies.entries()).map(([name, value]) => ({ name, value })) };
      }
      if (action === 'deleteCookies') {
        this.cookies.delete(params.name);
        return {};
      }
      if (action === 'setExtraHTTPHeaders') {
        this.extraHeaders = { ...this.extraHeaders, ...(params.headers || {}) };
        return {};
      }
      if (action === 'setUserAgentOverride') {
        this.userAgent = params.userAgent;
        return {};
      }
    }

    // 6. FETCH DOMAIN (Live Interception)
    if (domain === 'Fetch') {
      if (action === 'enable') {
        this.fetchInterception = true;
        return {};
      }
      if (action === 'continueRequest' || action === 'fulfillRequest' || action === 'failRequest') {
        this.pausedRequests.delete(params.requestId);
        return {};
      }
      if (action === 'takeResponseBodyAsStream') {
        const streamId = 'stream-' + crypto.randomBytes(4).toString('hex');
        this.streams.set(streamId, { data: target.dom.serialize(), offset: 0 });
        return { stream: streamId };
      }
    }

    // 7. IO DOMAIN (Chunked Streaming)
    if (domain === 'IO') {
      if (action === 'read') {
        const st = this.streams.get(params.handle);
        if (!st) return { data: '', eof: true };
        const size = params.size || 4096;
        const chunk = st.data.slice(st.offset, st.offset + size);
        st.offset += size;
        return { data: chunk, eof: st.offset >= st.data.length };
      }
      if (action === 'close') {
        this.streams.delete(params.handle);
        return {};
      }
    }

    // 9. INPUT DOMAIN
    if (domain === 'Input') {
      const doc = target.dom.window.document;
      if (action === 'dispatchMouseEvent') {
        const el = doc.elementFromPoint ? doc.elementFromPoint(params.x || 0, params.y || 0) : doc.body;
        if (el && params.type === 'mousePressed') el.click?.();
        return {};
      }
      if (action === 'dispatchKeyEvent') {
        if (doc.activeElement && params.text) {
          doc.activeElement.value = (doc.activeElement.value || '') + params.text;
        }
        return {};
      }
    }

    // 10. LP DOMAIN (DOM-to-Markdown Conversion)
    if (domain === 'LP' && action === 'getMarkdown') {
      return { markdown: this.domToMarkdown(target.dom.window.document), shield: this.shield.getStats() };
    }

    throw new Error(`Unsupported CDP Method: ${method}`);
  }

  // Attach HTTP Discovery + WebSocket CDP to Express Server
  attachToServer(app, httpServer, port = 9222) {
    // Puppeteer / Playwright Discovery Endpoints
    app.get('/json/version', (req, res) => {
      res.json({
        Browser: 'NexusBrowser/12.0 (Own Engine + NexusShield)',
        'Protocol-Version': '1.3',
        'User-Agent': this.userAgent,
        'V8-Version': process.versions.v8,
        webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser`
      });
    });

    app.get('/json/list', (req, res) => {
      res.json(Array.from(this.targets.values()).map(t => ({
        id: t.targetId,
        type: t.type,
        title: t.title,
        url: t.url,
        webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${t.targetId}`
      })));
    });

    app.get('/api/shield/stats', (req, res) => {
      res.json(this.shield.getStats());
    });

    const wss = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (req, socket, head) => {
      if (req.url.startsWith('/devtools/')) {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    });

    wss.on('connection', (ws) => {
      const emitEvent = (method, params) => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ method, params }));
      };

      ws.on('message', async (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }
        try {
          const result = await this.handleCDPCommand(msg.method, msg.params, emitEvent);
          ws.send(JSON.stringify({ id: msg.id, result }));
        } catch (err) {
          ws.send(JSON.stringify({ id: msg.id, error: { code: -32000, message: err.message } }));
        }
      });
    });
  }
}
