import { execFile } from 'child_process';
import os from 'os';
import fs from 'fs/promises';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export class NexusDeviceController {
  constructor() {
    this.platform = process.env.TERMUX_VERSION ? 'android' : os.platform();
  }

  async getPermissions() {
    const raw = await fs.readFile('./permissions.json', 'utf-8');
    return JSON.parse(raw);
  }

  async checkPerm(key) {
    const perms = await this.getPermissions();
    if (!perms[key]) {
      throw new Error(`Permission Denied: '${key}' is disabled in permissions.json`);
    }
  }

  async openAppOrBrowser({ target, isUrl = false }) {
    await this.checkPerm('allowAppControl');
    const cleanTarget = String(target || '').trim();
    if (!cleanTarget) throw new Error('Target cannot be empty.');

    if (isUrl) {
      const parsed = new URL(cleanTarget);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Security Block: Only http:// and https:// URLs are allowed.');
      }
    } else if (!/^[a-zA-Z0-9._-]+$/.test(cleanTarget)) {
      throw new Error('Security Block: Invalid app package/name characters.');
    }

    if (this.platform === 'android') {
      if (isUrl) {
        await execFileAsync('termux-open-url', [cleanTarget]);
      } else {
        await execFileAsync('monkey', ['-p', cleanTarget, '-c', 'android.intent.category.LAUNCHER', '1']);
      }
    } else if (this.platform === 'win32') {
      await execFileAsync('cmd.exe', ['/c', 'start', '', cleanTarget]);
    } else if (this.platform === 'darwin') {
      await execFileAsync('open', [cleanTarget]);
    } else {
      await execFileAsync('xdg-open', [cleanTarget]);
    }

    return { status: 'launched', platform: this.platform, target: cleanTarget };
  }

  async makePhoneCall({ phoneNumber }) {
    await this.checkPerm('allowPhoneCall');
    if (this.platform !== 'android') {
      throw new Error('Phone calls are only supported on Android Termux devices.');
    }
    const cleanNumber = String(phoneNumber || '').replace(/[^0-9+]/g, '');
    if (cleanNumber.length < 3) throw new Error('Invalid phone number.');
    await execFileAsync('termux-telephony-call', [cleanNumber]);
    return { status: 'calling', number: cleanNumber };
  }

  async scanSystem({ scanType = 'full' }) {
    await this.checkPerm('allowSystemScan');

    const info = {
      platform: this.platform,
      hostname: os.hostname(),
      arch: os.arch(),
      cpus: os.cpus().length,
      freeMemoryMB: Math.round(os.freemem() / 1024 / 1024),
      totalMemoryMB: Math.round(os.totalmem() / 1024 / 1024),
      uptimeMinutes: Math.round(os.uptime() / 60)
    };

    if (this.platform === 'android') {
      try {
        const { stdout: bat } = await execFileAsync('termux-battery-status');
        info.battery = JSON.parse(bat);
      } catch {
        info.battery = 'Termux:API app required for battery details';
      }
    }

    if (scanType === 'network') {
      info.networkInterfaces = os.networkInterfaces();
    }

    return info;
  }
}
