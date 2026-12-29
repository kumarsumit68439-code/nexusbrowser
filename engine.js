import { exec } from 'child_process';
import { promisify } from 'util';
const execAsync = promisify(exec);
import { JSDOM, VirtualConsole } from 'jsdom';
import * as cheerio from 'cheerio';
import puppeteer from 'puppeteer-core';
import { chromium as pwChromium } from 'playwright-core';
import fs from 'fs';

export class NexusEngine {
  constructor(options = {}) {
    this.tabs = new Map();
    this.activeTabId = 'tab-1';
    this.cookieJar = new Map();
    this.proxyUrl = options.proxyUrl || process.env.NEXUS_PROXY || '';
  }

  findChromiumPath() {
    const paths = [
      '/data/data/com.termux/files/usr/bin/chromium-browser',
      '/data/data/com.termux/files/usr/bin/chromium',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome'
    ];
    return paths.find(p => fs.existsSync(p)) || null;
  }

  getHeaders(url) {
    const domain = new URL(url).hostname;
    const savedCookies = this.cookieJar.get(domain) || '';
    return {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...(savedCookies ? { 'Cookie': savedCookies } : {})
    };
  }

  saveCookies(url, response) {
    const domain = new URL(url).hostname;
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      const clean = setCookie.split(',').map(c => c.split(';')[0].trim()).join('; ');
      const existing = this.cookieJar.get(domain);
      this.cookieJar.set(domain, existing ? `${existing}; ${clean}` : clean);
    }
  }

  htmlToMarkdown(doc) {
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script, style, noscript, iframe').forEach(el => el.remove());

    let md = [];
    clone.querySelectorAll('h1, h2, h3, p, li, a').forEach(el => {
      const tag = el.tagName.toLowerCase();
      const txt = el.textContent.replace(/\s+/g, ' ').trim();
      if (!txt) return;
      if (tag === 'h1') md.push(`# ${txt}`);
      else if (tag === 'h2') md.push(`## ${txt}`);
      else if (tag === 'h3') md.push(`### ${txt}`);
      else if (tag === 'li') md.push(`- ${txt}`);
      else if (tag === 'a' && el.href?.startsWith('http')) md.push(`[${txt}](${el.href})`);
      else md.push(txt);
    });
    return md.join('\n').slice(0, 5000);
  }

  // ENGINE 1: Ultra-Fast Cheerio Static Engine
  async fetchWithCheerio(url) {
    const res = await fetch(url, { headers: this.getHeaders(url) });
    this.saveCookies(url, res);
    const html = await res.text();
    const $ = cheerio.load(html);
    $('script, style, noscript').remove();

    const links = [];
    $('a').each((_, el) => {
      const href = $(el).attr('href');
      const text = $(el).text().trim();
      if (text && href && href.startsWith('http')) links.push({ text, href });
    });

    return {
      engineUsed: 'cheerio-fast',
      url,
      status: res.status,
      title: $('title').text().trim(),
      text: $('body').text().replace(/\s+/g, ' ').trim().slice(0, 5000),
      links: links.slice(0, 20)
    };
  }

  // ENGINE 2: JSDOM Virtual DOM + Cookie & Form Engine
  async fetchWithJSDOM(url, tabId = this.activeTabId, options = {}) {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: { ...this.getHeaders(url), ...(options.headers || {}) },
      body: options.body || undefined
    });
    this.saveCookies(url, res);

    const html = await res.text();
    const dom = new JSDOM(html, {
      url,
      runScripts: 'dangerously',
      virtualConsole: new VirtualConsole()
    });
    this.tabs.set(tabId, { url, dom });
    this.activeTabId = tabId;

    const doc = dom.window.document;
    return {
      engineUsed: 'jsdom-vdom',
      tabId,
      url,
      status: res.status,
      title: doc.title,
      markdown: this.htmlToMarkdown(doc),
      forms: Array.from(doc.querySelectorAll('form')).map((f, idx) => ({
        index: idx,
        action: f.action || url,
        method: (f.method || 'GET').toUpperCase(),
        inputs: Array.from(f.querySelectorAll('input, textarea, select')).map(i => ({
          name: i.name || i.id,
          type: i.type || 'text'
        }))
      })),
      links: Array.from(doc.querySelectorAll('a'))
        .map(a => ({ text: a.textContent.trim(), href: a.href }))
        .filter(l => l.text && l.href.startsWith('http'))
        .slice(0, 20)
    };
  }

  // ENGINE 3: Real Chromium (Puppeteer-Core)
  async fetchWithChromium(url, options = {}) {
    const execPath = this.findChromiumPath();
    if (!execPath) throw new Error('Chromium not found! Run: pkg install chromium');

    const args = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'];
    const activeProxy = options.proxy || this.proxyUrl;
    if (activeProxy) args.push(`--proxy-server=${activeProxy}`);

    const browser = await puppeteer.launch({ executablePath: execPath, headless: 'new', args });
    try {
      const page = await browser.newPage();
      await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 35000 });

      if (options.screenshotPath) {
        await page.screenshot({ path: options.screenshotPath, fullPage: true });
      }

      const data = await page.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 5000),
        links: Array.from(document.querySelectorAll('a'))
          .map(a => ({ text: a.innerText.trim(), href: a.href }))
          .filter(l => l.text && l.href.startsWith('http'))
          .slice(0, 20)
      }));

      return {
        engineUsed: 'puppeteer-chromium',
        url,
        proxyUsed: activeProxy || 'direct',
        screenshotSaved: options.screenshotPath || null,
        ...data
      };
    } finally {
      await browser.close();
    }
  }

  // ENGINE 4: Playwright Stealth Engine
  async fetchWithPlaywright(url, options = {}) {
    const execPath = this.findChromiumPath();
    if (!execPath) throw new Error('Chromium binary required for Playwright on Termux.');

    const activeProxy = options.proxy || this.proxyUrl;
    const browser = await pwChromium.launch({
      executablePath: execPath,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      ...(activeProxy ? { proxy: { server: activeProxy } } : {})
    });

    try {
      const page = await browser.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
      if (options.screenshotPath) {
        await page.screenshot({ path: options.screenshotPath, fullPage: true });
      }
      const title = await page.title();
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 5000));
      return {
        engineUsed: 'playwright-stealth',
        url,
        proxyUsed: activeProxy || 'direct',
        screenshotSaved: options.screenshotPath || null,
        title,
        text
      };
    } finally {
      await browser.close();
    }
  }

  
  // ENGINE 5: Native Rust/V8 Obscura Engine Bridge
  async fetchWithObscura(url, options = {}) {
    try {
      const flag = options.evalScript ? `--eval "${options.evalScript.replace(/"/g, '\\"')}"` : "--dump text";
      const { stdout } = await execAsync(`obscura fetch "${url}" ${flag}`, { timeout: 25000 });
      return {
        engineUsed: "obscura-native-v8",
        url,
        output: stdout.trim().slice(0, 5000)
      };
    } catch (err) {
      // Fallback to Real Chromium if native Obscura binary is not compiled on mobile ARM
      const fallback = await this.fetchWithChromium(url, options);
      return {
        ...fallback,
        engineUsed: "obscura-bridge->chromium-fallback",
        note: "Native obscura binary not found in PATH; executed via Real Chromium engine."
      };
    }
  }

  // MASTER ROUTER: Supports 'auto', 'cheerio', 'jsdom', 'chromium', 'playwright'
  async fetchPage(url, tabId = this.activeTabId, options = {}) {
    const mode = options.engine || 'auto';

    if (mode === 'cheerio') return await this.fetchWithCheerio(url);
    if (mode === 'jsdom') return await this.fetchWithJSDOM(url, tabId, options);
    if (mode === 'chromium') return await this.fetchWithChromium(url, options);
    if (mode === 'playwright') return await this.fetchWithPlaywright(url, options);
    if (mode === 'obscura') return await this.fetchWithObscura(url, options);

    // AUTO-CASCADE MODE: Try JSDOM first -> if blocked or empty SPA, escalate to Chromium
    try {
      const res = await this.fetchWithJSDOM(url, tabId, options);
      if (res.status === 403 || res.status === 503 || (res.markdown && res.markdown.length < 120)) {
        return await this.fetchWithChromium(url, options);
      }
      return res;
    } catch {
      return await this.fetchWithChromium(url, options);
    }
  }

  async submitForm({ formIndex = 0, fields = {}, tabId = this.activeTabId }) {
    const tab = this.tabs.get(tabId);
    if (!tab) throw new Error('No active page loaded.');
    const doc = tab.dom.window.document;
    const form = doc.querySelectorAll('form')[formIndex];
    if (!form) throw new Error(`Form index ${formIndex} not found.`);

    const formData = new URLSearchParams();
    form.querySelectorAll('input').forEach(inp => {
      if (inp.name && inp.value) formData.append(inp.name, inp.value);
    });
    for (const [k, v] of Object.entries(fields)) {
      formData.set(k, v);
    }

    const actionUrl = form.action ? new URL(form.action, tab.url).href : tab.url;
    const method = (form.method || 'POST').toUpperCase();

    if (method === 'GET') {
      return await this.fetchWithJSDOM(`${actionUrl}?${formData.toString()}`, tabId);
    } else {
      return await this.fetchWithJSDOM(actionUrl, tabId, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString()
      });
    }
  }

  async searchWeb(query) {
    const ddgBase = ['https:/', 'duckduckgo.com', 'html', '?q='].join('/');
    const searchUrl = `${ddgBase}${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, { headers: this.getHeaders(searchUrl) });
    const html = await res.text();
    const dom = new JSDOM(html);
    const results = Array.from(dom.window.document.querySelectorAll('.result')).slice(0, 8).map(el => ({
      title: el.querySelector('.result__title')?.textContent.trim(),
      url: el.querySelector('.result__url')?.href,
      snippet: el.querySelector('.result__snippet')?.textContent.trim()
    }));
    return { query, results };
  }

  evalJS(script, tabId = this.activeTabId) {
    const tab = this.tabs.get(tabId);
    if (!tab) throw new Error('No active page in tab.');
    return tab.dom.window.eval(script);
  }
}
