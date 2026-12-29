#!/usr/bin/env node
import fs from 'fs/promises';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { NexusAgent } from './agent.js';

const rl = readline.createInterface({ input, output });

async function main() {
  console.log('\n🤖 === NexusBots OS (Universal AI Device & Browser Controller) ===\n');

  let provConfig = JSON.parse(await fs.readFile('./providers.json', 'utf-8'));

  if (!provConfig.apiKey && !process.env.NEXUS_API_KEY) {
    console.log('Available Providers: groq, openrouter, gemini, nvidia, moonshot, huggingface, omniroute, custom');
    const prov = (await rl.question('1. Select Provider [groq]: ')).trim() || 'groq';
    provConfig.activeProvider = prov;

    if (prov === 'custom') {
      provConfig.customBaseUrl = (await rl.question('   Enter Custom Base URL (e.g. https://example.com): ')).trim();
      provConfig.customModel = (await rl.question('   Enter Custom Model ID: ')).trim();
    } else {
      const preset = provConfig.presets[prov] || provConfig.presets.groq;
      const mod = (await rl.question(`2. Model ID [${preset.defaultModel}]: `)).trim();
      if (mod) provConfig.customModel = mod;
    }

    provConfig.apiKey = (await rl.question('3. Paste your API Key: ')).trim();
    await fs.writeFile('./providers.json', JSON.stringify(provConfig, null, 2));
    console.log('✅ Settings saved to providers.json!\n');
  }

  const preset = provConfig.presets[provConfig.activeProvider] || {};
  const agent = new NexusAgent({
    apiKey: provConfig.apiKey || process.env.NEXUS_API_KEY,
    baseUrl: provConfig.customBaseUrl || preset.baseUrl,
    model: provConfig.customModel || preset.defaultModel, fallbackPool: provConfig.fallbackPool || []
  });

  console.log(`🚀 Active AI: [${provConfig.activeProvider.toUpperCase()}] | Model: ${agent.model}`);
  console.log('Type your task (or "exit" to quit, "reset" to change API key/provider):\n');

  while (true) {
    const task = await rl.question('NexusBots > ');
    if (task.trim().toLowerCase() === 'exit') break;
    if (task.trim().toLowerCase() === 'reset') {
      provConfig.apiKey = '';
      await fs.writeFile('./providers.json', JSON.stringify(provConfig, null, 2));
      console.log('🔄 API Key cleared. Restart nexusbots to reconfigure.');
      break;
    }
    if (!task.trim()) continue;

    try {
      const reply = await agent.run(task);
      console.log('\n💡 Result:\n' + reply + '\n');
    } catch (e) {
      console.error('❌ Error:', e.message);
    }
  }

  rl.close();
}

main();
