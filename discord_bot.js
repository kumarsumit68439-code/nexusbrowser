import fs from 'fs/promises';

const CONFIG_PATH = './discord.json';

export async function getDiscordConfig() {
  try {
    const raw = await fs.readFile(CONFIG_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { enabled: false, webhookUrl: '', allowedUserId: '' };
  }
}

export async function saveDiscordConfig(cfg) {
  await fs.writeFile(CONFIG_PATH, JSON.stringify(cfg, null, 2));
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
