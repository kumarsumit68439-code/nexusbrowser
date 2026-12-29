import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

export class NexusDiscordBot {
  constructor() {
    this.running = false;
    this.ws = null;
    this.heartbeatTimer = null;
    this.seq = null;
  }

  async getConfig() {
    try {
      return JSON.parse(await fs.readFile('./discord.json', 'utf-8'));
    } catch {
      return { enabled: false };
    }
  }

  async sendChannelMessage(botToken, channelId, text) {
    const api = ['https:/', 'discord.com', 'api', 'v10'].join('/');
    try {
      await fetch(`${api}/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bot ${botToken}`
        },
        body: JSON.stringify({ content: String(text).slice(0, 1950) })
      });
    } catch (e) {
      console.error('Discord sendMessage error:', e.message);
    }
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.monitorLoop();
  }

  async monitorLoop() {
    while (this.running) {
      const cfg = await this.getConfig();
      if (!cfg.enabled || !cfg.botToken) {
        if (this.ws) {
          try { this.ws.close(); } catch {}
          this.ws = null;
        }
        await new Promise(r => setTimeout(r, 5000));
        continue;
      }

      if (!this.ws || this.ws.readyState !== 1) {
        await this.connectGateway(cfg);
      }
      await new Promise(r => setTimeout(r, 5000));
    }
  }

  async connectGateway(cfg) {
    try {
      const gwUrl = ['wss:/', 'gateway.discord.gg', '?v=10&encoding=json'].join('/');
      this.ws = new WebSocket(gwUrl);

      this.ws.onmessage = async (event) => {
        const payload = JSON.parse(event.data);
        const { op, d, s, t } = payload;
        if (s) this.seq = s;

        // Hello -> Start Heartbeat & Identify
        if (op === 10) {
          if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = setInterval(() => {
            if (this.ws?.readyState === 1) {
              this.ws.send(JSON.stringify({ op: 1, d: this.seq }));
            }
          }, d.heartbeat_interval);

          // Intents: GUILD_MESSAGES (512) + DIRECT_MESSAGES (4096) + MESSAGE_CONTENT (32768) = 37376
          this.ws.send(JSON.stringify({
            op: 2,
            d: {
              token: cfg.botToken,
              intents: 37376,
              properties: { os: 'linux', browser: 'nexusbots', device: 'nexusbots' }
            }
          }));
        }

        // Incoming Message Event
        if (t === 'MESSAGE_CREATE' && d && !d.author?.bot) {
          const liveCfg = await this.getConfig();
          if (!liveCfg.enabled) return;

          const content = (d.content || '').trim();
          // Trigger only on DMs or messages starting with !nexus
          const isDM = !d.guild_id;
          if (!isDM && !content.toLowerCase().startsWith('!nexus ')) return;

          const prompt = isDM ? content : content.slice(7).trim();
          if (!prompt) return;

          const authorId = String(d.author.id);
          const allowedId = String(liveCfg.allowedUserId || '').trim();

          // Strict Security: Reject all commands unless allowedUserId matches
          if (!allowedId || allowedId !== authorId) {
            await this.sendChannelMessage(liveCfg.botToken, d.channel_id, `⛔ Access Denied. Add your Discord User ID (\`${authorId}\`) in NexusBots Settings first.`);
            return;
          }

          await this.sendChannelMessage(liveCfg.botToken, d.channel_id, '🤖 Executing securely on NexusBots OS...');

          try {
            const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
            const preset = provData.presets[provData.activeProvider] || {};
            const activeFallbacks = (provData.fallbackPool || []).filter(
              f => (f.apiKey && f.apiKey.trim()) || (f.baseUrl && (f.baseUrl.includes('127.0.0.1') || f.baseUrl.includes('localhost')))
            );

            const agent = new NexusAgent({
              apiKey: provData.apiKey || process.env.NEXUS_API_KEY,
              baseUrl: provData.customBaseUrl || preset.baseUrl,
              model: provData.customModel || preset.defaultModel,
              fallbackPool: activeFallbacks
            });

            const reply = await agent.run(prompt);
            await this.sendChannelMessage(liveCfg.botToken, d.channel_id, reply);
          } catch (err) {
            await this.sendChannelMessage(liveCfg.botToken, d.channel_id, `❌ Task Failed: ${err.message}`);
          }
        }
      };

      this.ws.onclose = () => {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      };
    } catch (e) {
      console.error('Discord Gateway Error:', e.message);
    }
  }
}
