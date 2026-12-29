import { JSDOM, VirtualConsole } from 'jsdom';

export class NexusEngine {
  constructor() {
    this.tabs = new Map();
    this.activeTabId = 'tab-1';
  }

  getHeaders() {
    return {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9'
    };
  }

  async fetchPage(url, tabId = this.activeTabId) {
    const res = await fetch(url, { headers: this.getHeaders() });
    const html = await res.text();
    const dom = new JSDOM(html, {
      url,
      runScripts: 'dangerously',
      virtualConsole: new VirtualConsole()
    });
    this.tabs.set(tabId, { url, dom });
    this.activeTabId = tabId;

    const doc = dom.window.document;
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script, style, noscript').forEach(el => el.remove());

    return {
      tabId,
      url,
      status: res.status,
      title: doc.title,
      text: clone.textContent.replace(/\s+/g, ' ').trim().slice(0, 4500),
      links: Array.from(doc.querySelectorAll('a'))
        .map(a => ({ text: a.textContent.trim(), href: a.href }))
        .filter(l => l.text && l.href.startsWith('http'))
        .slice(0, 20)
    };
  }

  async searchWeb(query) {
    const searchUrl = `https://duckduckgo.com{encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, { headers: this.getHeaders() });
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
    if (!tab) throw new Error('No active page in tab. Fetch a URL first.');
    return tab.dom.window.eval(script);
  }

  closeTab(tabId = this.activeTabId) {
    this.tabs.delete(tabId);
    return { status: 'closed', tabId };
  }
}
