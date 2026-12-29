import { exec } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const execAsync = promisify(exec);
const PROTECTED_FILES = new Set([
  'permissions.json',
  'auth.json',
  'providers.json',
  'telegram.json',
  'tasks.json',
  '.env'
]);

export class MiniComputer {
  assertSafePath(targetPath) {
    if (!targetPath) throw new Error('Invalid file path.');
    const base = path.basename(path.resolve(targetPath));
    if (PROTECTED_FILES.has(base) || base.startsWith('.env')) {
      throw new Error(`Security Block: '${base}' is protected and cannot be modified or read by AI.`);
    }
  }

  async getPermissions() {
    const raw = await fs.readFile('./permissions.json', 'utf-8');
    return JSON.parse(raw);
  }

  async runCommand(command) {
    const perms = await this.getPermissions();
    if (!perms.allowTerminal) throw new Error('Permission Denied: Terminal access is OFF.');

    for (const bad of perms.blockedCommands) {
      if (command.includes(bad)) throw new Error(`Blocked dangerous command: ${bad}`);
    }

    const { stdout, stderr } = await execAsync(command, { timeout: 30000, maxBuffer: 1024 * 1024 * 5 });
    return { stdout: stdout.trim(), stderr: stderr.trim() };
  }

  async fileAction({ action, source, destination, content }) {
    const perms = await this.getPermissions();
    this.assertSafePath(source);
    if (destination) this.assertSafePath(destination);

    if (action === 'read') {
      if (!perms.allowFileRead) throw new Error('Permission Denied: File Read is OFF.');
      const data = await fs.readFile(source, 'utf-8');
      return { status: 'read_ok', content: data.slice(0, 8000) };
    }

    if (action === 'write') {
      if (!perms.allowFileWrite) throw new Error('Permission Denied: File Write is OFF.');
      await fs.mkdir(path.dirname(path.resolve(source)), { recursive: true });
      await fs.writeFile(source, content, 'utf-8');
      return { status: 'write_ok', file: source };
    }

    if (action === 'copy') {
      if (!perms.allowFileWrite) throw new Error('Permission Denied: File Copy is OFF.');
      await fs.copyFile(source, destination);
      return { status: 'copied', from: source, to: destination };
    }

    if (action === 'cut') {
      if (!perms.allowFileWrite || !perms.allowFileDelete) {
        throw new Error('Permission Denied: Cut requires both Write and Delete permissions.');
      }
      await fs.rename(source, destination);
      return { status: 'moved', from: source, to: destination };
    }

    if (action === 'delete') {
      if (!perms.allowFileDelete) throw new Error('Permission Denied: File Delete is OFF.');
      await fs.rm(source, { recursive: true, force: true });
      return { status: 'deleted', target: source };
    }

    throw new Error(`Unknown file action: ${action}`);
  }
}
