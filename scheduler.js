import fs from 'fs/promises';
import { NexusAgent } from './agent.js';

export class NexusScheduler {
  constructor() {
    this.timers = new Map();
    this.history = [];
  }

  async getTasks() {
    try {
      return JSON.parse(await fs.readFile('./tasks.json', 'utf-8'));
    } catch {
      return [];
    }
  }

  async saveTasks(tasks) {
    await fs.writeFile('./tasks.json', JSON.stringify(tasks, null, 2));
    await this.reload();
  }

  async executeTask(taskObj) {
    console.log(`⏰ [Scheduler Running] ${taskObj.name}: ${taskObj.prompt}`);
    try {
      const provData = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));
      const preset = provData.presets[provData.activeProvider] || {};
      const activeFallbacks = (provData.fallbackPool || []).filter(f => f.apiKey && f.apiKey.trim() !== '');

      const agent = new NexusAgent({
        apiKey: provData.apiKey || process.env.NEXUS_API_KEY,
        baseUrl: provData.customBaseUrl || preset.baseUrl,
        model: provData.customModel || preset.defaultModel,
        fallbackPool: activeFallbacks
      });

      const output = await agent.run(taskObj.prompt);
      this.history.unshift({
        time: new Date().toLocaleString(),
        task: taskObj.name,
        status: 'success',
        output: output.slice(0, 600)
      });
    } catch (err) {
      this.history.unshift({
        time: new Date().toLocaleString(),
        task: taskObj.name,
        status: 'error',
        output: err.message
      });
    }
    this.history = this.history.slice(0, 20);
  }

  async reload() {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();

    const tasks = await this.getTasks();
    for (const t of tasks) {
      if (!t.enabled) continue;
      const ms = Math.max(1, Number(t.intervalMinutes || 60)) * 60 * 1000;
      const id = setInterval(() => this.executeTask(t), ms);
      this.timers.set(t.id, id);
    }
  }
}
