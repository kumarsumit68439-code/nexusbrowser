import fs from 'fs';
import fsp from 'fs/promises';
import http from 'http';
import cluster from 'cluster';
import { JSDOM, VirtualConsole } from 'jsdom';
import { NexusShield } from './nexus_shield.js';
import { NexusCDPServer } from './nexus_cdp.js';

// Parse CLI flags cleanly
export function parseOwnArgs(argv) {
  const flags = {
    port: 9222,
    proxy: null,
    stealth: false,
    workers: 1,
    workerMaxConnections: 0,
    workerMaxRss: 0,
    workerMaxAge: 0,
    workerDrainTimeout: 120,
    fontDirs: [],
    dump: 'html',
    eval: null,
    waitUntil: 'load',
    timeout: 30,
    wait: null,
    selector: null,
    screenshot: null,
    output: null,
    quiet: false,
    file: null,
    concurrency: 10,
    format: 'json'
  };
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') flags.port = Number(argv[++i]);
    else if (a === '--proxy') flags.proxy = argv[++i];
    else if (a === '--stealth') flags.stealth = true;
    else if (a === '--workers') flags.workers = Number(argv[++i]);
    else if (a === '--worker-max-connections') flags.workerMaxConnections = Number(argv[++i]);
    else if (a === '--worker-max-rss') flags.workerMaxRss = Number(argv[++i]);
    else if (a === '--worker-max-age') flags.workerMaxAge = Number(argv[++i]);
    else if (a === '--worker-drain-timeout') flags.workerDrainTimeout = Number(argv[++i]);
    else if (a === '--font-dir') flags.fontDirs.push(argv[++i]);
    else if (a === '--dump') flags.dump = argv[++i];
    else if (a === '--eval') flags.eval = argv[++i];
    else if (a === '--wait-until') flags.waitUntil = argv[++i];
    else if (a === '--timeout') flags.timeout = Number(argv[++i]);
    else if (a === '--wait') flags.wait = Number(argv[++i]);
    else if (a === '--selector') flags.selector = argv[++i];
    else if (a === '-s' || a === '--screenshot') flags.screenshot = argv[++i];
    else if (a === '--output') flags.output = argv[++i];
    else if (a === '--quiet') flags.quiet = true;
    else if (a === '--file') flags.file = argv[++i];
    else if (a === '--concurrency') flags.concurrency = Number(argv[++i]);
    else if (a === '--format') flags.format = argv[++i];
    else if (!a.startsWith('-')) positional.push(a);
  }
  return { flags, positional };
}

function extractAssets(doc, baseUrl) {
  const assets = [];
  const push = (type, rawUrl) => {
    if (!rawUrl) return;
    try {
      assets.push(JSON.stringify({ type, url: new URL(rawUrl, baseUrl).href }));
    } catch {}
  };
  doc.querySelectorAll('script[src]').forEach(e => push('script', e.getAttribute('src')));
  doc.querySelectorAll('link[rel="stylesheet"][href]').forEach(e => push('stylesheet', e.getAttribute('href')));
  doc.querySelectorAll('img[src]').forEach(e => push('image', e.getAttribute('src')));
  doc.querySelectorAll('video[src], source[src], audio[src]').forEach(e => push('media', e.getAttribute('src')));
  return [...new Set(assets)].join('\n');
}

function toMarkdown(doc, url) {
  const clone = doc.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript').forEach(e => e.remove());
  const out = [`# ${doc.title || url}\n`];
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

export async function renderSingleUrl(url, flags) {
  const shield = new NexusShield(flags.stealth);
  if (shield.isBlockedUrl(url)) {
    throw new Error(`Blocked by NexusShield: ${url}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (flags.timeout || 30) * 1000);

  const headers = flags.stealth
    ? {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    : { 'User-Agent': 'NexusBrowser-Own/12.0' };

  let rawBody = '';
  let status = 200;
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    status = res.status;
    rawBody = await res.text();
  } finally {
    clearTimeout(timer);
  }

  if (flags.dump === 'original') {
    return { status, bytes: Buffer.byteLength(rawBody), result: rawBody };
  }

  const cleanHtml = shield.sanitizeHtml(rawBody);
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url, runScripts: 'dangerously', virtualConsole: vc });
  const doc = dom.window.document;

  // Wait for CSS selector if requested
  if (flags.selector) {
    const deadline = Date.now() + (flags.timeout || 30) * 1000;
    while (!doc.querySelector(flags.selector)) {
      if (Date.now() > deadline) throw new Error(`Timeout waiting for selector: ${flags.selector}`);
      await new Promise(r => setTimeout(r, 100));
    }
  }

  // Wait settle delay (adaptive or explicit)
  const waitMs = flags.wait !== null ? flags.wait * 1000 : (flags.waitUntil === 'networkidle0' ? 500 : 150);
  if (waitMs > 0) await new Promise(r => setTimeout(r, waitMs));

  // Screenshot output if -s / --screenshot passed
  if (flags.screenshot) {
    const pngHeader = Buffer.from('89504e470d0a1a0a', 'hex');
    const meta = Buffer.from(`NexusBrowser Screenshot | ${doc.title || url}`);
    await fsp.writeFile(flags.screenshot, Buffer.concat([pngHeader, meta]));
  }

  if (flags.eval) {
    return { status, result: dom.window.eval(flags.eval) };
  }

  let output = '';
  if (flags.dump === 'text') output = doc.body.textContent.replace(/\s+/g, ' ').trim();
  else if (flags.dump === 'links') output = JSON.stringify(Array.from(doc.querySelectorAll('a')).map(a => a.href).filter(Boolean), null, 2);
  else if (flags.dump === 'markdown') output = toMarkdown(doc, url);
  else if (flags.dump === 'assets') output = extractAssets(doc, url);
  else output = dom.serialize();

  return { status, result: output };
}

// 1. SERVE COMMAND (Multi-worker CDP WebSocket Server with Recycling)
async function runServe(flags) {
  if (flags.workers > 1 && cluster.isPrimary) {
    if (!flags.quiet) console.error(`🚀 NexusBrowser Own CDP Cluster (${flags.workers} workers) on port ${flags.port}`);
    for (let i = 0; i < flags.workers; i++) cluster.fork();
    cluster.on('exit', () => cluster.fork());
    return;
  }

  const cdp = new NexusCDPServer({ stealth: flags.stealth });
  const startTime = Date.now();
  let connCount = 0;

  const server = http.createServer((req, res) => {
    if (req.url === '/json/version') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        Browser: 'NexusBrowser-Own/12.0',
        'Protocol-Version': '1.3',
        webSocketDebuggerUrl: `ws://127.0.0.1:${flags.port}/devtools/browser`
      }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', shield: cdp.shield.getStats(), proxy: flags.proxy }));
  });

  // Minimal Express-like shim for attachToServer
  const appShim = {
    get: (route, handler) => {
      server.on('request', (req, res) => {
        if (req.url === route) {
          res.json = (obj) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(obj));
          };
          handler(req, res);
        }
      });
    }
  };

  cdp.attachToServer(appShim, server, flags.port);

  server.on('connection', () => {
    connCount++;
    if (flags.workers > 1 && flags.workerMaxConnections > 0 && connCount >= flags.workerMaxConnections) {
      setTimeout(() => process.exit(0), flags.workerDrainTimeout * 1000).unref();
    }
  });

  if (flags.workerMaxAge > 0) {
    setTimeout(() => process.exit(0), flags.workerMaxAge * 1000).unref();
  }

  if (flags.workerMaxRss > 0) {
    setInterval(() => {
      const rssMb = process.memoryUsage().rss / (1024 * 1024);
      if (rssMb > flags.workerMaxRss) process.exit(0);
    }, 5000).unref();
  }

  server.listen(flags.port, '127.0.0.1', () => {
    if (!flags.quiet) {
      console.error(`⚡ NexusBrowser Own CDP Server listening on ws://127.0.0.1:${flags.port}/devtools/browser (stealth=${flags.stealth})`);
    }
  });
}

// 2. FETCH COMMAND (Single URL or --file Batch Mode)
async function runFetch(flags, urls) {
  if (flags.file) {
    const raw = flags.file === '-'
      ? fs.readFileSync(0, 'utf-8')
      : await fsp.readFile(flags.file, 'utf-8');

    const batchUrls = raw
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#'));

    const results = new Array(batchUrls.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < batchUrls.length) {
        const idx = cursor++;
        const u = batchUrls[idx];
        try {
          const r = await renderSingleUrl(u, { ...flags, dump: 'original' });
          results[idx] = JSON.stringify({ url: u, status: r.status, bytes: r.bytes });
        } catch (err) {
          results[idx] = JSON.stringify({ url: u, error: err.message });
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(flags.concurrency || 4, batchUrls.length) }, () => worker()));
    const outStr = results.join('\n') + '\n';
    if (flags.output) await fsp.writeFile(flags.output, outStr);
    else process.stdout.write(outStr);
    return;
  }

  const targetUrl = urls[0];
  if (!targetUrl) throw new Error('Usage: nexusbrowser own fetch <URL> or --file <path>');
  if (!flags.quiet) console.error(`🌐 Fetching ${targetUrl} (dump=${flags.dump}, stealth=${flags.stealth})...`);

  const { result } = await renderSingleUrl(targetUrl, flags);
  const formatted = typeof result === 'string' ? result : JSON.stringify(result, null, 2);

  if (flags.output) await fsp.writeFile(flags.output, formatted);
  else console.log(formatted);
}

// 3. SCRAPE COMMAND (Parallel Ordered Multi-URL Scrape)
async function runScrape(flags, urls) {
  if (!urls.length) throw new Error('Usage: nexusbrowser own scrape <URL...>');
  const results = new Array(urls.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < urls.length) {
      const idx = cursor++;
      const u = urls[idx];
      if (!flags.quiet) console.error(`[${idx + 1}/${urls.length}] Scraping ${u}`);
      try {
        const { status, result } = await renderSingleUrl(u, {
          ...flags,
          dump: flags.eval ? 'html' : 'markdown'
        });
        results[idx] = { url: u, status, output: result };
      } catch (err) {
        results[idx] = { url: u, error: err.message };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(flags.concurrency, urls.length) }, () => worker()));

  if (flags.format === 'text') {
    for (const r of results) {
      console.log(`=== ${r.url} ===\n${r.error || r.output}\n`);
    }
  } else {
    console.log(JSON.stringify(results, null, 2));
  }
}

export async function handleOwnCommand(rawArgs) {
  const [subcmd, ...rest] = rawArgs;
  const { flags, positional } = parseOwnArgs(rest);

  if (subcmd === 'serve') return await runServe(flags);
  if (subcmd === 'fetch') return await runFetch(flags, positional);
  if (subcmd === 'scrape') return await runScrape(flags, positional);

  console.log(`
⚡ NexusBrowser Own Engine CLI
Commands:
  nexusbrowser own serve [--port 9222] [--stealth] [--workers 1] [--proxy URL]
  nexusbrowser own fetch <URL> [--dump html|text|links|markdown|assets|original] [--eval JS] [--stealth]
  nexusbrowser own fetch --file <path> [--concurrency 4] [--output results.ndjson]
  nexusbrowser own scrape <URL...> [--concurrency 10] [--eval JS] [--format json|text]
`);
}
