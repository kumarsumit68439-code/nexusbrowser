// Pehle: NEXUS_PASSWORD=demo12345 node server.js   Phir naye terminal me: node screenshots.mjs
import puppeteer from 'puppeteer-core';
import { NexusEngine } from './engine.js';
const executablePath = process.env.CHROME_PATH || new NexusEngine().findChromiumPath();
const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
await page.goto('http://127.0.0.1:9222');
await page.screenshot({ path: 'assets/screen-login.png' });
await page.evaluate(() => localStorage.setItem('nexus_pass', 'demo12345'));
await page.reload({ waitUntil: 'networkidle0' });
await page.screenshot({ path: 'assets/screen-console.png' });
await page.click('#btn-cron');
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: 'assets/screen-scheduler.png' });
await browser.close();
console.log('✅ assets/ me 3 screenshots ban gaye');
