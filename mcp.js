#!/usr/bin/env node
import readline from 'readline';
import { ObscuraNexusCore } from './nexus_skills.js';

const core = new ObscuraNexusCore();

const TOOLS = [
  // Obscura Engine Tools
  {
    name: 'obscura_navigate',
    description: 'Navigate to a URL using Obscura Native Rust/V8 Engine with session persistence',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        useRust: { type: 'boolean', default: true }
      },
      required: ['url']
    }
  },
  {
    name: 'obscura_eval',
    description: 'Run JavaScript inside the active Obscura DOM context',
    inputSchema: {
      type: 'object',
      properties: { script: { type: 'string' } },
      required: ['script']
    }
  },
  {
    name: 'obscura_query',
    description: 'Query DOM elements using CSS selector via Obscura',
    inputSchema: {
      type: 'object',
      properties: { selector: { type: 'string' } },
      required: ['selector']
    }
  },
  // Custom Nexus Skills
  {
    name: 'skill_markdown_distill',
    description: 'Custom Skill: Convert current webpage into clean token-saving Markdown',
    inputSchema: {
      type: 'object',
      properties: { maxLength: { type: 'number', default: 4500 } }
    }
  },
  {
    name: 'skill_api_sniffer',
    description: 'Custom Skill: Scan webpage source for hidden REST/GraphQL API endpoints',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'skill_parallel_scrape',
    description: 'Custom Skill: Scrape multiple URLs concurrently using RAM-safe worker pool',
    inputSchema: {
      type: 'object',
      properties: {
        urls: { type: 'array', items: { type: 'string' } },
        concurrency: { type: 'number', default: 3 }
      },
      required: ['urls']
    }
  }
];

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }

  const send = (result) => {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) + '\n');
  };

  if (req.method === 'initialize') {
    return send({
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'nexus-obscura-hybrid', version: '11.5.0' }
    });
  }

  if (req.method === 'tools/list') {
    return send({ tools: TOOLS });
  }

  if (req.method === 'tools/call') {
    const { name, arguments: args } = req.params;
    try {
      let data;
      if (name === 'obscura_navigate') data = await core.obscuraNavigate(args.url, args.useRust);
      else if (name === 'obscura_eval') data = await core.obscuraEval(args.script);
      else if (name === 'obscura_query') data = await core.obscuraQuery(args.selector);
      else if (name === 'skill_markdown_distill') data = await core.skillMarkdownDistill(args.maxLength);
      else if (name === 'skill_api_sniffer') data = await core.skillApiSniffer();
      else if (name === 'skill_parallel_scrape') data = await core.skillParallelScrape(args.urls, args.concurrency);
      else throw new Error(`Unknown tool/skill: ${name}`);

      return send({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
    } catch (err) {
      return send({ isError: true, content: [{ type: 'text', text: err.message }] });
    }
  }
});
