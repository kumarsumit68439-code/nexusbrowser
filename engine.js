import { execFile } from 'child_process';
import { promisify } from 'util';
import { JSDOM, VirtualConsole } from 'jsdom';
import * as cheerio from 'cheerio';
import puppeteer from 'puppeteer-core';
import { gotScraping } from 'got-scraping';
import { HeaderGenerator } from 'header-generator';
import fs from 'fs';

const execFileAsync = promisify(execFile);

export class NexusEngine {
  constructor(options = {}) {
    this.tabs = new Map();
    this.activeTabId = 'tab-1';
    this.cookieJar = new Map();
    this.proxyUrl = options.proxyUrl || process.env.NEXUS_PROXY || '';
    this.headerGen = new HeaderGenerator({
      browsers: [{ name: 'chrome', minVersion: 128 }, { name: 'firefox', minVersion: 128 }],
      devices: ['mobile', 'desktop'],
      operatingSystems: ['android', 'windows', 'linux']
    });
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
    const dynamicHeaders = this.headerGen.getHeaders();
    return {
      ...dynamicHeaders,
      ...(savedCookies ? { 'Cookie': savedCookies } : {})
    };
  }

  saveCookies(url, response) {
    const domain = new URL(url).hostname;
    const setCookie = response.headers?.get ? response.headers.get('set-cookie') : response.headers?.['set-cookie'];
    if (setCookie) {
      const raw = Array.isArray(setCookie) ? setCookie.join(', ') : setCookie;
      const clean = raw.split(',').map(c => c.split(';')[0].trim()).join('; ');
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
    return md.join('\n').slice(0, 1800);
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
      engineUsed: '1-cheerio-fast',
      url,
      status: res.status,
      title: $('title').text().trim(),
      text: $('body').text().replace(/\s+/g, ' ').trim().slice(0, 1800),
      links: links.slice(0, 10)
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
      
      virtualConsole: new VirtualConsole()
    });
    this.tabs.set(tabId, { url, dom });
    this.activeTabId = tabId;

    const doc = dom.window.document;
    return {
      engineUsed: '2-jsdom-vdom',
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
        .slice(0, 10)
    };
  }

  // ENGINE 3: Real Chromium (Puppeteer-Core + Stealth Evasion)
  async fetchWithChromium(url, options = {}) {
    const execPath = this.findChromiumPath();
    if (!execPath) throw new Error('Chromium not found! Run: pkg install chromium');

    const args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled'
    ];
    const activeProxy = options.proxy || this.proxyUrl;
    if (activeProxy) args.push(`--proxy-server=${activeProxy}`);

    const browser = await puppeteer.launch({ executablePath: execPath, headless: 'new', args });
    try {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, "webdriver", { get: () => false });
        Object.defineProperty(navigator, "languages", { get: () => ["en-US", "en"] });
        window.RTCPeerConnection = undefined;
        window.webkitRTCPeerConnection = undefined;
      });
      await page.setUserAgent(this.headerGen.getHeaders()['user-agent']);
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 35000 });

      if (options.screenshotPath) {
        await page.screenshot({ path: options.screenshotPath, fullPage: true });
      }

      const data = await page.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 1800),
        links: Array.from(document.querySelectorAll('a'))
          .map(a => ({ text: a.innerText.trim(), href: a.href }))
          .filter(l => l.text && l.href.startsWith('http'))
          .slice(0, 10)
      }));

      return {
        engineUsed: '3-puppeteer-chromium-stealth',
        url,
        proxyUsed: activeProxy || 'direct',
        screenshotSaved: options.screenshotPath || null,
        ...data
      };
    } finally {
      await browser.close();
    }
  }

  // ENGINE 4: Playwright Cross-Browser Engine
  async fetchWithPlaywright(url, options = {}) {
    if (process.platform === 'android') {
      const res = await this.fetchWithChromium(url, options);
      return { ...res, engineUsed: '4-playwright-android-bridge' };
    }
    const { chromium: pwChromium } = await import('playwright-core');
    const execPath = this.findChromiumPath();
    const browser = await pwChromium.launch({
      ...(execPath ? { executablePath: execPath } : {}),
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    try {
      const page = await browser.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
      const title = await page.title();
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 1800));
      return { engineUsed: '4-playwright-stealth', url, title, text };
    } finally {
      await browser.close();
    }
  }

  // ENGINE 5: Native Rust/V8 Obscura Engine Bridge
  async fetchWithObscura(url, options = {}) {
    try {
      const flag = options.evalScript ? `--eval "${options.evalScript.replace(/"/g, '\\"')}"` : '--dump text';
      const { stdout } = await execAsync(`obscura fetch "${url}" ${flag}`, { timeout: 25000 });
      return { engineUsed: '5-obscura-native-v8', url, output: stdout.trim().slice(0, 1800) };
    } catch {
      const fallback = await this.fetchWithChromium(url, options);
      return { ...fallback, engineUsed: '5-obscura-bridge->chromium' };
    }
  }

  // ENGINE 6: Enterprise TLS / JA3 Fingerprint Anti-WAF Engine (got-scraping)
  async fetchWithTLSStealth(url, options = {}) {
    const activeProxy = options.proxy || this.proxyUrl;
    const response = await gotScraping({
      url,
      headerGeneratorOptions: {
        browsers: [{ name: 'chrome', minVersion: 128 }],
        devices: ['desktop', 'mobile'],
        operatingSystems: ['windows', 'android']
      },
      ...(activeProxy ? { proxyUrl: activeProxy } : {})
    });

    this.saveCookies(url, response);
    const $ = cheerio.load(response.body);
    $('script, style, noscript').remove();

    return {
      engineUsed: '6-tls-ja3-fingerprint-stealth',
      url,
      status: response.statusCode,
      title: $('title').text().trim(),
      text: $('body').text().replace(/\s+/g, ' ').trim().slice(0, 1800),
      links: Array.from($('a')).map(el => ({
        text: $(el).text().trim(),
        href: $(el).attr('href')
      })).filter(l => l.text && l.href?.startsWith('http')).slice(0, 10)
    };
  }

  // ENGINE 7: Direct Chrome DevTools Protocol (Raw CDP Session)
  async fetchWithRawCDP(url, options = {}) {
    const execPath = this.findChromiumPath();
    if (!execPath) throw new Error('Chromium required for Raw CDP engine.');

    const browser = await puppeteer.launch({
      executablePath: execPath,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    try {
      const page = await browser.newPage();
      const client = await page.createCDPSession();
      await client.send('Network.enable');
      await client.send('Page.enable');
      await client.send('Page.navigate', { url });
      await new Promise(r => setTimeout(r, 3500));

      const evalRes = await client.send('Runtime.evaluate', {
        expression: options.evalScript || 'JSON.stringify({ title: document.title, text: document.body.innerText.slice(0, 1800) })',
        returnByValue: true
      });

      return {
        engineUsed: '7-raw-cdp-devtools-protocol',
        url,
        cdpResult: evalRes.result?.value
      };
    } finally {
      await browser.close();
    }
  }

  
  // ENGINE 8: Network XHR / Fetch / GraphQL API Interceptor
  async interceptNetworkAPIs(url, filterKeyword = "") {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Security Block: Only http:// and https:// URLs are allowed.");
    }

    const execPath = this.findChromiumPath();
    if (!execPath) throw new Error("Chromium required for Network API Interceptor.");

    const browser = await puppeteer.launch({
      executablePath: execPath,
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });

    const capturedAPIs = [];
    try {
      const page = await browser.newPage();
      await page.setRequestInterception(true);

      page.on("request", req => req.continue());
      page.on("response", async res => {
        const resUrl = res.url();
        const type = res.request().resourceType();
        if (type === "xhr" || type === "fetch" || resUrl.includes("/api/") || resUrl.includes("graphql")) {
          if (!filterKeyword || resUrl.includes(filterKeyword)) {
            let bodyPreview = "";
            try {
              const txt = await res.text();
              bodyPreview = txt.slice(0, 600);
            } catch {}
            capturedAPIs.push({
              method: res.request().method(),
              status: res.status(),
              url: resUrl,
              sampleResponse: bodyPreview
            });
          }
        }
      });

      await page.goto(url, { waitUntil: "networkidle2", timeout: 35000 });
      return {
        engineUsed: "8-network-api-interceptor",
        targetUrl: url,
        totalAPIsCaptured: capturedAPIs.length,
        apis: capturedAPIs.slice(0, 15)
      };
    } finally {
      await browser.close();
    }
  }

  // MASTER OCTA-ENGINE ROUTER ('auto', 'cheerio', 'jsdom', 'chromium', 'playwright', 'obscura', 'tls-stealth', 'cdp-raw')
  async fetchPage(url, tabId = this.activeTabId, options = {}) {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Security Block: Only http:// and https:// URLs are allowed.");
    }

    const mode = options.engine || 'auto';

    if (mode === 'cheerio') return await this.fetchWithCheerio(url);
    if (mode === 'jsdom') return await this.fetchWithJSDOM(url, tabId, options);
    if (mode === 'chromium') return await this.fetchWithChromium(url, options);
    if (mode === 'playwright') return await this.fetchWithPlaywright(url, options);
    if (mode === 'obscura') return await this.fetchWithObscura(url, options);
    if (mode === 'tls-stealth') return await this.fetchWithTLSStealth(url, options);
    if (mode === 'cdp-raw') return await this.fetchWithRawCDP(url, options);

    // SMART 3-STAGE AUTO-CASCADE:
    // Stage 1: JSDOM -> Stage 2: TLS/JA3 Anti-WAF Bypass -> Stage 3: Full Stealth Chromium
    try {
      const res = await this.fetchWithJSDOM(url, tabId, options);
      if (res.status === 403 || res.status === 503 || (res.markdown && res.markdown.length < 120)) {
        const tlsRes = await this.fetchWithTLSStealth(url, options);
        if (tlsRes.status === 200 && tlsRes.text.length > 150) return tlsRes;
        return await this.fetchWithChromium(url, options);
      }
      return res;
    } catch {
      try {
        return await this.fetchWithTLSStealth(url, options);
      } catch {
        return await this.fetchWithChromium(url, options);
      }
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
    for (const [k, v] of Object.entries(fields)) formData.set(k, v);

    const actionUrl = form.action ? new URL(form.action, tab.url).href : tab.url;
    const method = (form.method || 'POST').toUpperCase();

    if (method === 'GET') {
      return await this.fetchWithJSDOM(`${actionUrl}?${formData.toString()}`, tabId);
    }
    return await this.fetchWithJSDOM(actionUrl, tabId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString()
    });
  }

  async searchWeb(query) {
    const ddgBase = ['https:/', 'duckduckgo.com', 'html', '?q='].join('/');
    const searchUrl = `${ddgBase}${encodeURIComponent(query)}`;
    const res = await gotScraping({ url: searchUrl });
    const dom = new JSDOM(res.body);
    const results = Array.from(dom.window.document.querySelectorAll('.result')).slice(0, 5).map(el => ({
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
