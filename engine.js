import { JSDOM, VirtualConsole } from 'jsdom';

export class NexusEngine {
  constructor() {
    this.tabs = new Map();
    this.activeTabId = 'tab-1';
    this.cookieJar = new Map(); // Domain-based session cookies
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

  async fetchPage(url, tabId = this.activeTabId, options = {}) {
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
      const targetUrl = `${actionUrl}?${formData.toString()}`;
      return await this.fetchPage(targetUrl, tabId);
    } else {
      return await this.fetchPage(actionUrl, tabId, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString()
      });
    }
  }

  async searchWeb(query) {
    const searchUrl = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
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
