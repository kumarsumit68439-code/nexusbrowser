import fs from 'fs/promises';

const DISCORD_CFG_PATH = './discord.json';

export async function getDiscordConfig() {
  try {
    const raw = await fs.readFile(DISCORD_CFG_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { enabled: false, botToken: '', webhookUrl: '', allowedUserId: '' };
  }
}

export async function saveDiscordConfig(cfg) {
  await fs.writeFile(DISCORD_CFG_PATH, JSON.stringify(cfg, null, 2));
}

export async function sendDiscordAlert(content) {
  const cfg = await getDiscordConfig();
  if (!cfg.enabled || !cfg.webhookUrl) {
    return { error: 'Discord integration disabled ya webhookUrl missing hai.' };
  }
  const res = await fetch(cfg.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content })
  });
  return { status: res.status, ok: res.ok };
}

export class NexusDiscordBot {
  constructor(agentRunner = null) {
    this.agentRunner = agentRunner;
    this.running = false;
  }

  async start() {
    const cfg = await getDiscordConfig();
    if (!cfg.enabled) return { status: 'disabled' };
    this.running = true;
    console.log('🤖 NexusDiscordBot initialized');
    return { status: 'running' };
  }

  async stop() {
    this.running = false;
  }

  async send(content) {
    return await sendDiscordAlert(content);
  }
}
