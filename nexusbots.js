#!/usr/bin/env node
import { handleOwnCommand } from "./nexus_own.js";
if (process.argv[2] === "own") {
  await handleOwnCommand(process.argv.slice(3));
  process.exit(0);
}
import fs from 'fs/promises';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { NexusAgent } from './agent.js';

const rl = readline.createInterface({ input, output });

async function loadAgent() {
  const provConfig = JSON.parse(await fs.readFile((require("fs").existsSync((require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json")) ? (require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json") : "./providers.default.json"), 'utf-8'));
  const preset = provConfig.presets[provConfig.activeProvider] || {};
  const activeFallbacks = (provConfig.fallbackPool || []).filter(f => f.apiKey && f.apiKey.trim() !== '');

  return {
    provConfig,
    activeFallbacks,
    agent: new NexusAgent({
      apiKey: provConfig.apiKey || process.env.NEXUS_API_KEY,
      baseUrl: provConfig.customBaseUrl || preset.baseUrl,
      model: provConfig.customModel || preset.defaultModel,
      fallbackPool: activeFallbacks
    })
  };
}

async function main() {
  console.log('\n🤖 === NexusBots OS v3.2 (Synced CLI + Web Dashboard + Auto-Fallback) ===\n');

  let { provConfig } = await loadAgent();

  if (!provConfig.apiKey && !process.env.NEXUS_API_KEY) {
    console.log('Available Providers: groq, openrouter, gemini, nvidia, moonshot, huggingface, omniroute, custom');
    const prov = (await rl.question('1. Select Provider [groq]: ')).trim() || 'groq';
    provConfig.activeProvider = prov;

    if (prov === 'custom') {
      provConfig.customBaseUrl = (await rl.question('   Enter Custom Base URL: ')).trim();
      provConfig.customModel = (await rl.question('   Enter Custom Model ID: ')).trim();
    } else {
      const preset = provConfig.presets[prov] || provConfig.presets.groq;
      const mod = (await rl.question(`2. Model ID [${preset.defaultModel}]: `)).trim();
      if (mod) provConfig.customModel = mod;
    }

    provConfig.apiKey = (await rl.question('3. Paste Primary API Key: ')).trim();
    await fs.writeFile((require("fs").existsSync((require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json")) ? (require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json") : "./providers.default.json"), JSON.stringify(provConfig, null, 2));
    console.log('✅ Synced with Dashboard (providers.json)!\n');
  }

  while (true) {
    const task = await rl.question('NexusBots > ');
    if (task.trim().toLowerCase() === 'exit') break;
    if (task.trim().toLowerCase() === 'reset') {
      provConfig.apiKey = '';
      await fs.writeFile((require("fs").existsSync((require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json")) ? (require("fs").existsSync("./providers.json") ? "./providers.json" : "./providers.default.json") : "./providers.default.json"), JSON.stringify(provConfig, null, 2));
      console.log('🔄 Primary key cleared. Restart nexusbots or set via Web UI.');
      break;
    }
    if (!task.trim()) continue;

    try {
      // Har command par latest Dashboard settings & fallback keys reload karein
      const { agent, provConfig: latestCfg, activeFallbacks } = await loadAgent();
      console.log(`🔌 Active: [${latestCfg.activeProvider.toUpperCase()}] ${agent.model} | Fallbacks: ${activeFallbacks.length}`);
      const reply = await agent.run(task);
      console.log('\n💡 Result:\n' + reply + '\n');
    } catch (e) {
      console.error('❌ Error:', e.message);
    }
  }

  rl.close();
}

main();
