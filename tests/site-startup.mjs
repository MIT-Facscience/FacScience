import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:4173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a local production preview');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
  args: ['--no-sandbox'],
});
const settings = { idAnnee: 8, anneeUniversitaire: '2026-2027', routes: [{ path: '/', enabled: true }, { path: '/admission/inscription', enabled: true }] };
let passed = 0;

async function fixture(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', ...options });
  const page = await context.newPage();
  const errors = [];
  let navigations = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations++; });
  await page.route('**/*', route => {
    if (!route.request().url().includes('/api/')) return route.continue();
    return route.fulfill({ json: route.request().url().includes('/api/Settings/public-routes') ? settings : [] });
  });
  return { page, context, errors, navigations: () => navigations };
}

async function visit(page, path = '/') {
  try { await page.goto(origin + path, { waitUntil: 'domcontentloaded' }); }
  catch (error) { if (!error.message.includes('ERR_ABORTED')) throw error; }
}

async function ready(test, path = '/') {
  const target = path === '/'
    ? test.page.getByRole('heading', { name: 'Dernières Actualités', exact: true })
    : test.page.getByRole('button', { name: /Première inscription en L1/ });
  await target.waitFor();
  if (path !== '/') await test.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Première inscription en L1') && !button.disabled));
  assert.deepEqual(test.errors, []);
}

async function done(test, label) {
  await test.context.close();
  console.log('PASS ' + (++passed) + ': ' + label);
}

try {
  const shell = await fixture({ javaScriptEnabled: false });
  await visit(shell.page);
  await shell.page.getByText('Chargement…', { exact: true }).waitFor();
  await visit(shell.page, '/admission/inscription');
  await shell.page.getByRole('heading', { name: 'Inscription', exact: true }).waitFor();
  await shell.page.getByRole('button', { name: /Première inscription en L1/ }).waitFor();
  assert.equal(await shell.page.locator('link[media="print"]').count(), 0);
  await done(shell, 'HTML loading state and registration preview paint before JavaScript');

  for (const path of ['/', '/admission/inscription']) {
    const cold = await fixture();
    await visit(cold.page, path);
    await ready(cold, path);
    assert.equal(cold.navigations(), 1);
    await done(cold, 'cold load without refresh: ' + path);
  }

  const slow = await fixture();
  let release;
  let requested;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { requested = resolve; });
  await slow.page.route('**/assets/main-*.js', async route => { requested(); await gate; await route.continue(); });
  await visit(slow.page);
  await started;
  await slow.page.getByRole('status').getByText('Chargement…', { exact: true }).waitFor();
  release();
  await ready(slow);
  await done(slow, 'slow application download keeps a visible loading state');

  for (const asset of ['main-*.js', 'HomePage-*.js', 'main-*.css']) {
    const transient = await fixture();
    let failed = 0;
    await transient.page.route('**/assets/' + asset, route => {
      if (transient.navigations() > 1) return route.continue();
      failed++;
      return route.abort('failed');
    });
    await visit(transient.page);
    await ready(transient);
    assert(failed > 0);
    assert.equal(transient.navigations(), 2, 'Recover automatically once');
    await done(transient, 'automatic recovery from one failed ' + asset + ' download');
  }

  const persistent = await fixture();
  await persistent.page.route('**/assets/HomePage-*.js', route => route.abort('failed'));
  await visit(persistent.page);
  await persistent.page.getByRole('alert').getByRole('button', { name: 'Réessayer' }).waitFor();
  await persistent.page.waitForTimeout(600);
  assert.equal(persistent.navigations(), 2, 'Do not loop on a persistent failure');
  await persistent.page.unroute('**/assets/HomePage-*.js');
  await persistent.page.getByRole('button', { name: 'Réessayer' }).click();
  await persistent.page.getByRole('heading', { name: 'Dernières Actualités', exact: true }).waitFor();
  await done(persistent, 'persistent failure shows a working retry button without reload loop');

  const unavailableStorage = await fixture();
  await unavailableStorage.page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage unavailable', 'SecurityError'); } });
  });
  await unavailableStorage.page.route('**/assets/main-*.js', route => route.abort('failed'));
  await visit(unavailableStorage.page);
  await unavailableStorage.page.getByRole('alert').getByRole('button', { name: 'Réessayer' }).waitFor();
  assert.equal(unavailableStorage.navigations(), 1);
  await done(unavailableStorage, 'unavailable storage still shows a retry and never loops');

  const interaction = await fixture();
  await visit(interaction.page, '/admission/inscription');
  await ready(interaction, '/admission/inscription');
  await interaction.page.getByRole('button', { name: /Première inscription en L1/ }).click();
  await interaction.page.getByLabel('Numéro du bac', { exact: true }).fill('PRESERVE-INPUT');
  const prevented = await interaction.page.evaluate(() => {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(prevented, false);
  assert.equal(interaction.navigations(), 1);
  assert.equal(await interaction.page.getByLabel('Numéro du bac', { exact: true }).inputValue(), 'PRESERVE-INPUT');
  await done(interaction, 'asset recovery never reloads an active registration form');
} finally {
  await browser.close();
}
