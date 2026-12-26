const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'C:/Users/User/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const server = require('./serve.cjs');
const { createQaData } = require('./test-data.cjs');
const root = path.resolve(__dirname, '../../..');
const out = path.resolve(__dirname, '../../.mobile-preview');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const data = createQaData(out, 'parity-qa-');
  const backend = spawn(process.execPath, [path.join(root, 'backend/server.js')], {
    cwd: out, windowsHide: true,
    env: { ...process.env, NODE_ENV: 'test', PORT: '3003', DATA_DIR: data,
      CORS_ORIGIN: 'http://127.0.0.1:4326', GUEST_AUTH_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '', browser;
  backend.stdout.on('data', chunk => { logs += chunk; });
  backend.stderr.on('data', chunk => { logs += chunk; });
  const errors = [], report = [];
  try {
    await new Promise(resolve => server.listen(4326, '127.0.0.1', resolve));
    let ready = false;
    for (let n = 0; n < 60; n++) {
      try { ready = (await fetch('http://127.0.0.1:3003/health')).ok; } catch {}
      if (ready) break;
      await delay(250);
    }
    assert(ready, logs.slice(-1500));
    browser = await chromium.launch({ executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    for (const width of [390, 1440]) for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await context.addInitScript(theme => localStorage.setItem('quizzup-theme', theme), theme);
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      for (const screen of ['join', 'home', 'themes', 'feed', 'profile', 'waiting', 'game', 'result']) {
        await page.goto(`http://127.0.0.1:4326/?${screen}&personal&populated`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.getElementById('root')?.textContent.length > 10);
        await page.waitForTimeout(120);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
        assert(!overflow, `${screen}/${theme}/${width}: horizontal overflow`);
        if (screen === 'game') {
          const detail = await page.locator('.duel-round-details').boundingBox();
          const controls = await page.locator('.game-round-meta .top-controls').boundingBox();
          assert(detail.x + detail.width <= controls.x + 1, 'Leave action overlaps the question metadata');
        }
        if (width === 390 && ['profile', 'game', 'result'].includes(screen)) await page.screenshot({ path: path.join(out, `parity-${screen}-${theme}.png`), fullPage: true });
        report.push(`${screen}/${theme}/${width}`);
      }
      await page.goto('http://127.0.0.1:4326/?messages&populated', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Ajouter un ami', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Le pseudo de ton ami').waitFor();
      assert(!await page.getByRole('dialog').textContent().then(text => /code ami/i.test(text)));
      if (width === 390) await page.screenshot({ path: path.join(out, `parity-add-friend-${theme}.png`), fullPage: true });
      await context.close();
    }
    assert.deepEqual(errors, [], 'Render errors in visual fixtures');
    console.log(`PASS ${report.length} responsive/theme screens and shared friend-search dialogs`);

    const players = [];
    const suffix = Date.now().toString(36).slice(-5);
    for (const name of [`WebQA${suffix}A`, `WebQA${suffix}B`]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
      await context.addInitScript(name => {
        localStorage.setItem('quizzup-onboarded', '1'); localStorage.setItem('quizzup-name', name);
        localStorage.setItem('quizzup-avatar', 'robot'); localStorage.setItem('quizzup-lang', 'fr');
      }, name);
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://127.0.0.1:4326/?app'); await page.locator('.home-head').waitFor({ timeout: 20000 });
      players.push({ page, name });
    }
    const [a, b] = players;
    await a.page.getByRole('button', { name: /^Messages/ }).click();
    await a.page.getByRole('button', { name: 'Ajouter un ami', exact: true }).click();
    const sheet = a.page.getByRole('dialog');
    await sheet.getByLabel('Le pseudo de ton ami').fill(b.name);
    await sheet.getByRole('group', { name: new RegExp(b.name) }).getByRole('button', { name: /^Ajouter/ }).click();
    await sheet.getByText('Demande envoyée', { exact: true }).waitFor();
    await sheet.getByRole('button', { name: 'Fermer', exact: true }).click();
    await b.page.getByRole('button', { name: /^Messages/ }).click();
    await b.page.getByRole('button', { name: /^Accepter/ }).click();
    console.log('PASS actual guest sessions: username search → server-confirmed request → acceptance');
    for (const player of players) {
      await player.page.getByRole('button', { name: /^Accueil/ }).click();
      await player.page.locator('[data-topic="spider_man"] button').first().click();
      await player.page.locator('.cp-play').click();
      await player.page.locator('.play-sheet > button').filter({ hasText: 'Duel rapide' }).click();
    }
    await a.page.getByRole('button', { name: 'Quitter la partie', exact: true }).waitFor({ timeout: 20000 });
    await a.page.getByRole('button', { name: 'Quitter la partie', exact: true }).click();
    const leave = a.page.getByRole('dialog', { name: 'Quitter cette partie ?' });
    await leave.getByRole('button', { name: 'Continuer à jouer', exact: true }).click();
    await a.page.getByRole('button', { name: 'Quitter la partie', exact: true }).click();
    await leave.getByRole('button', { name: 'Quitter la partie', exact: true }).click();
    await a.page.locator('.app-themes').waitFor({ timeout: 15000 });
    await b.page.locator('.results-v4').waitFor({ timeout: 15000 });
    console.log('PASS actual duel: cancel leave → confirmed leave → topics; opponent receives result');
    await b.page.getByRole('button', { name: new RegExp('Messages.*' + a.name) }).click();
    await b.page.locator('.messenger-duel').waitFor({ timeout: 10000 });
    await b.page.screenshot({path:path.join(out,'parity-live-duel-result.png'),fullPage:true});
    console.log('PASS actual completed duel appears as a conversation card');
    assert.deepEqual(errors, [], 'Application errors in live parity path');
    fs.writeFileSync(path.join(out, 'parity-report.json'), JSON.stringify({ screens: report, friendSearch: 'passed', leaveDuel: 'passed', errors }, null, 2));
  } catch (error) {
    if (browser) { let index=0; for (const context of browser.contexts()) for (const page of context.pages()) { await page.screenshot({path:path.join(out, `parity-failure-${index}.png`),fullPage:true}).catch(()=>{}); fs.writeFileSync(path.join(out,`parity-failure-${index++}.txt`),await page.locator('body').innerText().catch(()=>'')); } }
    throw error;
  } finally {
    if (browser) await browser.close(); backend.kill(); await new Promise(resolve => server.close(resolve));
    fs.writeFileSync(path.join(out, 'parity-backend.log'), logs);
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
