import { NexusEngine } from './engine.js';
import { MiniComputer } from './minicomputer.js';
import { NexusDeviceController } from './device_controller.js';

export class NexusAgent {
  constructor({ apiKey, baseUrl, model }) {
    this.apiKey = apiKey || 'no-key-needed';
    this.baseUrl = (baseUrl || 'https://groq.com').replace(/\/+$/, '');
    this.model = model || 'llama-3.3-70b-versatile';
    this.browser = new NexusEngine();
    this.pc = new MiniComputer();
    this.device = new NexusDeviceController();
  }

  getTools() {
    return [
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search the internet for live data and URLs',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'browser_fetch',
          description: 'Fetch webpage content and links in headless engine',
          parameters: {
            type: 'object',
            properties: { url: { type: 'string' } },
            required: ['url']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'open_app_or_browser',
          description: 'Open a real app (e.g. com.whatsapp, com.android.chrome, notepad) or launch a URL in the device browser',
          parameters: {
            type: 'object',
            properties: {
              target: { type: 'string', description: 'Package name, app name, or full URL' },
              isUrl: { type: 'boolean', description: 'True if opening a website URL in real browser' }
            },
            required: ['target']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'make_phone_call',
          description: 'Place a real phone call on Android device (requires allowPhoneCall permission)',
          parameters: {
            type: 'object',
            properties: { phoneNumber: { type: 'string' } },
            required: ['phoneNumber']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'scan_device',
          description: 'Scan PC/Laptop/Phone hardware, RAM, CPU, battery, and network status',
          parameters: {
            type: 'object',
            properties: {
              scanType: { type: 'string', enum: ['full', 'network'] }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'terminal_exec',
          description: 'Run a real CLI shell command on the PC/Laptop/Termux',
          parameters: {
            type: 'object',
            properties: { command: { type: 'string' } },
            required: ['command']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'file_manager',
          description: 'Read, write, copy, cut, or delete files on device',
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

  async run(userPrompt, onLog = console.log) {
    const perms = await this.pc.getPermissions();
    const messages = [
      {
        role: 'system',
        content: `${perms.customInstructions}\nDevice OS: ${this.device.platform}\nActive Permissions: ${JSON.stringify(perms)}`
      },
      { role: 'user', content: userPrompt }
    ];

    for (let step = 1; step <= 12; step++) {
      const endpoint = this.baseUrl.endsWith('/chat/completions')
        ? this.baseUrl
        : `${this.baseUrl}/chat/completions`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': 'http://127.0.0.1:9222',
          'X-Title': 'NexusBots OS'
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools: this.getTools(),
          tool_choice: 'auto'
        })
      });

      const data = await res.json();
      if (!data.choices) throw new Error(JSON.stringify(data));

      const msg = data.choices[0].message;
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
              result = await this.browser.fetchPage(args.url);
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
            onLog(`❌ Blocked/Error: ${err.message}`);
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
