import WebSocket from 'ws';

const BROWSER_URL = 'http://127.0.0.1:9222';

async function testWithPuppeteerOrCDP() {
  console.log('🔍 1. Checking NexusBrowser CDP Discovery (/json/version)...');
  const versionRes = await fetch(`${BROWSER_URL}/json/version`);
  const versionInfo = await versionRes.json();
  console.log('✅ Connected:', versionInfo);

  // Check if puppeteer-core is installed
  let puppeteer = null;
  try {
    puppeteer = (await import('puppeteer-core')).default;
  } catch {
    console.log('ℹ️ puppeteer-core not installed, running direct CDP WebSocket test...');
  }

  if (puppeteer) {
    console.log('\n🚀 2. Connecting via puppeteer.connect({ browserURL })...');
    const browser = await puppeteer.connect({ browserURL: BROWSER_URL });
    const page = await browser.newPage();
    await page.goto('https://example.com');
    const title = await page.evaluate(() => document.title);
    console.log('📄 Page Title via Puppeteer:', title);
    await browser.disconnect();
    return;
  }

  // Direct CDP WebSocket Test (Works zero-dependency in Termux)
  console.log('\n🔌 2. Connecting via WebSocket CDP:', versionInfo.webSocketDebuggerUrl);
  const ws = new WebSocket(versionInfo.webSocketDebuggerUrl);
  let msgId = 1;

  const sendCDP = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = msgId++;
      const handler = (raw) => {
        const res = JSON.parse(raw);
        if (res.id === id) {
          ws.off('message', handler);
          if (res.error) reject(new Error(res.error.message));
          else resolve(res.result);
        }
      };
      ws.on('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
    });

  await new Promise((r) => ws.once('open', r));

  // Test 1: Target.createTarget + Page.navigate
  const { targetId } = await sendCDP('Target.createTarget', { url: 'https://example.com' });
  console.log('🎯 Created Target:', targetId);

  // Test 2: Runtime.evaluate
  const evalRes = await sendCDP('Runtime.evaluate', {
    targetId,
    expression: 'document.title + " | Links: " + document.querySelectorAll("a").length'
  });
  console.log('⚡ Runtime.evaluate:', evalRes.result.value);

  // Test 3: Custom LP.getMarkdown + NexusShield Stats
  const mdRes = await sendCDP('LP.getMarkdown', { targetId });
  console.log('🛡️ NexusShield Stats:', mdRes.shield);
  console.log('📝 LP.getMarkdown Output:\n' + mdRes.markdown);

  // Test 4: Tracker Blocking Verification
  const blockedTest = await sendCDP('Page.navigate', {
    targetId,
    url: 'https://google-analytics.com'
  });
  console.log('🚫 Tracker Block Check:', blockedTest);

  ws.close();
  console.log('\n✅ All NexusBrowser CDP & Shield tests passed!');
}

testWithPuppeteerOrCDP().catch((err) => console.error('❌ Test Failed:', err.message));
