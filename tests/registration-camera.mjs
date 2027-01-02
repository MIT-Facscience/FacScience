import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.PUBLIC_TEST_URL || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a local frontend');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const draftKey = 'facsciences:inscription:v1';
const normalSettings = { idAnnee: 8, anneeUniversitaire: '2026-2027', routes: [{ path: '/admission/inscription', enabled: true }] };
const portal = { idPortail: 1, idPreinscription: 2, nomPortail: 'Informatique et technologie', abbreviation: 'IT', statut: 'Sélectionné(e)' };
const person = { nomPrenom: 'TEST Caméra', sexe: 'F', dateNaissance: '2005-06-15', lieuNaissance: 'Antananarivo', email: 'camera@example.org', tel: '340000000' };
let passed = 0;

async function fixture(options = {}) {
  const page = await browser.newPage({
    viewport: options.desktop ? { width: 1280, height: 900 } : options.landscape ? { width: 844, height: 390 } : { width: 390, height: 844 },
    isMobile: !options.desktop, hasTouch: !options.desktop,
    ...(options.landscape ? { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36' } : {}),
  });
  const errors = [];
  let settings = structuredClone(normalSettings);
  let failSettings = false;
  let settingsCalls = 0;
  let submission;
  let submissions = 0;
  let verificationCalls = 0;
  let blockPhotoScripts = false;
  let lateScripts = 0;
  let navigations = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations++;
  });
  await page.route('**/*', route => {
    if (blockPhotoScripts && route.request().resourceType() === 'script') {
      lateScripts++;
      return route.abort('failed');
    }
    return route.continue();
  });
  await page.addInitScript(({ storageDisabled, imagesDisabled, blockWorkers, stalledWorker, cameraDenied, monitorImages, noDecoder, noBitmap, memoryFailure, decodeFailure }) => {
    localStorage.setItem('i18nextLng', 'fr');
    window.cameraTracks = [];
    window.cameraCalls = 0;
    if (navigator.mediaDevices?.getUserMedia) {
      const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.cameraCalls++;
        if (cameraDenied) throw new DOMException('Permission refusée', 'NotAllowedError');
        const stream = await getUserMedia(constraints);
        window.cameraTracks.push(...stream.getTracks());
        return stream;
      };
    }
    if (monitorImages) {
      window.imageResources = { decodes: [], frames: [], closedFrames: 0, closedDecoders: 0, bitmaps: [], revokedUrls: [] };
      window.workerResources = { created: 0, terminated: 0 };
      if (!blockWorkers) {
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          constructor(...args) { super(...args); window.workerResources.created++; }
          terminate() { window.workerResources.terminated++; super.terminate(); }
        };
      }
      window.simulateImageMemoryFailure = memoryFailure;
      window.simulateImageDecodeFailure = decodeFailure;
      const NativeDecoder = window.ImageDecoder;
      if (NativeDecoder) window.ImageDecoder = function(options) {
        window.imageResources.decodes.push({ width: options.desiredWidth, height: options.desiredHeight });
        const decoder = new NativeDecoder(options);
        const decode = decoder.decode.bind(decoder);
        const close = decoder.close.bind(decoder);
        decoder.decode = async (...args) => {
          if (window.simulateImageMemoryFailure) throw new RangeError('Out of memory');
          if (window.simulateImageDecodeFailure) throw new DOMException('Failed to decode frame', 'EncodingError');
          const result = await decode(...args);
          window.imageResources.frames.push({ width: result.image.displayWidth, height: result.image.displayHeight });
          const closeFrame = result.image.close.bind(result.image);
          result.image.close = () => { window.imageResources.closedFrames++; closeFrame(); };
          return result;
        };
        decoder.close = () => { window.imageResources.closedDecoders++; close(); };
        return decoder;
      };
      const createBitmap = window.createImageBitmap.bind(window);
      window.createImageBitmap = (...args) => {
        window.imageResources.bitmaps.push(args[1]);
        return createBitmap(...args);
      };
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = url => { window.imageResources.revokedUrls.push(url); revoke(url); };
    }
    if (noDecoder) window.ImageDecoder = undefined;
    if (noBitmap) window.createImageBitmap = undefined;
    if (storageDisabled) Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage disabled', 'SecurityError'); } });
    if (imagesDisabled) Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage disabled', 'SecurityError'); } });
    if (blockWorkers) {
      window.workerAttempts = 0;
      window.Worker = class {
        constructor() {
          window.workerAttempts++;
          throw new DOMException('Worker blocked', 'SecurityError');
        }
      };
    }
    if (stalledWorker) {
      window.useStalledWorker = true;
      const NativeWorker = window.Worker;
      window.Worker = function(...args) {
        if (!window.useStalledWorker) return new NativeWorker(...args);
        window.stalledWorkerTerminated = false;
        return { postMessage() {}, terminate() { window.stalledWorkerTerminated = true; } };
      };
      const setTimeout = window.setTimeout.bind(window);
      window.setTimeout = (callback, delay, ...args) => setTimeout(callback, delay === 45_000 && window.useStalledWorker ? 100 : delay, ...args);
    }
  }, Object.fromEntries(Object.entries(options).filter(([key]) => key !== 'file')));
  await page.route('**/api/Settings/public-routes', route => {
    settingsCalls++;
    return route.fulfill(failSettings ? { status: 503, body: 'Offline' } : { json: settings });
  });
  await page.route('**/api/Inscription/verify-*', route => {
    verificationCalls++;
    if (options.renewal) return route.fulfill({ json: { studentInfo: { idEtudiant: 25, numInscription: 'PREVIOUS-CAMERA', nom: 'TEST', prenom: 'Caméra', photoBase64: 'data:image/jpeg;base64,old-photo' }, authorizedPortals: [{ ...portal, idMpn: 40, niveau: 'L2', estProfessionnalisant: true }] } });
    return route.fulfill(route.request().url().includes('verify-l1-pro')
      ? { status: 404, body: 'Absent' } : { json: { portals: [portal], studentInfo: person } });
  });
  await page.route(/\/api\/inscription\/create(?:-reinscription)?$/, route => {
    submissions++;
    submission = route.request().postDataJSON();
    if (options.failSubmissionOnce && submissions === 1) return route.fulfill({ status: 503, body: 'Connexion interrompue. Réessayez.' });
    return route.fulfill({ json: { numInscription: 'TEST-CAMERA', nom: submission.nom, prenom: submission.prenom, nomPortail: portal.nomPortail, niveau: options.renewal ? 'L2' : 'L1' } });
  });
  await page.goto(origin + '/admission/inscription');
  if (options.previousRenewal) {
    await page.getByRole('button', { name: /Réinscription/ }).click();
    await page.getByLabel(/Numéro d'inscription/).fill('STALE-RENEWAL');
    await page.getByRole('button', { name: 'Choisir une inscription', exact: true }).click();
  }
  await page.getByRole('button', { name: options.renewal ? /Réinscription/ : /Première inscription en L1/ }).click();
  if (options.renewal) await page.getByLabel(/Numéro d'inscription/).fill('PREVIOUS-CAMERA');
  else {
    await page.getByLabel('Numéro du bac', { exact: true }).fill('CAMERA-TEST');
    await page.getByLabel('Année du bac', { exact: true }).fill('2026');
  }
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.getByLabel('Droit administratif', { exact: true }).fill('ADMIN-CAMERA');
  if (!options.renewal) await page.getByLabel('Droit pédagogique', { exact: true }).fill('PEDAGO-CAMERA');
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.getByRole('heading', { name: 'Votre photo', exact: true }).waitFor();
  const base64 = options.file ? null : await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4032; canvas.height = 3024;
    const context = canvas.getContext('2d');
    context.fillStyle = '#eee'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#111'; context.font = '160px Arial'; context.fillText('DOCUMENT TEST', 200, 800);
    const result = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
    canvas.width = canvas.height = 0;
    return result;
  });
  const file = options.file || { name: 'camera.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
  blockPhotoScripts = options.blockPhotoScripts || false;
  return { page, errors, file,
    settings: value => { settings = value; },
    failure: value => { failSettings = value; },
    lateScripts: () => lateScripts, navigations: () => navigations,
    settingsCalls: () => settingsCalls, verificationCalls: () => verificationCalls, submission: () => submission, submissions: () => submissions };
}

async function expectPhoto(page) {
  await page.getByRole('heading', { name: 'Votre photo', exact: true }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Identification', exact: true }).count(), 0);
  assert.equal(await page.locator('.registration-choice').count(), 0);
}

async function takePhoto(test, gallery = false) {
  const { page, file } = test;
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: gallery ? 'Importer / Galerie' : 'Prendre une photo', exact: true }).click();
  const capture = await chooser;
  assert.equal(await capture.element().getAttribute('capture'), gallery ? null : 'user');
  if (!gallery) {
    assert.equal(await page.evaluate(() => window.cameraCalls), 0, 'Mobile capture opens the native camera even on HTTPS with getUserMedia available');
    assert.equal(await page.locator('video').count(), 0);
  }
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await capture.setFiles(file);
  await page.locator('.reactEasyCrop_CropArea').waitFor();
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find(button => button.textContent.includes('Valider la photo'));
    return button && !button.disabled;
  });
  const size = await page.locator('.reactEasyCrop_Image').evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight }));
  assert(Math.max(size.width, size.height) <= 2560, JSON.stringify(size));
  assert(Math.max(size.width, size.height) > 1600, 'Keep more photo detail before cropping');
}

async function acceptPhoto(test) {
  await test.page.getByRole('button', { name: 'Valider la photo', exact: true }).click();
  await test.page.getByRole('heading', { name: 'Pièce d’identité', exact: true }).waitFor();
}

async function imageSaved(page, field) {
  await page.waitForFunction(async ({ draftKey, field }) => {
    const draft = JSON.parse(sessionStorage.getItem(draftKey));
    const request = indexedDB.open('facsciences-inscription', 1);
    const database = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
    try {
      const imageRequest = database.transaction('images').objectStore('images').get(draft.id);
      const record = await new Promise(resolve => { imageRequest.onsuccess = () => resolve(imageRequest.result); });
      return !!record?.images[field];
    } finally { database.close(); }
  }, { draftKey, field });
}

async function done(test, label) {
  assert.deepEqual(test.errors, []);
  await test.page.close();
  console.log('PASS ' + (++passed) + ': ' + label);
}

async function cameraFile(width, height, orientation = 1) {
  // Generate the native-resolution fixture in a separate renderer. The tested
  // form only receives the JPEG file, as it does after a real camera capture.
  const generator = await browser.newPage();
  let base64;
  try {
    base64 = await generator.evaluate(({ width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d');
      for (const [x, y, color] of [[0, 0, 'red'], [width / 2, 0, 'green'], [0, height / 2, 'blue'], [width / 2, height / 2, 'yellow']]) {
        context.fillStyle = color; context.fillRect(x, y, width / 2, height / 2);
      }
      const result = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
      canvas.width = canvas.height = 0;
      return result;
    }, { width, height });
  } finally { await generator.close(); }
  let buffer = Buffer.from(base64, 'base64');
  if (orientation !== 1) {
    const exif = Buffer.from([
      0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
      0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0,
      0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
    ]);
    buffer = Buffer.concat([buffer.subarray(0, 2), exif, buffer.subarray(2)]);
  }
  return { name: 'phone-' + width + '-' + orientation + '.jpg', mimeType: 'image/jpeg', buffer };
}

function highResolutionJpeg(width, height, largeMetadata = false) {
  // A real, baseline 4:2:0 JPEG: every DCT block is neutral grey. Encode the
  // blocks directly so creating this 200 MP fixture never allocates a huge
  // RGBA canvas in the form's renderer (or the test runner).
  const segment = (marker, data) => Buffer.concat([
    Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), Buffer.from(data),
  ]);
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16) * 6;
  const scan = Buffer.alloc(Math.ceil(blocks * 2 / 8)); // DC difference 0, then AC end-of-block.
  const remainder = blocks * 2 % 8;
  if (remainder) scan[scan.length - 1] = (1 << (8 - remainder)) - 1;
  const metadata = largeMetadata ? Array.from({ length: 6 }, () => segment(0xef, Buffer.alloc(60_000))) : [];
  return { name: 'phone-200mp.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([
    Buffer.from([0xff, 0xd8]), ...metadata,
    segment(0xdb, [0, ...Array(64).fill(16)]),
    segment(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 0, 3, 0x11, 0]),
    segment(0xc4, [0, 1, ...Array(15).fill(0), 0, 0x10, 1, ...Array(15).fill(0), 0]),
    segment(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]), scan, Buffer.from([0xff, 0xd9]),
  ]) };
}

try {
  const hugeFile = highResolutionJpeg(16_000, 12_500);
  for (const blockWorkers of [false, true]) {
    const huge = await fixture({ file: hugeFile, blockWorkers, monitorImages: true });
    await takePhoto(huge);
    if (blockWorkers) {
      const resources = await huge.page.evaluate(() => window.imageResources);
      assert.equal(resources.decodes.length, 1);
      assert(resources.decodes[0].width <= 2560 && resources.decodes[0].height <= 2560);
      assert(resources.frames[0].width <= 2560 && resources.frames[0].height <= 2560, 'The decoded frame itself is reduced');
      assert.equal(resources.closedFrames, 1);
      assert.equal(resources.closedDecoders, 1);
      assert.equal(resources.bitmaps.length, 0);
    } else {
      const workers = await huge.page.evaluate(() => window.workerResources);
      assert(workers.created > 0 && workers.created === workers.terminated);
    }
    await acceptPhoto(huge);
    await imageSaved(huge.page, 'photo');
    const size = await huge.page.evaluate(async key => {
      const db = await new Promise(resolve => { const request = indexedDB.open('facsciences-inscription', 1); request.onsuccess = () => resolve(request.result); });
      try {
        const draft = JSON.parse(sessionStorage.getItem(key));
        const record = await new Promise(resolve => { const request = db.transaction('images').objectStore('images').get(draft.id); request.onsuccess = () => resolve(request.result); });
        const image = new Image(); image.src = record.images.photo; await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight };
      } finally { db.close(); }
    }, draftKey);
    assert.deepEqual(size, { width: 1440, height: 1440 });
    await done(huge, 'native 200 MP camera file produces a 1440px portrait with ' + (blockWorkers ? 'scaled main-thread decoding' : 'a released worker'));
  }

  const metadata = await fixture({ file: highResolutionJpeg(16_000, 12_500, true), blockWorkers: true, monitorImages: true });
  await takePhoto(metadata);
  assert.equal((await metadata.page.evaluate(() => window.imageResources)).decodes.length, 1);
  await acceptPhoto(metadata);
  await done(metadata, '200 MP dimensions are read beyond 360 KB of metadata without a full-resolution fallback');

  const noScaledDecoder = await fixture({ file: hugeFile, noDecoder: true, blockWorkers: true, monitorImages: true });
  await noScaledDecoder.page.locator('input[type=file][capture]').setInputFiles(hugeFile);
  await noScaledDecoder.page.getByRole('alert').filter({ hasText: 'Cette photo est trop grande' }).waitFor();
  assert.equal((await noScaledDecoder.page.evaluate(() => window.imageResources)).bitmaps.length, 0, 'Never fully decode 200 MP when reduced decoding is unavailable');
  await noScaledDecoder.page.getByRole('button', { name: 'Utiliser la caméra intégrée', exact: true }).click();
  await noScaledDecoder.page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await noScaledDecoder.page.getByRole('button', { name: 'Capturer', exact: true }).click();
  await noScaledDecoder.page.locator('.reactEasyCrop_CropArea').waitFor();
  await noScaledDecoder.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Valider la photo') && !button.disabled));
  await acceptPhoto(noScaledDecoder);
  assert(await noScaledDecoder.page.evaluate(() => window.cameraTracks.every(track => track.readyState === 'ended')));
  await done(noScaledDecoder, 'older mobile browsers can take a bounded camera photo instead of allocating 200 MP');

  const stalled = await fixture({ stalledWorker: true });
  await stalled.page.locator('input[type=file][capture]').setInputFiles(stalled.file);
  await stalled.page.getByRole('alert').filter({ hasText: 'La préparation de la photo a été interrompue' }).waitFor();
  assert(await stalled.page.evaluate(() => window.stalledWorkerTerminated));
  await stalled.page.evaluate(() => { window.useStalledWorker = false; });
  await takePhoto(stalled);
  await acceptPhoto(stalled);
  await done(stalled, 'an interrupted processing worker cannot leave registration permanently busy');

  for (const landscape of [false, true]) {
    const cancelled = await fixture({ landscape });
    const chooser = cancelled.page.waitForEvent('filechooser');
    await cancelled.page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
    await (await chooser).setFiles([]);
    await expectPhoto(cancelled.page);
    await cancelled.page.getByRole('button', { name: 'Utiliser la caméra intégrée', exact: true }).waitFor();
    await takePhoto(cancelled);
    await acceptPhoto(cancelled);
    await done(cancelled, 'native camera cancellation permits retry in ' + (landscape ? 'landscape' : 'portrait'));
  }

  const noFile = await fixture();
  const noFileChooser = noFile.page.waitForEvent('filechooser');
  await noFile.page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
  await (await noFileChooser).setFiles([]);
  await noFile.page.reload();
  await expectPhoto(noFile.page);
  assert.equal(await noFile.page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).values.referenceAdmin, draftKey), 'ADMIN-CAMERA');
  await noFile.page.getByRole('button', { name: 'Utiliser la caméra intégrée', exact: true }).click();
  await noFile.page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await noFile.page.getByRole('button', { name: 'Capturer', exact: true }).click();
  await noFile.page.locator('.reactEasyCrop_CropArea').waitFor();
  await noFile.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Valider la photo') && !button.disabled));
  await acceptPhoto(noFile);
  await done(noFile, 'native camera returning no file or reloading still permits the lightweight camera without losing references');

  const largeFile = await cameraFile(8000, 6000);
  const large = await fixture({ file: largeFile, blockWorkers: true, monitorImages: true });
  await takePhoto(large, true);
  await imageSaved(large.page, 'rawPhoto');
  const rawUrl = await large.page.locator('.reactEasyCrop_Image').getAttribute('src');
  assert(rawUrl.startsWith('blob:'), 'Cropping uses a Blob URL instead of a full base64 copy');
  const resources = await large.page.evaluate(() => window.imageResources);
  assert.equal(resources.decodes.length, 1);
  assert(resources.decodes[0].width <= 2560 && resources.decodes[0].height <= 2560, '48 MP photos request a reduced decode');
  assert.equal(resources.closedFrames, 1, 'Release decoded pixels before cropping');
  assert.equal(resources.closedDecoders, 1, 'Release the decoder before cropping');
  assert.equal(resources.bitmaps.length, 0, 'No second full-resolution bitmap decode');
  await large.page.evaluate(async key => {
    const draft = JSON.parse(sessionStorage.getItem(key));
    const request = indexedDB.open('facsciences-inscription', 1);
    const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
    try {
      const read = db.transaction('images').objectStore('images').get(draft.id);
      const record = await new Promise(resolve => { read.onsuccess = () => resolve(read.result); });
      if (!(record.images.rawPhoto instanceof Blob)) throw new Error('Persist the source as a Blob');
    } finally { db.close(); }
  }, draftKey);
  await acceptPhoto(large);
  assert((await large.page.evaluate(() => window.imageResources.revokedUrls)).includes(rawUrl), 'Release the crop preview URL');
  await done(large, '48 MP camera photo uses scaled decoding, a persisted Blob and explicit resource release');

  const largeWorker = await fixture({ file: largeFile, monitorImages: true });
  await takePhoto(largeWorker, true);
  const workers = await largeWorker.page.evaluate(() => window.workerResources);
  assert(workers.created > 0);
  assert.equal(workers.terminated, workers.created, 'No decoder worker is retained while cropping');
  await acceptPhoto(largeWorker);
  await done(largeWorker, '48 MP processing worker is terminated as soon as its photo is ready');

  for (const failure of ['memory', 'decode']) {
    const memory = await fixture({ blockWorkers: true, monitorImages: true, memoryFailure: failure === 'memory', decodeFailure: failure === 'decode' });
    await memory.page.locator('input[type=file][capture]').setInputFiles(memory.file);
    await memory.page.getByRole('alert').filter({ hasText: failure === 'memory' ? 'Mémoire insuffisante' : 'Image illisible' }).waitFor();
    const failed = await memory.page.evaluate(() => window.imageResources);
    assert.equal(failed.decodes.length, 1);
    assert.equal(failed.closedDecoders, 1);
    assert.equal(failed.bitmaps.length, 0, 'No second allocation after a decoding failure');
    await expectPhoto(memory.page);
    await memory.page.evaluate(() => { window.simulateImageMemoryFailure = window.simulateImageDecodeFailure = false; });
    await takePhoto(memory, true);
    await acceptPhoto(memory);
    assert.equal(memory.navigations(), 1);
    await done(memory, failure + ' failure frees the decoder and permits another photo without resetting the form');
  }

  const rotatedFile = await cameraFile(4032, 3024, 6);
  for (const noDecoder of [false, true]) {
    const rotated = await fixture({ file: rotatedFile, blockWorkers: true, monitorImages: true, noDecoder });
    await takePhoto(rotated, true);
    const orientation = await rotated.page.locator('.reactEasyCrop_Image').evaluate(image => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      context.drawImage(image, 10, 10, 1, 1, 0, 0, 1, 1);
      return { width: image.naturalWidth, height: image.naturalHeight, pixel: [...context.getImageData(0, 0, 1, 1).data] };
    });
    assert(orientation.height > orientation.width, 'EXIF-rotated phone photos keep portrait orientation');
    assert(orientation.pixel[2] > 230 && orientation.pixel[0] < 20, 'EXIF rotation also preserves the corner colors');
    if (noDecoder) {
      const bitmaps = await rotated.page.evaluate(() => window.imageResources.bitmaps);
      assert.equal(bitmaps.length, 1);
      assert.deepEqual({ width: bitmaps[0].resizeWidth, height: bitmaps[0].resizeHeight }, { width: 1920, height: 2560 });
    }
    await acceptPhoto(rotated);
    await done(rotated, 'portrait camera orientation with ' + (noDecoder ? 'bounded bitmap fallback' : 'scaled image decoder'));
  }

  const legacy = await fixture({ blockWorkers: true, noDecoder: true, noBitmap: true });
  await takePhoto(legacy, true);
  await imageSaved(legacy.page, 'rawPhoto');
  // Existing open forms used to persist this field as a data URL.
  await legacy.page.evaluate(async key => {
    const draft = JSON.parse(sessionStorage.getItem(key));
    const request = indexedDB.open('facsciences-inscription', 1);
    const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
    try {
      const read = db.transaction('images').objectStore('images').get(draft.id);
      const record = await new Promise(resolve => { read.onsuccess = () => resolve(read.result); });
      record.images.rawPhoto = await new Promise(resolve => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(record.images.rawPhoto);
      });
      await new Promise(resolve => {
        const transaction = db.transaction('images', 'readwrite');
        transaction.oncomplete = resolve;
        transaction.objectStore('images').put(record);
      });
    } finally { db.close(); }
  }, draftKey);
  await legacy.page.reload();
  await legacy.page.locator('.reactEasyCrop_CropArea').waitFor();
  await legacy.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Valider la photo') && !button.disabled));
  await acceptPhoto(legacy);
  await done(legacy, 'older browsers keep the canvas fallback and drafts from the previous photo format still restore');

  const inline = await fixture({ desktop: true });
  let inlineChoosers = 0;
  inline.page.on('filechooser', () => inlineChoosers++);
  await inline.page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
  await inline.page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await inline.page.getByRole('button', { name: 'Capturer', exact: true }).click();
  await inline.page.locator('.reactEasyCrop_CropArea').waitFor();
  assert.equal(inlineChoosers, 0, 'Keep the browser in the foreground during camera capture');
  assert(await inline.page.evaluate(() => window.cameraTracks.length > 0 && window.cameraTracks.every(track => track.readyState === 'ended')), 'Release the camera stream before cropping');
  await acceptPhoto(inline);
  await done(inline, 'desktop camera works inside the page and releases its stream before cropping');

  const closeCamera = await fixture({ desktop: true });
  await closeCamera.page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
  await closeCamera.page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await closeCamera.page.getByRole('button', { name: 'Paiement', exact: true }).click();
  await closeCamera.page.getByLabel('Droit administratif', { exact: true }).waitFor();
  assert(await closeCamera.page.evaluate(() => window.cameraTracks.length > 0 && window.cameraTracks.every(track => track.readyState === 'ended')), 'Leaving the photo step must stop the camera');
  await done(closeCamera, 'leaving the photo step releases the live desktop camera');

  const denied = await fixture({ desktop: true, cameraDenied: true });
  await denied.page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
  await denied.page.getByText('Caméra inaccessible', { exact: true }).waitFor();
  const fallbackChooser = denied.page.waitForEvent('filechooser');
  await denied.page.getByRole('button', { name: 'Utiliser l’appareil photo', exact: true }).click();
  const fallback = await fallbackChooser;
  assert.equal(await fallback.element().getAttribute('capture'), 'user');
  await fallback.setFiles(denied.file);
  await denied.page.locator('.reactEasyCrop_CropArea').waitFor();
  await denied.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Valider la photo') && !button.disabled));
  await acceptPhoto(denied);
  await done(denied, 'native camera remains available when the inline camera is denied');

  const noLateScripts = await fixture({ blockPhotoScripts: true });
  await takePhoto(noLateScripts);
  await acceptPhoto(noLateScripts);
  await noLateScripts.page.getByRole('checkbox', { name: "Je n'ai pas encore de CIN" }).check();
  const documentChooser = noLateScripts.page.waitForEvent('filechooser');
  await noLateScripts.page.getByText('Ajouter une photo', { exact: true }).click();
  await (await documentChooser).setFiles(noLateScripts.file);
  await noLateScripts.page.getByRole('img', { name: 'Acte de naissance', exact: true }).waitFor();
  await imageSaved(noLateScripts.page, 'acteNaissanceImage');
  assert.equal(noLateScripts.lateScripts(), 0, 'Photos, cropping and documents need no late JavaScript downloads');
  assert.equal(noLateScripts.navigations(), 1, 'Image processing never reloads the form');
  const imageDraft = await noLateScripts.page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), draftKey);
  assert.equal(imageDraft.l1Data.baccNum, 'CAMERA-TEST');
  assert.equal(imageDraft.values.referenceAdmin, 'ADMIN-CAMERA');
  assert.equal(imageDraft.values.referencePedago, 'PEDAGO-CAMERA');
  await done(noLateScripts, 'photo, cropping and document import work without late scripts and preserve the registration');

  const noWorker = await fixture({ blockWorkers: true });
  await noWorker.page.locator('input[type=file][capture]').setInputFiles({ name: 'invalid.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
  await noWorker.page.getByText('Image illisible. Choisissez une autre image JPEG, PNG ou WebP.', { exact: true }).waitFor();
  await expectPhoto(noWorker.page);
  await takePhoto(noWorker, true);
  await acceptPhoto(noWorker);
  assert(await noWorker.page.evaluate(() => window.workerAttempts) > 0, 'Exercise the canvas fallback after a worker failure');
  assert.equal(noWorker.navigations(), 1);
  await done(noWorker, 'unavailable worker uses canvas; unreadable photos can be retried without losing the step');

  const full = await fixture({ previousRenewal: true, failSubmissionOnce: true });
  const { page } = full;
  const calls = full.verificationCalls();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Prendre une photo', exact: true }).click();
  await chooser;
  // Simulate document restoration while the native camera was open.
  await page.reload();
  await expectPhoto(page);
  assert.equal(full.verificationCalls(), calls);
  await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate', { state: { usr: null, key: 'default', idx: 0 } })));
  await expectPhoto(page);
  await takePhoto(full);
  await imageSaved(page, 'rawPhoto');
  await page.reload();
  await expectPhoto(page);
  await page.locator('.reactEasyCrop_CropArea').waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Valider la photo') && !button.disabled));
  await acceptPhoto(full);
  await page.getByRole('checkbox', { name: "Je n'ai pas encore de CIN" }).check();
  const docChooser = page.waitForEvent('filechooser');
  await page.getByText('Ajouter une photo', { exact: true }).click();
  await (await docChooser).setFiles(full.file);
  await page.getByRole('img', { name: 'Acte de naissance', exact: true }).waitFor();
  await imageSaved(page, 'acteNaissanceImage');
  await page.reload();
  await page.getByRole('heading', { name: 'Pièce d’identité', exact: true }).waitFor();
  await page.getByRole('img', { name: 'Acte de naissance', exact: true }).waitFor();
  assert.equal(await page.getByRole('checkbox', { name: "Je n'ai pas encore de CIN" }).isChecked(), true);
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.getByLabel('Nom *', { exact: true }).fill('TEST MODIFIÉ');
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.getByLabel('ADRESSE', { exact: false }).fill('Adresse conservée 101');
  await page.reload();
  await page.getByRole('heading', { name: 'Naissance et adresse', exact: true }).waitFor();
  assert.equal(await page.getByLabel('ADRESSE', { exact: false }).inputValue(), 'Adresse conservée 101');
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.getByRole('heading', { name: 'Contact', exact: true, level: 2 }).waitFor();
  await page.getByRole('button', { name: "Terminer l'inscription" }).click();
  await page.getByRole('alert').filter({ hasText: 'Connexion interrompue. Réessayez.' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Contact', exact: true, level: 2 }).count(), 1);
  assert.equal(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).values.referenceAdmin, draftKey), 'ADMIN-CAMERA');
  await page.getByRole('button', { name: "Terminer l'inscription" }).click();
  await page.getByRole('heading', { name: 'Inscription enregistrée', exact: true }).waitFor();
  assert.equal(full.submissions(), 2, 'The failed submission can be retried without repeating earlier steps');
  const payload = full.submission();
  const photoSize = await page.evaluate(async source => {
    const image = new Image(); image.src = source; await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  }, payload.photoBase64);
  assert.deepEqual(photoSize, { width: 1440, height: 1440 }, 'The uploaded portrait retains a sharp square image');
  assert.equal(payload.nom, 'TEST MODIFIÉ');
  assert.equal(payload.referenceAdmin, 'ADMIN-CAMERA');
  assert.equal(payload.referencePedago, 'PEDAGO-CAMERA');
  assert.equal(payload.numBacc, 'CAMERA-TEST');
  assert.equal(payload.anneeBacc, 2026);
  assert.equal(payload.numInscription, undefined, 'A previous renewal choice must not change the L1 submission period');
  assert.equal(payload.idPortail, 1);
  assert(payload.photoBase64 && payload.acteNaissanceBase64);
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), draftKey), null);
  await page.reload();
  await page.getByRole('button', { name: /Première inscription en L1/ }).waitFor();
  await done(full, 'camera return, reloads during cropping/documents/form, preserved payload, cleanup after success');

  const renewal = await fixture({ renewal: true });
  await renewal.page.reload();
  await expectPhoto(renewal.page);
  await renewal.page.getByRole('button', { name: 'Paiement', exact: true }).click();
  await renewal.page.getByRole('heading', { name: 'Références bancaires', exact: true }).waitFor();
  assert.equal(await renewal.page.getByLabel('Droit administratif', { exact: true }).inputValue(), 'ADMIN-CAMERA');
  assert.equal(await renewal.page.getByLabel('Droit pédagogique', { exact: true }).count(), 0);
  await renewal.page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await takePhoto(renewal);
  await renewal.page.getByRole('button', { name: 'Valider la photo', exact: true }).click();
  await renewal.page.getByRole('img', { name: 'Photo pour la carte d’étudiant', exact: true }).waitFor();
  assert.equal(await renewal.page.locator('main').evaluate(element => element.scrollWidth > innerWidth), false);
  await renewal.page.screenshot({ path: '/tmp/registration-renewal-photo.png', fullPage: true });
  assert.equal(await renewal.page.getByRole('heading', { name: 'Pièce d’identité', exact: true }).count(), 0);
  assert.equal(await renewal.page.getByRole('navigation', { name: 'Étapes de l’inscription' }).locator('li').count(), 3);
  await imageSaved(renewal.page, 'photo');
  await renewal.page.reload();
  await renewal.page.getByRole('img', { name: 'Photo pour la carte d’étudiant', exact: true }).waitFor();
  await renewal.page.getByRole('button', { name: 'Terminer la réinscription', exact: true }).click();
  await renewal.page.getByRole('heading', { name: 'Inscription enregistrée', exact: true }).waitFor();
  const renewalPayload = renewal.submission();
  assert.equal(renewalPayload.numInscription, 'PREVIOUS-CAMERA');
  assert.equal(renewalPayload.idMpn, 40);
  assert.equal(renewalPayload.referenceAdmin, 'ADMIN-CAMERA');
  assert(renewalPayload.photoBase64?.startsWith('data:image/jpeg;base64,'));
  for (const field of ['nom', 'prenom', 'sexe', 'dateNaissance', 'lieuNaissance', 'adresse', 'telephone', 'email', 'cinRectoBase64', 'cinVersoBase64', 'acteNaissanceBase64'])
    assert.equal(renewalPayload[field], undefined, 'Renewal omits ' + field);
  await done(renewal, 'renewal only requests a new photo and payment; incomplete old profile, back and reload work');

  const focus = await fixture();
  focus.failure(true);
  const before = focus.settingsCalls();
  const failedRefresh = focus.page.waitForResponse(response => response.url().includes('/api/Settings/public-routes') && response.status() === 503);
  await focus.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await failedRefresh;
  assert(focus.settingsCalls() > before);
  await expectPhoto(focus.page);
  focus.failure(false);
  await takePhoto(focus);
  await done(focus, 'background refresh failure and native camera selection preserve the current step');

  const blockedImages = await fixture({ imagesDisabled: true });
  await takePhoto(blockedImages);
  await acceptPhoto(blockedImages);
  await blockedImages.page.reload();
  await expectPhoto(blockedImages.page);
  await blockedImages.page.getByRole('button', { name: 'Paiement', exact: true }).click();
  assert.equal(await blockedImages.page.getByLabel('Droit administratif', { exact: true }).inputValue(), 'ADMIN-CAMERA');
  await done(blockedImages, 'unavailable image storage preserves identification and references');

  const blockedStorage = await fixture({ storageDisabled: true, imagesDisabled: true });
  await takePhoto(blockedStorage);
  await acceptPhoto(blockedStorage);
  await done(blockedStorage, 'camera remains usable when browser storage is disabled');

  for (const kind of ['expired', 'academic-year', 'corrupt']) {
    const test = await fixture();
    if (kind === 'academic-year') test.settings({ ...normalSettings, idAnnee: 9, anneeUniversitaire: '2027-2028' });
    else await test.page.addInitScript(({ draftKey, kind }) => {
      const draft = JSON.parse(sessionStorage.getItem(draftKey));
      if (kind === 'expired') draft.updatedAt = Date.now() - 5 * 60 * 60 * 1000;
      sessionStorage.setItem(draftKey, kind === 'corrupt' ? '{invalid' : JSON.stringify(draft));
    }, { draftKey, kind });
    await test.page.reload();
    // The loading preview has the same choices, disabled until settings and the
    // draft have been read. Wait for the actual usable form before inspecting storage.
    await test.page.locator('.registration-choice:not(:disabled)').first().waitFor();
    assert.equal(await test.page.evaluate(key => sessionStorage.getItem(key), draftKey), null);
    await done(test, kind + ' draft is discarded');
  }

  const closed = await fixture();
  closed.settings({ ...normalSettings, routes: [{ path: '/admission/inscription', enabled: false }] });
  await closed.page.reload();
  await closed.page.getByRole('heading', { name: 'Inscriptions fermées', exact: true }).waitFor();
  assert.equal(await closed.page.getByRole('heading', { name: 'Votre photo', exact: true }).count(), 0);
  await done(closed, 'a saved draft cannot bypass registration closure');
} finally { await browser.close(); }
