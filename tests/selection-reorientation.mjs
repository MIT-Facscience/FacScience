import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Local frontend required');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const portal = 'INFORMATIQUE ET TECHNOLOGIE';
const redirectedStatus = 'Réorienté(e) vers Chimie, Physique ou Mathématiques';
const candidates = [
  { id: '1', bacNumber: 'TEST-SELECTED', anneeBacc: '2026', prenom: 'TEST Retenu', portail: portal, rang: 7, statut: 'Sélectionné(e)' },
  { id: '2', bacNumber: 'TEST-REDIRECTED', anneeBacc: '2026', prenom: 'TEST Réorientation', portail: portal, rang: null, statut: redirectedStatus },
];

try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, locale: 'fr-FR' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('i18nextLng', 'fr'));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname.toLowerCase();
      if (path.endsWith('/settings/public-routes')) return route.fulfill({ json: {
        idAnnee: 8, anneeUniversitaire: '2026-2027', routes: [
          { path: '/admission/inscription', enabled: true }, { path: '/resultats/selection', enabled: true },
        ],
      } });
      if (path.endsWith('/selection/list-portail')) return route.fulfill({ json: [{ idPortail: 5, nomPortail: portal, estAcademique: true }] });
      if (path.endsWith('/selection/list-result')) {
        const filter = route.request().postDataJSON();
        const data = candidates.filter(candidate => (filter.status !== 'selected' || candidate.rang !== null)
          && (filter.status !== 'redirected' || candidate.rang === null)
          && (!filter.searchTerm || candidate.prenom.toLowerCase().includes(filter.searchTerm.toLowerCase())));
        return route.fulfill({ json: { data, idAnnee: 8, currentPage: 1, totalPages: 1, pageSize: filter.pageSize, totalItems: data.length } });
      }
      return route.fulfill({ json: [] });
    });
    await page.goto(origin + '/resultats/selection');
    const results = width < 768 ? page.locator('main ul li') : page.locator('main tbody tr');
    await results.filter({ hasText: 'TEST Réorientation' }).waitFor();
    const redirected = results.filter({ hasText: 'TEST Réorientation' });
    assert.equal(await redirected.getByText(redirectedStatus, { exact: true }).isVisible(), true);
    if (width < 768) {
      assert.equal(await redirected.getByText(/^Rang /).count(), 0);
      assert.equal(await results.filter({ hasText: 'TEST Retenu' }).getByText('Rang 7', { exact: true }).isVisible(), true);
    } else {
      assert.equal(await redirected.getByRole('cell').first().innerText(), '—');
      assert.equal(await results.filter({ hasText: 'TEST Retenu' }).getByRole('cell').first().innerText(), '7');
    }
    await page.getByRole('combobox', { name: 'Statut', exact: true }).click();
    await page.getByRole('option', { name: 'Réorientés', exact: true }).click();
    await results.filter({ hasText: 'TEST Retenu' }).waitFor({ state: 'hidden' });
    assert.equal(await redirected.isVisible(), true);
    await page.getByRole('button', { name: 'Réinitialiser les filtres', exact: true }).click();
    await results.filter({ hasText: 'TEST Retenu' }).waitFor();
    await page.getByRole('textbox', { name: 'Rechercher par nom ou numéro de bac' }).fill('Retenu');
    await redirected.waitFor({ state: 'hidden' });
    const retained = results.filter({ hasText: 'TEST Retenu' });
    assert.equal(width < 768 ? await retained.getByText('Rang 7', { exact: true }).innerText()
      : await retained.getByRole('cell').first().innerText(), width < 768 ? 'Rang 7' : '7');
    assert.equal(await page.locator('main').evaluate(element => element.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    console.log('PASS: public IT reorientation, status, search and stable ranks at ' + width + 'px');
    await page.close();
  }
} finally { await browser.close(); }
