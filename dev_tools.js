import { exec } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const execAsync = promisify(exec);

export class NexusDevTools {
  async checkPerm(key) {
    const perms = JSON.parse(await fs.readFile('./permissions.json', 'utf-8'));
    if (!perms[key]) throw new Error(`Permission Denied: '${key}' is disabled in Settings.`);
  }

  // 1. Isolated Code Execution Sandbox (Node.js / Python / Bash)
  async runCodeSandbox({ language = 'node', code }) {
    await this.checkPerm('allowTerminal');
    await fs.mkdir('./sandbox', { recursive: true });

    const extMap = { node: 'js', javascript: 'js', python: 'py', bash: 'sh' };
    const cmdMap = { node: 'node', javascript: 'node', python: 'python3', bash: 'bash' };
    const ext = extMap[language.toLowerCase()] || 'js';
    const runner = cmdMap[language.toLowerCase()] || 'node';

    const filePath = path.join('./sandbox', `run_${Date.now()}.${ext}`);
    await fs.writeFile(filePath, code, 'utf-8');

    try {
      const { stdout, stderr } = await execAsync(`${runner} "${filePath}"`, { timeout: 25000 });
      return {
        status: 'executed',
        language,
        stdout: stdout.trim().slice(0, 4000),
        stderr: stderr.trim().slice(0, 1000)
      };
    } catch (err) {
      return {
        status: 'runtime_error',
        language,
        error: (err.stderr || err.message).slice(0, 2000)
      };
    }
  }

  // 2. Git Auto-Commit & GitHub Push Tool
  async gitAutoPush({ repoPath = '.', message = 'chore: automated update by NexusBots DevAgent', branch = 'main' }) {
    await this.checkPerm('allowTerminal');
    const targetDir = path.resolve(repoPath);
    const { stdout } = await execAsync(
      `git -C "${targetDir}" add -A && git -C "${targetDir}" commit -m "${message.replace(/"/g, "'")}" && git -C "${targetDir}" push origin ${branch}`,
      { timeout: 30000 }
    );
    return { status: 'pushed', repo: targetDir, branch, output: stdout.trim() };
  }
}
