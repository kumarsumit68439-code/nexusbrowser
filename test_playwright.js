import { chromium } from 'playwright-core';

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.newPage();

  await page.goto('https://example.com');
  console.log('Playwright Title:', await page.title());

  // Custom NexusBrowser CDP Domain (LP.getMarkdown)
  const client = await context.newCDPSession(page);
  const { markdown, shield } = await client.send('LP.getMarkdown');
  console.log('Shield:', shield);
  console.log('Markdown:\n', markdown);

  await browser.close();
})();
