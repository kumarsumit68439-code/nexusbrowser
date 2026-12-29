import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

export class NexusTelegramBot {
  constructor() {
    this.running = false;
    this.offset = 0;
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.pollLoop();
  }

  async sendReply(api, chatId, text) {
    try {
      await fetch(`${api}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 4000) })
      });
    } catch (e) {
      console.error('Telegram sendMessage error:', e.message);
    }
  }

  async pollLoop() {
    const tgPrefix = ['https:/', 'api.telegram.org', 'bot'].join('/');
    while (this.running) {
      try {
        const cfg = JSON.parse(await fs.readFile('./telegram.json', 'utf-8'));
        if (!cfg.enabled || !cfg.botToken) {
          await new Promise(r => setTimeout(r, 5000));
          continue;
        }

        const api = `${tgPrefix}${cfg.botToken}`;
        const res = await fetch(`${api}/getUpdates?offset=${this.offset + 1}&timeout=20`);
        const data = await res.json();

        if (data.ok && data.result) {
          for (const upd of data.result) {
            this.offset = upd.update_id;
            const msg = upd.message;
            if (!msg || !msg.text) continue;

            const chatId = String(msg.chat.id);
            const allowed = String(cfg.allowedChatId || '').trim();

            // Strict security: Reject all commands if allowedChatId is empty or mismatched
            if (!allowed || allowed !== chatId) {
              await this.sendReply(api, chatId, `⛔ Access Denied. Configure allowedChatId (${chatId}) in NexusBots Settings first.`);
              continue;
            }

            await this.sendReply(api, chatId, '🤖 Executing on NexusBots OS...');

            try {
              const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
              const preset = provData.presets[provData.activeProvider] || {};
              const activeFallbacks = (provData.fallbackPool || []).filter(f => (f.apiKey && f.apiKey.trim()) || (f.baseUrl && (f.baseUrl.includes('127.0.0.1') || f.baseUrl.includes('localhost'))));

              const agent = new NexusAgent({
                apiKey: provData.apiKey || process.env.NEXUS_API_KEY,
                baseUrl: provData.customBaseUrl || preset.baseUrl,
                model: provData.customModel || preset.defaultModel,
                fallbackPool: activeFallbacks
              });

              const reply = await agent.run(msg.text);
              await this.sendReply(api, chatId, reply);
            } catch (taskErr) {
              console.error('Telegram Agent Task Error:', taskErr.message);
              await this.sendReply(api, chatId, `❌ Task Failed: ${taskErr.message}`);
            }
          }
        }
      } catch (loopErr) {
        console.error('Telegram Polling Error:', loopErr.message);
        await new Promise(r => setTimeout(r, 5000));
      }
    }
  }
}
