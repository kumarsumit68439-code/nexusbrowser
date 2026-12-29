import fs from 'fs/promises';

export class NexusMemory {
  constructor(filePath = './memory.json') {
    this.filePath = filePath;
  }

  async load() {
    try {
      return JSON.parse(await fs.readFile(this.filePath, 'utf-8'));
    } catch {
      return [];
    }
  }

  async saveFact({ topic, fact }) {
    const list = await this.load();
    list.push({
      id: Date.now(),
      date: new Date().toISOString().split('T')[0],
      topic: topic || 'general',
      fact
    });
    const trimmed = list.slice(-150); // Keep latest 150 memories compact
    await fs.writeFile(this.filePath, JSON.stringify(trimmed, null, 2));
    return { status: 'memorized', topic, fact };
  }

  async recall(query, limit = 5) {
    const list = await this.load();
    if (!list.length) return [];
    const words = query.toLowerCase().split(/\W+/).filter(w => w.length > 2);

    const scored = list.map(item => {
      const text = `${item.topic} ${item.fact}`.toLowerCase();
      let score = 0;
      for (const w of words) {
        if (text.includes(w)) score += 2;
      }
      return { item, score };
    });

    return scored
      .filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => `[${s.item.date}] (${s.item.topic}): ${s.item.fact}`);
  }
}
