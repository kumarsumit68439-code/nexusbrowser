import { NexusEngine } from './engine.js';
import { MiniComputer } from './minicomputer.js';
import { NexusDeviceController } from './device_controller.js';

export class NexusAgent {
  constructor({ apiKey, baseUrl, model, fallbackPool = [] }) {
    const defaultGroq = ['https:/', 'api.groq.com', 'openai', 'v1'].join('/');
    this.primary = {
      apiKey: (apiKey || '').trim(),
      baseUrl: (baseUrl || defaultGroq).replace(/\/+$/, ''),
      model: model || 'llama-3.3-70b-versatile'
    };
    this.fallbackPool = fallbackPool;
    this.browser = new NexusEngine();
    this.pc = new MiniComputer();
    this.device = new NexusDeviceController();
  }

  isLocalEndpoint(url) {
    return url.includes('127.0.0.1') || url.includes('localhost') || url.includes('0.0.0.0');
  }

  getTools() {
    return [
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search the real internet for live data and URLs',
          parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_fetch',
          description: 'Fetch webpage using Penta-Engine router: auto, cheerio, jsdom, chromium, playwright, or obscura',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              engine: { type: 'string', enum: ['auto', 'cheerio', 'jsdom', 'chromium', 'playwright', 'obscura'], default: 'auto' },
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
          name: 'browser_submit_form',
          description: 'Auto-fill and submit a web form with session cookies',
          parameters: {
            type: 'object',
            properties: {
              formIndex: { type: 'number', default: 0 },
              fields: { type: 'object' }
            },
            required: ['fields']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_eval',
          description: 'Run JavaScript inside the loaded webpage DOM',
          parameters: { type: 'object', properties: { script: { type: 'string' } }, required: ['script'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'open_app_or_browser',
          description: 'Launch an app or URL in the real device browser',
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
          description: 'Place a real phone call on Android device',
          parameters: { type: 'object', properties: { phoneNumber: { type: 'string' } }, required: ['phoneNumber'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'scan_device',
          description: 'Scan device hardware, RAM, battery, and network status',
          parameters: { type: 'object', properties: { scanType: { type: 'string', enum: ['full', 'network'] } } }
        }
      },
      {
        type: 'function',
        function: {
          name: 'terminal_exec',
          description: 'Run a real CLI shell command on the device (requires allowTerminal permission)',
          parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] }
        }
      },
      {
        type: 'function',
        function: {
          name: 'file_manager',
          description: 'Read, write, copy, cut, or delete files',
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

  async callLLMWithFallback(messages, onLog) {
    const candidates = [this.primary, ...this.fallbackPool];
    let lastError = null;

    for (let i = 0; i < candidates.length; i++) {
      const cfg = candidates[i];
      const isLocal = this.isLocalEndpoint(cfg.baseUrl || '');

      // Allow keyless execution if endpoint is localhost/Ollama; otherwise require API key
      if (!cfg.apiKey && !isLocal) continue;

      const endpoint = cfg.baseUrl.endsWith('/chat/completions')
        ? cfg.baseUrl
        : `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;

      const headers = {
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://127.0.0.1:9222',
        'X-Title': 'NexusBots OS v6.1'
      };
      if (cfg.apiKey) headers['Authorization'] = `Bearer ${cfg.apiKey}`;

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cfg.model,
            messages,
            tools: this.getTools(),
            tool_choice: 'auto'
          })
        });

        const data = await res.json();
        if (data.choices && data.choices[0]) {
          if (i > 0) onLog(`🔄 Auto-Fallback switched to: ${cfg.model} (${cfg.baseUrl})`);
          return data.choices[0].message;
        }
        throw new Error(JSON.stringify(data.error || data));
      } catch (err) {
        lastError = err;
        onLog(`⚠️ Provider [${cfg.model}] failed (${err.message.slice(0, 70)}). Trying next...`);
      }
    }
    throw new Error(`All configured AI providers failed or missing API key. Last error: ${lastError?.message || 'No valid key/local endpoint'}`);
  }

  async run(userPrompt, onLog = console.log) {
    const perms = await this.pc.getPermissions();
    const messages = [
      {
        role: 'system',
        content: `${perms.customInstructions}\nDevice OS: ${this.device.platform}\nActive Permissions: ${JSON.stringify(perms)}`
      },
      { role: 'user', content: userPrompt }
    ];

    for (let step = 1; step <= 14; step++) {
      const msg = await this.callLLMWithFallback(messages, onLog);
      messages.push(msg);

      if (msg.tool_calls && msg.tool_calls.length > 0) {
        for (const call of msg.tool_calls) {
          const args = JSON.parse(call.function.arguments || '{}');
          onLog(`🤖 [Step ${step}] ${call.function.name} -> ${JSON.stringify(args)}`);

          let result;
          try {
            if (call.function.name === 'web_search') {
              if (!perms.allowSearch) throw new Error('Search permission disabled');
              result = await this.browser.searchWeb(args.query);
            } else if (call.function.name === 'browser_fetch') {
              if (!perms.allowBrowser) throw new Error('Browser permission disabled');
              result = await this.browser.fetchPage(args.url, 'tab-1', args);
            } else if (call.function.name === 'browser_submit_form') {
              if (!perms.allowBrowser) throw new Error('Browser permission disabled');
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
            onLog(`❌ Tool Error: ${err.message}`);
          }

          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(result)
          });
        }
      } else {
        return msg.content;
      }
    }
    return 'Max execution steps reached.';
  }
}
