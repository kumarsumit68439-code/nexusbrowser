import { execFile } from 'child_process';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { JSDOM, VirtualConsole } from 'jsdom';

const RUST_BIN = path.resolve('./native-engine/target/release/obscura-engine');
const SESSION_FILE = path.resolve('./obscura_session.json');

export class ObscuraNexusCore {
  constructor() {
    this.hasNativeRust = fs.existsSync(RUST_BIN);
    this.currentUrl = null;
    this.dom = null;
    this.cookies = new Map();
    this.loadSessionSync();
  }

  loadSessionSync() {
    try {
      if (fs.existsSync(SESSION_FILE)) {
        const data = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf-8'));
        this.cookies = new Map(Object.entries(data));
      }
    } catch {}
  }

  async saveSession() {
    const obj = Object.fromEntries(this.cookies.entries());
    await fsp.writeFile(SESSION_FILE, JSON.stringify(obj, null, 2));
  }

  // Native Obscura Rust Binary Runner
  async runObscuraRust(args) {
    return new Promise((resolve, reject) => {
      execFile(RUST_BIN, args, { timeout: 25000 }, (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        try {
          resolve(JSON.parse(stdout));
        } catch {
          resolve({ raw: stdout.trim() });
        }
      });
    });
  }

  // ==========================================
  // 1. OBSCURA ENGINE TOOLS (Core)
  // ==========================================

  async obscuraNavigate(url, useRust = true) {
    this.currentUrl = url;

    if (this.hasNativeRust && useRust) {
      try {
        const rustRes = await this.runObscuraRust(['navigate', '--url', url]);
        return { engine: 'obscura-rust-native', ...rustRes };
      } catch (e) {
        // Fallback to V8/JSDOM bridge if Rust binary fails on specific page
      }
    }

    const cookieHeader = Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Obscura-NexusOS/11.0 (Linux; Android 14)',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        ...(cookieHeader ? { 'Cookie': cookieHeader } : {})
      }
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const [pair] = setCookie.split(';');
      const [k, v] = pair.split('=');
      if (k && v) {
        this.cookies.set(k.trim(), v.trim());
        await this.saveSession();
      }
    }

    const html = await res.text();
    const virtualConsole = new VirtualConsole();
    this.dom = new JSDOM(html, {
      url,
      runScripts: 'dangerously',
      virtualConsole
    });

    return {
      engine: this.hasNativeRust ? 'obscura-v8-bridge' : 'obscura-js-v8',
      status: res.status,
      url: this.currentUrl,
      title: this.dom.window.document.title || 'No Title'
    };
  }

  async obscuraEval(script) {
    if (this.hasNativeRust && this.currentUrl) {
      try {
        return await this.runObscuraRust(['eval', '--url', this.currentUrl, '--script', script]);
      } catch {}
    }
    if (!this.dom) throw new Error('Pehle obscuraNavigate se koi page load karein.');
    return { engine: 'obscura-v8', result: this.dom.window.eval(script) };
  }

  async obscuraQuery(selector = 'a') {
    if (!this.dom) throw new Error('No active page loaded.');
    const doc = this.dom.window.document;
    const items = Array.from(doc.querySelectorAll(selector)).slice(0, 40).map(el => ({
      tag: el.tagName.toLowerCase(),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      href: el.href || el.getAttribute('href') || null
    }));
    return { url: this.currentUrl, count: items.length, items };
  }

  // ==========================================
  // 2. OWN CUSTOM NEXUS SKILLS (Built on top of Obscura)
  // ==========================================

  // Skill A: Clean Markdown Distiller (Saves ~70% AI Tokens)
  async skillMarkdownDistill(maxLength = 4500) {
    if (!this.dom) throw new Error('No page loaded.');
    const doc = this.dom.window.document;
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script, style, noscript, svg, iframe').forEach(e => e.remove());

    let lines = [];
    lines.push(`# ${doc.title || this.currentUrl}`);
    lines.push(`Source: ${this.currentUrl}\n`);

    clone.querySelectorAll('h1, h2, h3, p, li, a').forEach(el => {
      const txt = el.textContent.replace(/\s+/g, ' ').trim();
      if (!txt || txt.length < 3) return;
      const tag = el.tagName.toLowerCase();
      if (tag === 'h1') lines.push(`# ${txt}`);
      else if (tag === 'h2') lines.push(`## ${txt}`);
      else if (tag === 'h3') lines.push(`### ${txt}`);
      else if (tag === 'li') lines.push(`- ${txt}`);
      else if (tag === 'a' && el.href?.startsWith('http')) lines.push(`[${txt}](${el.href})`);
      else lines.push(txt);
    });

    const uniqueLines = [...new Set(lines)];
    return {
      url: this.currentUrl,
      markdown: uniqueLines.join('\n').slice(0, maxLength)
    };
  }

  // Skill B: Hidden API & GraphQL Endpoint Sniffer
  async skillApiSniffer() {
    if (!this.dom) throw new Error('No page loaded.');
    const html = this.dom.serialize();
    const apiMatches = html.match(/https?:\/\/[^\s"'<>]+(?:\/api\/|\/v[1-9]\/|graphql|\.json)[^\s"'<>]*/gi) || [];
    const relativeMatches = html.match(/["'`](\/api\/[^"'`\s]+|\/graphql[^"'`\s]*)["'`]/gi) || [];

    return {
      url: this.currentUrl,
      discoveredEndpoints: [...new Set([...apiMatches, ...relativeMatches.map(s => s.replace(/["'`]/g, ''))])].slice(0, 30)
    };
  }

  // Skill C: RAM-Safe Parallel Multi-URL Scraper (Termux Optimized)
  async skillParallelScrape(urls = [], concurrency = 3) {
    const results = [];
    const queue = [...urls.slice(0, 15)];

    const worker = async () => {
      while (queue.length > 0) {
        const target = queue.shift();
        try {
          const res = await fetch(target, {
            headers: { 'User-Agent': 'Obscura-NexusSwarm/11.0' }
          });
          const html = await res.text();
          const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
          const cleanText = html
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 800);

          results.push({
            url: target,
            status: res.status,
            title: titleMatch ? titleMatch[1].trim() : 'No Title',
            summary: cleanText
          });
        } catch (err) {
          results.push({ url: target, error: err.message });
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
    await Promise.all(workers);
    return { total: results.length, results };
  }
}
