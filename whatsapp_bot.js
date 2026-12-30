import fs from 'fs/promises';

const CONFIG_PATH = './whatsapp.json';

export async function getWhatsAppConfig() {
  try {
    const raw = await fs.readFile(CONFIG_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { enabled: false, phoneNumberId: '', accessToken: '', allowedPhone: '', verifyToken: 'nexus_wa_verify' };
  }
}

export async function saveWhatsAppConfig(cfg) {
  await fs.writeFile(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

export async function sendWhatsAppMessage(to, text) {
  const cfg = await getWhatsAppConfig();
  if (!cfg.enabled || !cfg.accessToken || !cfg.phoneNumberId) {
    return { error: 'WhatsApp Bot disabled ya credentials missing hain.' };
  }
  const res = await fetch(`https://facebook.com{cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${cfg.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text }
    })
  });
  return await res.json();
}

export class NexusWhatsAppBot {
  constructor(agentRunner = null) {
    this.agentRunner = agentRunner;
  }
  async start() {
    const cfg = await getWhatsAppConfig();
    if (!cfg.enabled) return { status: 'disabled' };
    console.log('💬 NexusWhatsAppBot initialized');
    return { status: 'running' };
  }
  async send(to, text) {
    return await sendWhatsAppMessage(to, text);
  }
}
