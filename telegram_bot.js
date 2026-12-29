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

  async pollLoop() {
    while (this.running) {
      try {
        const cfg = JSON.parse(await fs.readFile('./telegram.json', 'utf-8'));
        if (!cfg.enabled || !cfg.botToken) {
          await new Promise(r => setTimeout(r, 5000));
          continue;
        }

        const api = `https://api.telegram.org/bot${cfg.botToken}`;
        const res = await fetch(`${api}/getUpdates?offset=${this.offset + 1}&timeout=20`);
        const data = await res.json();

        if (data.ok && data.result) {
          for (const upd of data.result) {
            this.offset = upd.update_id;
            const msg = upd.message;
            if (!msg || !msg.text) continue;

            const chatId = String(msg.chat.id);
            if (cfg.allowedChatId && String(cfg.allowedChatId) !== chatId) {
              await fetch(`${api}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text: `⛔ Unauthorized Chat ID: ${chatId}` })
              });
              continue;
            }

            await fetch(`${api}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: chatId, text: '🤖 Executing on NexusBots OS...' })
            });

            const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
            const preset = provData.presets[provData.activeProvider] || {};
            const activeFallbacks = (provData.fallbackPool || []).filter(f => f.apiKey && f.apiKey.trim() !== '');

            const agent = new NexusAgent({
              apiKey: provData.apiKey || process.env.NEXUS_API_KEY,
              baseUrl: provData.customBaseUrl || preset.baseUrl,
              model: provData.customModel || preset.defaultModel,
              fallbackPool: activeFallbacks
            });

            const reply = await agent.run(msg.text);
            await fetch(`${api}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: chatId, text: reply.slice(0, 4000) })
            });
          }
        }
      } catch {
        await new Promise(r => setTimeout(r, 4000));
      }
    }
  }
}
