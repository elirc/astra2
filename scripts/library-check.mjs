import { expect } from '@playwright/test';
import { launchBrowser } from './browser-runtime.mjs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve(process.env.TIDEBOUND_EVIDENCE_DIR || 'artifacts/library');
await fs.mkdir(output, { recursive: true });
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const url = `http://127.0.0.1:${port}/`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { windowsHide: true });
let serverLog = '';
server.stdout.on('data', chunk => { serverLog += chunk; });
server.stderr.on('data', chunk => { serverLog += chunk; });
const serverClosed = new Promise(resolve => server.once('exit', resolve));
const checks = [], errors = [];
let browser;
const pass = name => { checks.push(name); console.log('PASS ' + name); };
const pause = async page => {
  const button = page.getByRole('button', { name: 'Pause simulation', exact: true });
  if (await button.isVisible()) await button.click();
};
const settings = page => page.getByRole('button', { name: 'Settings', exact: true }).click();
const openLibrary = async page => {
  await settings(page);
  await page.getByRole('button', { name: 'Open voyage library', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save a new checkpoint', exact: true })).toBeEnabled();
};
const card = (page, name) => page.getByRole('article', { name, exact: true });
const create = async (page, title, notes = '') => {
  await page.getByRole('button', { name: 'Save a new checkpoint', exact: true }).click();
  await page.getByLabel('Checkpoint title', { exact: true }).fill(title);
  await page.getByLabel('Learning notes', { exact: true }).fill(notes);
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(card(page, title)).toBeVisible();
};
const records = page => page.evaluate(() => new Promise((resolve, reject) => {
  const opening = indexedDB.open('tidebound.voyage-library', 1);
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result, tx = db.transaction('voyages', 'readonly');
    const request = tx.objectStore('voyages').getAll();
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  };
}));
const exportCurrent = async page => {
  await settings(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export save', exact: true }).click();
  const download = await pending;
  const raw = await fs.readFile(await download.path(), 'utf8');
  await page.getByRole('button', { name: 'Close panel', exact: true }).click();
  return raw;
};

try {
  const deadline = Date.now() + 60_000;
  while (true) {
    if (server.exitCode !== null) throw new Error('Owned preview exited: ' + serverLog);
    try { if ((await fetch(url)).ok) break; } catch {}
    if (Date.now() > deadline) throw new Error('Owned preview did not become ready: ' + serverLog);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  const page = await context.newPage();
  await page.goto(url);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible({ timeout: 30_000 });
  await pause(page);
  const originalRaw = await exportCurrent(page);
  const original = JSON.parse(originalRaw);
  await openLibrary(page);
  await create(page, 'Before the farm', '<img src=x onerror=alert(1)>\nHypothesis: more food.');
  await expect(card(page, 'Before the farm').locator('img')).toHaveCount(0);
  await expect(card(page, 'Before the farm')).toContainText('<img src=x onerror=alert(1)>');
  pass('Create a named checkpoint and render markup-like learning notes as literal text');

  await card(page, 'Before the farm').getByRole('button', { name: 'Edit details', exact: true }).click();
  await page.getByLabel('Checkpoint title', { exact: true }).fill('Before the second farm');
  await page.getByLabel('Learning notes', { exact: true }).fill('Review workforce before expanding.');
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toContainText('Review workforce');
  const edited = (await records(page)).find(row => row.title === 'Before the second farm');
  expect(edited.revision).toBe(2);
  pass('Edit metadata with stable identity and an incremented revision');

  await page.getByRole('button', { name: 'Save a new checkpoint', exact: true }).click();
  await page.getByLabel('Checkpoint title', { exact: true }).fill('BEFORE THE SECOND FARM');
  await page.getByLabel('Learning notes', { exact: true }).fill('Keep this rejected draft.');
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('title');
  await expect(page.getByLabel('Learning notes', { exact: true })).toHaveValue('Keep this rejected draft.');
  await page.getByRole('button', { name: 'Back to library', exact: true }).click();
  pass('Reject a duplicate normalized title and retain the editor draft');

  await page.getByLabel('Search title, notes or seed', { exact: true }).fill('workforce');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toBeVisible();
  await page.getByLabel('Search title, notes or seed', { exact: true }).fill('does-not-exist');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.voyage-empty')).toBeVisible();
  await page.getByLabel('Search title, notes or seed', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  pass('Search notes and show an explicit empty result');

  const exportPromise = page.waitForEvent('download');
  await card(page, 'Before the second farm').getByRole('button', { name: 'Export snapshot', exact: true }).click();
  const exported = await exportPromise;
  expect(await fs.readFile(await exported.path(), 'utf8')).toBe(originalRaw);
  pass('Export the exact saved world after a metadata edit');

  await page.getByRole('button', { name: 'Close library', exact: true }).click();
  await page.reload();
  await openLibrary(page);
  await expect(card(page, 'Before the second farm')).toBeVisible();
  pass('Retain the library after a full page reload');

  const second = await context.newPage();
  await second.goto(url);
  await openLibrary(second);
  // Activate each tab as a person would. Background WebGL pages can be suspended
  // by the installed browser; do not wait for script evaluation in a hidden tab.
  await page.bringToFront();
  await expect(card(page, 'Before the second farm')).toBeVisible();
  await card(page, 'Before the second farm').getByRole('button', { name: 'Edit details', exact: true }).click();
  await page.getByLabel('Learning notes', { exact: true }).fill('Local unsaved explanation');
  await second.bringToFront();
  await card(second, 'Before the second farm').getByRole('button', { name: 'Edit details', exact: true }).click();
  await second.getByLabel('Learning notes', { exact: true }).fill('Accepted explanation from another tab');
  await second.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(card(second, 'Before the second farm')).toContainText('Accepted explanation');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Another tab');
  await expect(page.getByLabel('Learning notes', { exact: true })).toHaveValue('Local unsaved explanation');
  expect((await records(page)).find(row => row.id === edited.id).notes).toBe('Accepted explanation from another tab');
  await page.getByRole('button', { name: 'Back to library', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh library', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toContainText('Accepted explanation');
  pass('Protect a real two-tab edit and retain the losing draft for review');

  await second.bringToFront();
  await second.getByRole('button', { name: 'Close library', exact: true }).click();
  await page.bringToFront();
  await page.getByRole('button', { name: 'Close library', exact: true }).click();
  await page.getByRole('button', { name: 'Quick save', exact: true }).click();
  await expect(page.locator('#save-status')).toHaveText('Voyage saved');
  const manual = (await records(page)).find(row => row.kind === 'manual');
  await second.bringToFront();
  await second.getByRole('button', { name: 'Quick save', exact: true }).click();
  await expect(second.locator('.toast').last()).toContainText('Another tab');
  await page.bringToFront();
  expect((await records(page)).find(row => row.kind === 'manual').revision).toBe(manual.revision);
  pass('Reject a stale manual-slot save from a second page');
  await second.close();

  // Review the latest shared automatic slot after the two-tab exercise.
  // This is an explicit product recovery action, not a hidden revision refresh.
  if ((await records(page)).some(row => row.kind === 'autosave')) {
    await settings(page);
    await page.locator('.save-slot').filter({ hasText: 'Automatic save' }).getByRole('button', { name: 'Load', exact: true }).click();
    await page.getByRole('button', { name: 'Load saved voyage', exact: true }).click();
    await expect(page.locator('.toast').last()).toContainText('Welcome back');
  }

  await settings(page);
  await page.getByLabel('World seed', { exact: true }).fill('LIBRARY-REPLACEMENT');
  await page.getByRole('button', { name: 'Start a new voyage', exact: true }).click();
  await page.getByRole('button', { name: 'Begin new voyage', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('new beginning');
  await openLibrary(page);
  await card(page, 'Before the second farm').getByRole('button', { name: 'Replace snapshot', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm replacement', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toContainText('LIBRARY-REPLACEMENT');
  expect((await records(page)).find(row => row.id === edited.id).notes).toBe('Accepted explanation from another tab');
  pass('Confirm snapshot replacement while preserving the title and notes');

  await card(page, 'Before the second farm').getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show archived', exact: true }).click();
  await expect(card(page, 'Before the second farm').getByRole('button', { name: 'Replace snapshot', exact: true })).toBeDisabled();
  await card(page, 'Before the second farm').getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByRole('button', { name: 'Show active', exact: true }).click();
  await expect(card(page, 'Before the second farm')).toBeVisible();
  pass('Archive and restore without losing the snapshot or allowing archived replacement');

  await create(page, 'Disposable experiment', 'Synthetic data for deletion');
  await card(page, 'Disposable experiment').getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Show archived', exact: true }).click();
  await card(page, 'Disposable experiment').getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await page.getByRole('button', { name: 'Back to library', exact: true }).click();
  await expect(card(page, 'Disposable experiment')).toBeVisible();
  await card(page, 'Disposable experiment').getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await expect(card(page, 'Disposable experiment')).toHaveCount(0);
  pass('Cancel deletion safely, then permanently delete an archived checkpoint');

  await page.getByRole('button', { name: 'Show active', exact: true }).click();
  await page.screenshot({ path: path.join(output, 'desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card(page, 'Before the second farm')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.voyage-library').evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await page.screenshot({ path: path.join(output, 'narrow.png') });
  await card(page, 'Before the second farm').getByRole('button', { name: 'Edit details', exact: true }).click();
  await page.getByLabel('Learning notes', { exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Save checkpoint', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Voyage library', exact: true })).not.toBeVisible();
  pass('Render a usable narrow library and navigate its editor by keyboard');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await settings(page);
  await page.locator('.save-slot').filter({ hasText: 'Captain’s save' }).getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('button', { name: 'Load saved voyage', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('Welcome back');
  expect(JSON.parse(await exportCurrent(page)).seed).toBe(original.seed);
  await openLibrary(page);
  await card(page, 'Before the second farm').getByRole('button', { name: 'Load checkpoint', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm load', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Voyage library', exact: true })).not.toBeVisible();
  expect(JSON.parse(await exportCurrent(page)).seed).toBe('LIBRARY-REPLACEMENT');
  pass('Load a manual save and then a checkpoint through explicit confirmation');

  await page.locator('#import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{bad') });
  await expect(page.locator('.toast').last()).toContainText('not valid JSON');
  expect(JSON.parse(await exportCurrent(page)).seed).toBe('LIBRARY-REPLACEMENT');
  await page.locator('#import-file').setInputFiles({ name: 'original.json', mimeType: 'application/json', buffer: Buffer.from(originalRaw) });
  await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
  await page.getByRole('button', { name: 'Close panel', exact: true }).click();
  expect(JSON.parse(await exportCurrent(page)).seed).toBe('LIBRARY-REPLACEMENT');
  await page.locator('#import-file').setInputFiles({ name: 'original.json', mimeType: 'application/json', buffer: Buffer.from(originalRaw) });
  await page.getByRole('button', { name: 'Import this voyage', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('arrived safely');
  await page.reload();
  expect(JSON.parse(await exportCurrent(page)).seed).toBe(original.seed);
  pass('Reject invalid import, cancel valid import, then commit and reload a confirmed import');

  await openLibrary(page);
  for (let n = 1; n <= 9; n++) await create(page, `Pagination experiment ${n}`, 'A bounded collection test');
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.locator('.voyage-library')).toContainText('Page 2 of 2');
  await expect(page.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous page', exact: true }).click();
  await expect(page.locator('.voyage-library')).toContainText('Page 1 of 2');
  pass('Paginate a collection larger than one page and bound navigation');

  const legacyContext = await browser.newContext();
  await legacyContext.addInitScript(raw => {
    if (sessionStorage.getItem('fixture-ready')) return;
    localStorage.setItem('tidebound.autosave', raw);
    localStorage.setItem('tidebound.manual', raw);
    sessionStorage.setItem('fixture-ready', 'yes');
  }, originalRaw);
  const legacy = await legacyContext.newPage();
  await legacy.goto(url);
  await expect(legacy.getByRole('button', { name: 'Settings', exact: true })).toBeVisible({ timeout: 30_000 });
  expect((await records(legacy)).filter(row => row.kind !== 'checkpoint')).toHaveLength(2);
  expect(await legacy.evaluate(() => localStorage.getItem('tidebound.manual'))).toBe(originalRaw);
  expect(await legacy.evaluate(() => localStorage.getItem('tidebound.autosave'))).toBe(originalRaw);
  await legacyContext.close();
  pass('Copy valid legacy slots without changing or deleting their original keys');

  const corruptContext = await browser.newContext();
  await corruptContext.addInitScript(raw => {
    localStorage.setItem('tidebound.autosave', '{broken');
    localStorage.setItem('tidebound.manual', raw);
  }, originalRaw);
  const corrupt = await corruptContext.newPage();
  await corrupt.goto(url);
  await expect(corrupt.locator('.toast').last()).toContainText('could not be copied', { timeout: 30_000 });
  expect(await corrupt.evaluate(() => localStorage.getItem('tidebound.autosave'))).toBe('{broken');
  expect((await records(corrupt)).some(row => row.kind === 'autosave')).toBe(false);
  expect((await records(corrupt)).some(row => row.kind === 'manual')).toBe(true);
  await settings(corrupt);
  await corrupt.locator('.save-slot').filter({ hasText: 'Captain’s save' }).getByRole('button', { name: 'Load', exact: true }).click();
  await corrupt.getByRole('button', { name: 'Load saved voyage', exact: true }).click();
  await expect(corrupt.locator('.toast').last()).toContainText('Welcome back');
  expect(await corrupt.evaluate(() => localStorage.getItem('tidebound.autosave'))).toBe('{broken');
  await corruptContext.close();
  pass('Preserve malformed legacy autosave bytes and recover through the valid manual slot');

  const unavailableContext = await browser.newContext({ acceptDownloads: true });
  await unavailableContext.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('Synthetic storage unavailable'); } });
  });
  const unavailable = await unavailableContext.newPage();
  await unavailable.goto(url);
  await expect(unavailable.getByRole('button', { name: 'Settings', exact: true })).toBeVisible({ timeout: 30_000 });
  expect(JSON.parse(await exportCurrent(unavailable)).version).toBe(1);
  await settings(unavailable);
  await unavailable.getByRole('button', { name: 'Open voyage library', exact: true }).click();
  await expect(unavailable.getByRole('alert')).toContainText('Storage is unavailable');
  await expect(unavailable.getByRole('button', { name: 'Save a new checkpoint', exact: true })).toBeDisabled();
  await unavailableContext.close();
  pass('Keep the game and export available when IndexedDB cannot open');

  const failureContext = await browser.newContext();
  await failureContext.addInitScript(() => {
    const originalPut = IDBObjectStore.prototype.put;
    window.restoreTestStorage = () => { IDBObjectStore.prototype.put = originalPut; };
    IDBObjectStore.prototype.put = function(...args) {
      if (this.name === 'snapshots') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return originalPut.apply(this, args);
    };
  });
  const failurePage = await failureContext.newPage();
  await failurePage.goto(url);
  await openLibrary(failurePage);
  await failurePage.getByRole('button', { name: 'Save a new checkpoint', exact: true }).click();
  await failurePage.getByLabel('Checkpoint title', { exact: true }).fill('Retained after failure');
  await failurePage.getByLabel('Learning notes', { exact: true }).fill('Do not discard these notes.');
  await failurePage.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(failurePage.getByRole('alert')).toContainText('quota');
  await expect(failurePage.getByLabel('Learning notes', { exact: true })).toHaveValue('Do not discard these notes.');
  expect((await records(failurePage)).filter(row => row.kind === 'checkpoint')).toHaveLength(0);
  await failurePage.evaluate(() => window.restoreTestStorage());
  await failurePage.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(card(failurePage, 'Retained after failure')).toBeVisible();
  await failureContext.close();
  pass('Roll back a real-browser payload failure, retain the draft, and save after recovery');

  if (errors.length) throw new Error(errors.join('\n'));
  await fs.writeFile(path.join(output, 'results.json'), JSON.stringify({ passed: true, checks, browser: await browser.version(), errors, url, date: new Date().toISOString() }, null, 2));
} catch (error) {
  console.error(error);
  let index = 0;
  for (const context of browser?.contexts() ?? []) for (const page of context.pages()) {
    try {
      await page.bringToFront();
      await page.screenshot({ path: path.join(output, `failure-${index}.png`) });
      await fs.writeFile(path.join(output, `failure-${index}.txt`), await page.locator('body').innerText());
    } catch {}
    index++;
  }
  await fs.writeFile(path.join(output, 'results.json'), JSON.stringify({ passed: false, checks, error: String(error), errors, url }, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server.exitCode === null) server.kill();
  await serverClosed;
  await fs.writeFile(path.join(output, 'preview.log'), serverLog);
}
