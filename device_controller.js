import { exec } from 'child_process';
import os from 'os';
import fs from 'fs/promises';
import { promisify } from 'util';

const execAsync = promisify(exec);

export class NexusDeviceController {
  constructor() {
    this.platform = process.env.TERMUX_VERSION ? 'android' : os.platform(); // 'android', 'win32', 'linux', 'darwin'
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

  // 1. Open Any App or External Browser
  async openAppOrBrowser({ target, isUrl = false }) {
    await this.checkPerm('allowAppControl');

    let cmd = '';
    if (this.platform === 'android') {
      if (isUrl) {
        cmd = `termux-open-url "${target}"`;
      } else {
        // Launch Android app by package name or search via monkey
        cmd = `monkey -p ${target} -c android.intent.category.LAUNCHER 1 || am start -a android.intent.action.VIEW -d "${target}"`;
      }
    } else if (this.platform === 'win32') {
      cmd = `start "" "${target}"`;
    } else if (this.platform === 'darwin') {
      cmd = `open "${target}"`;
    } else {
      cmd = `xdg-open "${target}"`;
    }

    const { stdout, stderr } = await execAsync(cmd);
    return { status: 'launched', platform: this.platform, target, output: stdout || stderr || 'OK' };
  }

  // 2. Make Real Phone Call (Android Termux-API)
  async makePhoneCall({ phoneNumber }) {
    await this.checkPerm('allowPhoneCall');
    if (this.platform !== 'android') {
      throw new Error('Phone calls are only supported on Android Termux devices.');
    }
    const cleanNumber = phoneNumber.replace(/[^0-9+]/g, '');
    await execAsync(`termux-telephony-call ${cleanNumber}`);
    return { status: 'calling', number: cleanNumber };
  }

  // 3. Scan Device, Hardware, Battery, Storage & Local Network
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
        const { stdout: bat } = await execAsync('termux-battery-status');
        info.battery = JSON.parse(bat);
      } catch {
        info.battery = 'Termux:API app required for battery details';
      }
    }

    if (scanType === 'network') {
      try {
        const { stdout: net } = await execAsync('ip route || ifconfig || ipconfig');
        info.network = net.slice(0, 2000);
      } catch (e) {
        info.network = e.message;
      }
    }

    return info;
  }
}
