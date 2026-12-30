import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { JSDOM, VirtualConsole } from 'jsdom';

const RUST_BIN = path.resolve('./native-engine/target/release/obscura-engine');

export class ObscuraEngine {
  constructor() {
    this.hasNativeRust = fs.existsSync(RUST_BIN);
    this.currentUrl = null;
    this.dom = null;
    this.cookies = new Map();
  }

  // Native Rust binary ya JS/V8 runtime par execution
  async runNative(args) {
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

  // Tool 1: Obscura Navigate (with Cookie & Header Persistence)
  async navigate(url, options = {}) {
    this.currentUrl = url;

    if (this.hasNativeRust && !options.forceJs) {
      try {
        return await this.runNative(['navigate', '--url', url]);
      } catch (e) {
        console.warn('[Obscura Rust Fallback]:', e.message);
      }
    }

    const cookieHeader = Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Obscura-NexusEngine/11.0 (Linux; Android 14)',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        ...(cookieHeader ? { 'Cookie': cookieHeader } : {})
      }
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const [pair] = setCookie.split(';');
      const [k, v] = pair.split('=');
      if (k && v) this.cookies.set(k.trim(), v.trim());
    }

    const html = await res.text();
    const virtualConsole = new VirtualConsole();
    this.dom = new JSDOM(html, {
      url,
      runScripts: 'dangerously',
      virtualConsole
    });

    return {
      engine: this.hasNativeRust ? 'obscura-rust-native' : 'obscura-v8-bridge',
      status: res.status,
      url: this.currentUrl,
      title: this.dom.window.document.title || 'Untitled'
    };
  }

  // Tool 2: Obscura JS Eval (Real DOM Script Execution)
  async evalJS(script) {
    if (this.hasNativeRust && this.currentUrl) {
      try {
        return await this.runNative(['eval', '--url', this.currentUrl, '--script', script]);
      } catch {}
    }
    if (!this.dom) throw new Error('Koi page load nahi hai. Pehle obscura_navigate chalayein.');
    const output = this.dom.window.eval(script);
    return { engine: 'obscura-v8', result: output };
  }

  // Skill 3: Structured Data & Link Extractor Skill
  async extractSkill(selector = 'a') {
    if (!this.dom) throw new Error('No active page loaded.');
    const doc = this.dom.window.document;
    const elements = Array.from(doc.querySelectorAll(selector)).slice(0, 40).map(el => ({
      tag: el.tagName.toLowerCase(),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      href: el.getAttribute('href') || null
    }));
    return { url: this.currentUrl, count: elements.length, items: elements };
  }

  // Skill 4: Form Fill & Submit Skill
  async formSkill({ selector, fields, submit = true }) {
    if (!this.dom) throw new Error('No active page loaded.');
    const doc = this.dom.window.document;
    const form = doc.querySelector(selector || 'form');
    if (!form) return { error: 'Form nahi mila' };

    for (const [name, value] of Object.entries(fields || {})) {
      const input = form.querySelector(`[name="${name}"]`);
      if (input) input.value = value;
    }

    const actionUrl = new URL(form.getAttribute('action') || this.currentUrl, this.currentUrl).href;
    if (submit) {
      return await this.navigate(actionUrl);
    }
    return { status: 'filled', actionUrl };
  }
}
