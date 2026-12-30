import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';

let sock = null;
let isConnected = false;

export async function startWhatsAppBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./wa_auth');
  sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false
  });

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('\n📱 Scan this QR Code in WhatsApp -> Linked Devices:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      isConnected = true;
      console.log('✅ NexusBrowser WhatsApp Bot Connected!');
    } else if (connection === 'close') {
      isConnected = false;
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startWhatsAppBot();
    }
  });
}

export async function sendWhatsAppMessage(phone, text) {
  if (!sock || !isConnected) {
    throw new Error('WhatsApp Bot not linked yet. Run node whatsapp_bot.js and scan QR.');
  }
  const jid = phone.replace(/[^0-9]/g, '') + '@s.whatsapp.net';
  await sock.sendMessage(jid, { text });
  return { success: true, to: jid };
}

if (process.argv[1].endsWith('whatsapp_bot.js')) {
  startWhatsAppBot();
}
