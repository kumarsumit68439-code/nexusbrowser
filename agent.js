import { ObscuraNexusCore } from "./nexus_skills.js";
import { NexusDevTools } from './dev_tools.js';
import fs from 'fs/promises';
import { NexusEngine } from './engine.js';
import { MiniComputer } from './minicomputer.js';
import { NexusDeviceController } from './device_controller.js';
import { NexusMemory } from './memory.js';

const cooldownMap = new Map();

export class NexusAgent {
  constructor({ apiKey, baseUrl, model, fallbackPool = [] }) {
    const defaultGroq = ['https:/', 'groq.com', 'openai', 'v1'].join('/');
    this.primary = {
      apiKey: (apiKey || '').trim(),
      baseUrl: (baseUrl || defaultGroq).replace(/\/+$/, ''),
      model: model || 'llama-3.1-8b-instant'
    };
    this.fallbackPool = fallbackPool;
    this.browser = new NexusEngine();
    this.pc = new MiniComputer();
    this.device = new NexusDeviceController();
    this.memory = new NexusMemory();
    this.dev = new NexusDevTools();
  }

  isLocalEndpoint(url) {
    return url.includes('127.0.0.1') || url.includes('localhost') || url.includes('0.0.0.0');
  }

  compactMessages(messages) {
    if (messages.length <= 6) return messages;
    return messages.map((m, idx) => {
      if (idx > 1 && idx < messages.length - 3 && m.role === 'tool' && typeof m.content === 'string' && m.content.length > 350) {
        return { ...m, content: m.content.slice(0, 350) + '...[trimmed]' };
      }
      return m;
    });
  }

  getTools() {
    return [
      {
        type: "function",
        function: {
          name: "intercept_apis",
          description: "Capture hidden XHR/Fetch/GraphQL background API endpoints and JSON responses from a webpage",
          parameters: {
            type: "object",
            properties: {
              url: { type: "string" },
              filterKeyword: { type: "string", description: "Optional URL filter keyword" }
            },
            required: ["url"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "code_sandbox",
          description: "Write and execute Python, Node.js, or Bash code in an isolated sandbox and return stdout/stderr",
          parameters: {
            type: "object",
            properties: {
              language: { type: "string", enum: ["node", "python", "bash"] },
              code: { type: "string" }
            },
            required: ["language", "code"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "git_push",
          description: "Stage, commit, and push code changes to GitHub automatically",
          parameters: {
            type: "object",
            properties: {
              repoPath: { type: "string", default: "." },
              message: { type: "string" },
              branch: { type: "string", default: "main" }
            },
            required: ["message"]
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search web for live data',
          parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_fetch',
          description: 'Fetch URL via auto, cheerio, jsdom, chromium, playwright, obscura, tls-stealth (Cloudflare/WAF JA3 fingerprint bypass), or cdp-raw (direct Chrome DevTools Protocol)',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              engine: { type: 'string', enum: ['auto', 'cheerio', 'jsdom', 'chromium', 'playwright', 'obscura', 'tls-stealth', 'cdp-raw'], default: 'auto' },
              screenshotPath: { type: 'string' },
              proxy: { type: 'string' }
            },
            required: ['url']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'vision_analyze',
          description: 'Take a screenshot of a URL or read an existing PNG image and visually analyze UI/text/charts using Vision AI',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Optional URL to capture screenshot first' },
              imagePath: { type: 'string', default: './vision_capture.png' },
              question: { type: 'string', default: 'Describe everything visible on this screen in detail.' }
            },
            required: ['question']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'swarm_execute',
          description: 'Run Multi-Agent Swarm (Parallel Researchers + Synthesizer) for complex multi-step tasks',
          parameters: {
            type: 'object',
            properties: {
              goal: { type: 'string' },
              subTasks: { type: 'array', items: { type: 'string' }, description: '2 to 4 parallel sub-tasks for worker agents' }
            },
            required: ['goal', 'subTasks']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'memory_store',
          description: 'Save important facts, preferences, or research into persistent long-term memory',
          parameters: {
            type: 'object',
            properties: { topic: { type: 'string' }, fact: { type: 'string' } },
            required: ['topic', 'fact']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'memory_recall',
          description: 'Search long-term memory for past saved facts',
          parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_submit_form',
          description: 'Fill and submit web form',
          parameters: {
            type: 'object',
            properties: { formIndex: { type: 'number', default: 0 }, fields: { type: 'object' } },
            required: ['fields']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_eval',
          description: 'Run JS in loaded DOM',
          parameters: { type: 'object', properties: { script: { type: 'string' } }, required: ['script'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'open_app_or_browser',
          description: 'Open app or URL on device',
          parameters: {
            type: 'object',
            properties: { target: { type: 'string' }, isUrl: { type: 'boolean' } },
            required: ['target']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'make_phone_call',
          description: 'Place phone call on Android',
          parameters: { type: 'object', properties: { phoneNumber: { type: 'string' } }, required: ['phoneNumber'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'scan_device',
          description: 'Scan hardware, RAM, battery, network',
          parameters: { type: 'object', properties: { scanType: { type: 'string', enum: ['full', 'network'] } } }
        }
      },
      {
        type: 'function',
        function: {
          name: 'terminal_exec',
          description: 'Run CLI command (if permitted)',
          parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'file_manager',
          description: 'Read, write, copy, cut, delete files',
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['read', 'write', 'copy', 'cut', 'delete'] },
              source: { type: 'string' },
              destination: { type: 'string' },
              content: { type: 'string' }
            },
            required: ['action', 'source']
          }
        }
      }
    ];
  }

  async analyzeScreenshotWithVision({ url, imagePath = './vision_capture.png', question }) {
    if (url) {
      await this.browser.fetchWithChromium(url, { screenshotPath: imagePath });
    }
    const imgBuf = await fs.readFile(imagePath);
    const base64Img = imgBuf.toString('base64');

    const candidates = [this.primary, ...this.fallbackPool];
    for (const cfg of candidates) {
      const isLocal = this.isLocalEndpoint(cfg.baseUrl || '');
      if (!cfg.apiKey && !isLocal) continue;

      const endpoint = cfg.baseUrl.endsWith('/chat/completions')
        ? cfg.baseUrl
        : `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;

      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers['Authorization'] = `Bearer ${cfg.apiKey}`;

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cfg.model,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: question },
                  { type: 'image_url', image_url: { url: `data:image/png;base64,${base64Img}` } }
                ]
              }
            ],
            max_tokens: 800
          })
        });
        const data = await res.json();
        if (data.choices && data.choices[0]) {
          return {
            status: 'vision_ok',
            modelUsed: cfg.model,
            imagePath,
            analysis: data.choices[0].message.content
          };
        }
      } catch {
        // Try next provider in pool if primary doesn't support vision
      }
    }
    return { status: 'screenshot_saved_only', imagePath, note: 'Screenshot saved, configure a Vision model (e.g. gemini-2.5-flash) for image reading.' };
  }

  async runSwarm({ goal, subTasks }, onLog) {
    onLog(`🐝 [Swarm Mode] Launching ${subTasks.length} parallel worker agents for: "${goal}"`);
    const workerResults = await Promise.all(
      subTasks.slice(0, 4).map(async (sub, idx) => {
        const worker = new NexusAgent({
          apiKey: this.primary.apiKey,
          baseUrl: this.primary.baseUrl,
          model: this.primary.model,
          fallbackPool: this.fallbackPool
        });
        const res = await worker.run(`Worker #${idx + 1} Sub-Task: ${sub}. Return concise factual findings.`, () => {});
        return { worker: idx + 1, subTask: sub, output: res };
      })
    );
    return { swarmStatus: 'completed', goal, workerResults };
  }

  async callLLMWithFallback(messages, onLog, stats, useTools = true) {
    const now = Date.now();
    const candidates = [this.primary, ...this.fallbackPool];
    let lastError = null;
    const optimizedMessages = this.compactMessages(messages);

    for (let i = 0; i < candidates.length; i++) {
      const cfg = candidates[i];
      const isLocal = this.isLocalEndpoint(cfg.baseUrl || '');
      if (!cfg.apiKey && !isLocal) continue;

      const keySig = `${cfg.baseUrl}:${cfg.apiKey?.slice(-6) || 'local'}`;
      if (now < (cooldownMap.get(keySig) || 0)) continue;

      const endpoint = cfg.baseUrl.endsWith('/chat/completions')
        ? cfg.baseUrl
        : `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;

      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers['Authorization'] = `Bearer ${cfg.apiKey}`;

      const payload = {
        model: cfg.model,
        messages: optimizedMessages,
        max_tokens: 1024
      };
      if (useTools) {
        payload.tools = this.getTools();
        payload.tool_choice = 'auto';
      }

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (data.choices && data.choices[0]) {
          const rawLen = JSON.stringify(messages).length;
          const optLen = JSON.stringify(optimizedMessages).length;
          stats.savedTokens += Math.max(0, Math.round((rawLen - optLen) / 4));
          stats.promptTokens += data.usage?.prompt_tokens || Math.round(optLen / 4);
          stats.completionTokens += data.usage?.completion_tokens || Math.round((data.choices[0].message.content || '').length / 4);

          if (i > 0) onLog(`🔄 Switched to Pool #${i + 1}: ${cfg.model}`);
          return data.choices[0].message;
        }
        throw new Error(JSON.stringify(data.error || data));
      } catch (err) {
        lastError = err;
        if (err.message.includes('429') || err.message.toLowerCase().includes('rate') || err.message.toLowerCase().includes('quota')) {
          cooldownMap.set(keySig, Date.now() + 60000);
        }
        onLog(`⚠️ [${cfg.model}] skipped (${err.message.slice(0, 55)}). Rotating...`);
      }
    }
    throw new Error(`All providers busy/failed. Last: ${lastError?.message || 'Add fallback keys'}`);
  }

  async run(userPrompt, onLog = console.log, statsOut = null) {
    const stats = { promptTokens: 0, completionTokens: 0, savedTokens: 0 };
    const perms = await this.pc.getPermissions();
    const enabledTools = Object.entries(perms).filter(([k, v]) => v === true).map(([k]) => k).join(',');
    const recalled = await this.memory.recall(userPrompt, 4);
    const memBlock = recalled.length ? `\nRelevant Long-Term Memory:\n${recalled.join('\n')}` : '';

    const messages = [
      {
        role: 'system',
        content: `${perms.customInstructions} OS:${this.device.platform}. Enabled:[${enabledTools}]. Use memory_store to remember important facts, vision_analyze to inspect screenshots, and swarm_execute for parallel research.${memBlock}`
      },
      { role: 'user', content: userPrompt }
    ];

    for (let step = 1; step <= 14; step++) {
      const msg = await this.callLLMWithFallback(messages, onLog, stats, true);
      messages.push(msg);

      if (msg.tool_calls && msg.tool_calls.length > 0) {
        for (const call of msg.tool_calls) {
          const args = JSON.parse(call.function.arguments || '{}');
          onLog(`⚡ [Step ${step}] ${call.function.name}`);

          let result;
          try {
            if (call.function.name === "intercept_apis") {
              if (!perms.allowBrowser) throw new Error("Browser disabled");
              result = await this.browser.interceptNetworkAPIs(args.url, args.filterKeyword);
            } else if (call.function.name === "code_sandbox") {
              result = await this.dev.runCodeSandbox(args);
            } else if (call.function.name === "git_push") {
              result = await this.dev.gitAutoPush(args);
            } else if (call.function.name === 'web_search') {
              if (!perms.allowSearch) throw new Error('Search disabled');
              result = await this.browser.searchWeb(args.query);
            } else if (call.function.name === 'browser_fetch') {
              if (!perms.allowBrowser) throw new Error('Browser disabled');
              result = await this.browser.fetchPage(args.url, 'tab-1', args);
            } else if (call.function.name === 'vision_analyze') {
              if (!perms.allowBrowser) throw new Error('Browser disabled');
              result = await this.analyzeScreenshotWithVision(args);
            } else if (call.function.name === 'swarm_execute') {
              result = await this.runSwarm(args, onLog);
            } else if (call.function.name === 'memory_store') {
              result = await this.memory.saveFact(args);
            } else if (call.function.name === 'memory_recall') {
              result = { memories: await this.memory.recall(args.query, 6) };
            } else if (call.function.name === 'browser_submit_form') {
              if (!perms.allowBrowser) throw new Error('Browser disabled');
              result = await this.browser.submitForm(args);
            } else if (call.function.name === 'browser_eval') {
              result = { result: this.browser.evalJS(args.script) };
            } else if (call.function.name === 'open_app_or_browser') {
              result = await this.device.openAppOrBrowser(args);
            } else if (call.function.name === 'make_phone_call') {
              result = await this.device.makePhoneCall(args);
            } else if (call.function.name === 'scan_device') {
              result = await this.device.scanSystem(args);
            } else if (call.function.name === 'terminal_exec') {
              result = await this.pc.runCommand(args.command);
            } else if (call.function.name === 'file_manager') {
              result = await this.pc.fileAction(args);
            }
          } catch (err) {
            result = { error: err.message };
          }

          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(result)
          });
        }
      } else {
        const totalUsed = stats.promptTokens + stats.completionTokens;
        const pct = totalUsed + stats.savedTokens > 0 ? Math.round((stats.savedTokens / (totalUsed + stats.savedTokens)) * 100) : 0;
        onLog(`📊 Token Meter -> Used: ${totalUsed} | Saved: ${stats.savedTokens} (${pct}% saved)`);
        if (statsOut) Object.assign(statsOut, stats, { totalUsed, savedPercent: pct });
        return msg.content;
      }
    }
    return 'Max steps reached.';
  }
}
