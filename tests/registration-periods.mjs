import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a local frontend');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const parent = '/admission/inscription';
const start = new Date(Date.now() - 3_600_000).toISOString();
const end = new Date(Date.now() + 3_600_000).toISOString();
const later = new Date(Date.now() + 7_200_000).toISOString();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
let settings;
let settingsCalls = 0;
function periods(l1, renewal, active = true, year = 8) {
  return { idAnnee: year, anneeUniversitaire: year === 8 ? '2026-2027' : '2027-2028', routes: [
    { path: parent, label: 'Inscription', configuredEnabled: active, enabled: active && (l1.enabled || renewal.enabled) },
    { path: parent + '/l1', label: 'Première inscription en L1', configuredEnabled: true, parentEnabled: active, ...l1 },
    { path: parent + '/reinscription', label: 'Réinscription', configuredEnabled: true, parentEnabled: active, ...renewal },
  ] };
}
async function refresh(value) {
  settings = value;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}
const l1 = () => page.getByRole('button', { name: /Première inscription en L1/ });
const renewal = () => page.getByRole('button', { name: /Réinscription/ });
try {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'fr'));
  settings = periods({ enabled: false, opensAt: later }, { enabled: true, opensAt: start, closesAt: end });
  await page.route('**/api/Settings/public-routes', route => { settingsCalls++; return route.fulfill({ json: settings }); });
  await page.goto(origin + parent);
  await l1().waitFor();
  await page.waitForFunction(() => document.querySelector('.registration-choice-period'));
  assert(await l1().isDisabled());
  assert(await renewal().isEnabled());
  assert.match(await l1().textContent(), /Ouverture le/);
  assert.match(await renewal().textContent(), /Jusqu’au/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  console.log('PASS: Independent availability and dates fit the mobile choices');

  await renewal().click();
  const number = page.getByLabel(/Numéro d'inscription/);
  await number.fill('RENEWAL-IN-PROGRESS');
  await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('facsciences:inscription:v1'))?.othersData.inscriptionNum === 'RENEWAL-IN-PROGRESS');
  await refresh(periods({ enabled: true, opensAt: start, closesAt: end }, { enabled: false, closesAt: start }));
  await renewal().waitFor();
  assert(await renewal().isDisabled());
  assert(await l1().isEnabled());
  assert.match(await page.getByRole('status').textContent(), /Réinscription · Période terminée/);
  assert.equal(await number.count(), 0);
  console.log('PASS: Closing a flow pauses its form while the other flow stays available');

  await refresh(periods({ enabled: true }, { enabled: true, opensAt: start, closesAt: end }));
  await number.waitFor();
  assert.equal(await number.inputValue(), 'RENEWAL-IN-PROGRESS');
  console.log('PASS: Reopening restores the form without losing entered information');

  await page.evaluate(() => sessionStorage.clear());
  settings = periods({ enabled: false, opensAt: later }, { enabled: false, opensAt: later });
  await page.reload();
  await l1().waitFor();
  assert(await l1().isDisabled());
  assert(await renewal().isDisabled());
  assert.equal(await page.getByRole('heading', { name: 'Inscriptions fermées' }).count(), 0);
  console.log('PASS: Both future periods are visible even when neither form is open');

  await refresh(periods({ enabled: false }, { enabled: false }, false));
  await page.getByRole('heading', { name: 'Inscriptions fermées' }).waitFor();
  assert.equal(await l1().count(), 0);
  console.log('PASS: The general switch closes both registrations');

  await page.evaluate(() => sessionStorage.clear());
  await refresh(periods({ enabled: true }, { enabled: true }));
  await l1().click();
  await page.getByLabel('Numéro du bac', { exact: true }).fill('OLD-YEAR-DRAFT');
  await refresh(periods({ enabled: true }, { enabled: true }, true, 9));
  await l1().waitFor();
  assert.equal(await page.getByLabel('Numéro du bac', { exact: true }).count(), 0);
  assert.match(await page.locator('.registration-year').textContent(), /2027-2028/);
  console.log('PASS: Changing the academic year never reuses the previous year’s form');

  settings = { idAnnee: 8, anneeUniversitaire: '2026-2027', routes: [{ path: parent, enabled: true }] };
  await page.reload();
  await page.waitForFunction(() => [...document.querySelectorAll('.registration-choice')].every(button => !button.disabled));
  assert(await l1().isEnabled());
  assert(await renewal().isEnabled());
  assert.deepEqual(errors, []);
  console.log('PASS: Existing settings remain compatible; no browser errors');
} catch (error) {
  console.error(JSON.stringify({ settingsCalls, errors, displayed: await page.locator('body').innerText() }));
  throw error;
} finally {
  await browser.close();
}
