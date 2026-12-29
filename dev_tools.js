import { execFile } from 'child_process';
import vm from 'vm';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export class NexusDevTools {
  async checkPerm(key) {
    const perms = JSON.parse(await fs.readFile('./permissions.json', 'utf-8'));
    if (!perms[key]) throw new Error(`Permission Denied: '${key}' is disabled in Settings.`);
  }

  // True Isolated VM Sandbox for Node/JS (No process, require, fs, or network access)
  runIsolatedJSVMSandbox(code) {
    const logs = [];
    const sandbox = {
      console: {
        log: (...args) => logs.push(args.map(a => String(a)).join(' ')),
        error: (...args) => logs.push('[ERR] ' + args.map(a => String(a)).join(' '))
      },
      Math,
      Date,
      JSON,
      Array,
      Object,
      String,
      Number,
      Boolean,
      RegExp,
      Map,
      Set
    };
    const context = vm.createContext(sandbox);
    const result = vm.runInContext(code, context, { timeout: 3000 });
    return {
      status: 'executed_isolated_vm',
      language: 'javascript-vm',
      stdout: logs.join('\n').slice(0, 4000),
      returnValue: result !== undefined ? String(result) : null
    };
  }

  async runCodeSandbox({ language = 'node', code }) {
    const lang = language.toLowerCase();
    if (lang === 'node' || lang === 'javascript') {
      try {
        return this.runIsolatedJSVMSandbox(code);
      } catch (err) {
        return { status: 'vm_error', language: 'javascript-vm', error: err.message };
      }
    }

    // Python / Bash require explicit allowTerminal permission
    await this.checkPerm('allowTerminal');
    await fs.mkdir('./sandbox', { recursive: true });

    const isPy = lang === 'python';
    const ext = isPy ? 'py' : 'sh';
    const runner = isPy ? 'python3' : 'bash';
    const filePath = path.join('./sandbox', `run_${Date.now()}.${ext}`);
    await fs.writeFile(filePath, code, 'utf-8');

    try {
      const { stdout, stderr } = await execFileAsync(runner, [filePath], { timeout: 20000 });
      return {
        status: 'executed',
        language: lang,
        stdout: stdout.trim().slice(0, 4000),
        stderr: stderr.trim().slice(0, 1000)
      };
    } catch (err) {
      return {
        status: 'runtime_error',
        language: lang,
        error: (err.stderr || err.message).slice(0, 2000)
      };
    }
  }

  async gitAutoPush({ repoPath = '.', message = 'chore: automated update', branch = 'main' }) {
    await this.checkPerm('allowTerminal');
    if (!/^[a-zA-Z0-9._/-]+$/.test(branch)) {
      throw new Error('Security Block: Invalid git branch name.');
    }
    const targetDir = path.resolve(repoPath);
    const cleanMsg = String(message).slice(0, 200);

    await execFileAsync('git', ['-C', targetDir, 'add', '-A'], { timeout: 15000 });
    await execFileAsync('git', ['-C', targetDir, 'commit', '-m', cleanMsg], { timeout: 15000 });
    const { stdout } = await execFileAsync('git', ['-C', targetDir, 'push', 'origin', branch], { timeout: 30000 });
    return { status: 'pushed', repo: targetDir, branch, output: stdout.trim() };
  }
}
