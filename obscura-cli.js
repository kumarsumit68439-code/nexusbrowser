#!/usr/bin/env node
import { ObscuraNexusCore } from './nexus_skills.js';

const core = new ObscuraNexusCore();
const [,, cmd, arg1, arg2] = process.argv;

async function main() {
  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(`
⚡ Obscura Native/Hybrid CLI (Powered by NexusBrowser)
Usage:
  obscura open <url>              Open URL using Obscura Rust/V8 Engine
  obscura eval <url> "<js>"       Run JS on webpage
  obscura markdown <url>          Distill clean Markdown (70% token saver)
  obscura sniff <url>             Sniff hidden REST/GraphQL API endpoints
  obscura scrape <url1,url2,...>  Parallel RAM-safe multi-URL scrape
`);
    process.exit(0);
  }

  if (cmd === 'open') {
    console.log(JSON.stringify(await core.obscuraNavigate(arg1), null, 2));
  } else if (cmd === 'eval') {
    await core.obscuraNavigate(arg1, false);
    console.log(JSON.stringify(await core.obscuraEval(arg2), null, 2));
  } else if (cmd === 'markdown') {
    await core.obscuraNavigate(arg1, false);
    console.log((await core.skillMarkdownDistill()).markdown);
  } else if (cmd === 'sniff') {
    await core.obscuraNavigate(arg1, false);
    console.log(JSON.stringify(await core.skillApiSniffer(), null, 2));
  } else if (cmd === 'scrape') {
    const urls = (arg1 || '').split(',').filter(Boolean);
    console.log(JSON.stringify(await core.skillParallelScrape(urls), null, 2));
  } else {
    console.error('Unknown command. Run: obscura --help');
  }
}

main().catch(err => {
  console.error('❌ Obscura Error:', err.message);
  process.exit(1);
});
