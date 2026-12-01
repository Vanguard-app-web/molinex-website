import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {createDevServer, root} from '../../scripts/dev-server.mjs';

let browser, server, base;
const catalog = JSON.parse(await readFile(new URL('../../docs/evidence/plans.json', import.meta.url), 'utf8'));
before(async () => {
    // The test server cannot send anything to production, even if interception is missing.
    server = createDevServer({upstreamFetch: async () => { throw new Error('Live upstream disabled in browser tests.'); }});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({headless: true, channel: 'msedge'});
    await mkdir(resolve(root, 'docs/evidence/browser'), {recursive: true});
});
after(async () => { await browser?.close(); if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } });

async function pageFor({width = 1440, language = 'es', getPlans, post} = {}) {
    const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce'});
    const page = await context.newPage(), errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await context.addInitScript(language => { localStorage.setItem('molinex-language', language); }, language);
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === base) {
            if (url.pathname === '/api/public/plans') {
                requests.push({method: request.method(), path: url.pathname, language: request.headers()['accept-language']});
                return getPlans ? getPlans(route) : route.fulfill({json: catalog});
            }
            if (url.pathname === '/api/public/inquiries') {
                requests.push({method: request.method(), path: url.pathname, body: request.postDataJSON()});
                return post ? post(route) : route.fulfill({status: 500, json: {detail: 'No test submission expected.'}});
            }
            return route.continue();
        }
        if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({contentType: 'text/html', body: '<html><title>Simulated player</title><body>Test video frame</body></html>'});
        return route.abort();
    });
    await page.goto(base);
    await page.waitForSelector('html[data-ready=true]');
    return {page, context, errors, requests};
}
async function fill(page) {
    await page.locator('#fullName').fill('Demo Person'); await page.locator('#companyName').fill('Demo Mill');
    await page.locator('#email').fill('person@example.test'); await page.locator('#message').fill('Please share plan information.');
}
async function language(page, value) {
    if (!await page.locator(`[data-language=${value}]`).isVisible()) await page.locator('.menu-toggle').click();
    await page.locator(`[data-language=${value}]`).click();
    await page.locator('.menu-toggle').press('Escape');
    await page.waitForFunction(value => document.documentElement.lang === value, value);
}

for (const width of [360, 768, 1440]) {
    for (const lang of ['es', 'en']) {
        test(`${width}px ${lang}: responsive layout images footer labels and console`, async () => {
            const {page, context, errors} = await pageFor({width, language: lang});
            try {
                await page.waitForSelector('#plan-catalog .plan-card');
                for (const image of await page.locator('img').all()) {
                    await image.scrollIntoViewIfNeeded();
                    await image.evaluate(element => element.decode());
                }
                const layout = await page.evaluate(() => ({
                    viewport: innerWidth,
                    scroll: document.documentElement.scrollWidth,
                    missingTargets: [...document.querySelectorAll('a[href^="#"]')]
                        .filter(link => !document.querySelector(link.getAttribute('href')))
                        .map(link => link.getAttribute('href')),
                    frames: [...document.querySelectorAll('.video-frame')]
                        .map(frame => ({width: frame.clientWidth, height: frame.clientHeight})),
                    fields: [...document.querySelectorAll('#contact-form input, #contact-form textarea')]
                        .every(field => field.labels.length > 0 && document.getElementById(field.getAttribute('aria-describedby'))),
                }));
                assert.ok(layout.scroll <= layout.viewport, JSON.stringify(layout));
                assert.deepEqual(layout.missingTargets, []);
                assert.equal(layout.fields, true);
                for (const frame of layout.frames) {
                    assert.ok(Math.abs(frame.width / frame.height - 16 / 9) < .02);
                }
                assert.equal(await page.locator('.team-grid li').count(), 5);
                assert.deepEqual(errors, []);
                await page.evaluate(() => window.scrollTo(0, 0));
                await page.screenshot({
                    path: resolve(root, `docs/evidence/browser/${width}-${lang}.png`),
                    fullPage: true,
                });
            } finally {
                await context.close();
            }
        });
    }
}

test('catalog shows included and excluded features and passes selected plan to Vue', async () => {
    const {page, context, requests} = await pageFor();
    try {
        await page.waitForSelector('#plan-catalog .plan-card');
        assert.ok(await page.locator('#plan-catalog .included').count() > 0);
        assert.ok(await page.locator('#plan-catalog .excluded').count() > 0);
        for (let i = 0; i < catalog.length; i++) {
            const url = new URL(await page.locator('#plan-catalog .plan-card a').nth(i).getAttribute('href'));
            assert.equal(url.hostname, 'red-sand-0da76971e.1.azurestaticapps.net'); assert.equal(url.pathname, '/purchase');
            assert.equal(url.searchParams.get('plan'), catalog[i].id);
        }
        assert.equal(requests[0].language, 'es-PE');
        await language(page, 'en');
        await page.waitForFunction(() => document.querySelector('#plan-catalog h3')?.textContent === 'Basic');
        assert.match(await page.locator('#plan-catalog').innerText(), /Production receptions, lots and processes/);
    } finally { await context.close(); }
});

test('catalog error has no fabricated prices and offers retry plus public webapp link', async () => {
    let calls = 0;
    const {page, context} = await pageFor({getPlans: route => ++calls === 1 ? route.fulfill({status: 503, json: {title: 'Unavailable'}}) : route.fulfill({json: catalog})});
    try {
        await page.waitForSelector('#plans-status[data-state=error]'); assert.equal(await page.locator('.plan-card').count(), 0);
        assert.match(await page.locator('#plans [data-app-page=plans]').getAttribute('href'), /\/plans$/);
        await page.locator('#plans-retry').click(); await page.waitForSelector('.plan-card'); assert.equal(calls, 2);
    } finally { await context.close(); }
});

test('empty catalog remains a distinct state with no fallback cards', async () => {
    const {page, context} = await pageFor({getPlans: route => route.fulfill({json: []})});
    try { await page.waitForSelector('#plans-status[data-state=empty]'); assert.equal(await page.locator('.plan-card').count(), 0); }
    finally { await context.close(); }
});

test('language change ignores a stale catalog response', async () => {
    let release;
    const {page, context} = await pageFor({getPlans: async route => {
        if (route.request().headers()['accept-language'] === 'es-PE') { await new Promise(resolve => { release = resolve; }); return route.fulfill({json: [{...catalog[0], name: 'Old response'}]}); }
        return route.fulfill({json: [{...catalog[0], name: 'Current response'}]});
    }});
    try {
        await page.waitForFunction(() => document.querySelector('#plans-status').dataset.state === 'loading');
        await language(page, 'en'); await page.waitForSelector('.plan-card');
        release(); await page.waitForLoadState('networkidle');
        assert.equal(await page.locator('.plan-card h3').innerText(), 'Current response');
    } finally { release?.(); await context.close(); }
});

test('contact validation is accessible and does not issue a request', async () => {
    const {page, context, requests} = await pageFor();
    try {
        await page.locator('#contact-form button[type=submit]').click();
        assert.equal(await page.locator('#fullName').getAttribute('aria-invalid'), 'true');
        assert.equal(await page.locator('#form-status').getAttribute('role'), 'alert');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'fullName');
        assert.equal(requests.filter(request => request.method === 'POST').length, 0);
        await fill(page); await page.locator('#email').fill('invalid'); await page.locator('#contact-form button').click();
        assert.match(await page.locator('#email-error').innerText(), /correo válido/);
    } finally { await context.close(); }
});
test('pending form survives language changes blocks duplicates and clears only after valid 201', async () => {
    let release;
    const {page, context, requests} = await pageFor({post: async route => {
        await new Promise(resolve => { release = resolve; });
        return route.fulfill({status: 201, json: {id: 123, ...route.request().postDataJSON(), submittedAt: '2026-11-30T12:00:00Z'}});
    }});
    try {
        await fill(page); await page.locator('#contact-form button').click();
        await page.waitForSelector('#form-status[data-state=sending]');
        assert.equal(await page.locator('#contact-form button').isDisabled(), true);
        assert.equal(await page.locator('#fullName').getAttribute('readonly'), '');
        await language(page, 'en'); assert.equal(await page.locator('#fullName').inputValue(), 'Demo Person');
        assert.match(await page.locator('#form-status').innerText(), /Sending/);
        await page.locator('#contact-form').evaluate(form => form.requestSubmit());
        assert.equal(requests.filter(request => request.method === 'POST').length, 1);
        release(); await page.waitForSelector('#form-status[data-state=success]');
        assert.match(await page.locator('#form-status').innerText(), /received/);
        assert.equal(await page.locator('#fullName').inputValue(), '');
        assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['molinex-language']);
    } finally { release?.(); await context.close(); }
});

for (const invalid of [{id: '123'}, {id: 123}, {id: 123, fullName: 'Demo', companyName: 'Mill', email: 'person@example.test', message: 'Test', submittedAt: 'invalid'}]) test(`contact rejects incomplete 201 ${JSON.stringify(invalid)}`, async () => {
    const {page, context} = await pageFor({post: route => route.fulfill({status: 201, json: invalid})});
    try {
        await fill(page); await page.locator('#contact-form button').click(); await page.waitForSelector('#form-status[data-state=error]');
        assert.equal(await page.locator('#fullName').inputValue(), 'Demo Person');
        assert.equal(await page.locator('#contact-form button').isDisabled(), false);
    } finally { await context.close(); }
});

for (const kind of ['validation', 'server', 'network', 'timeout']) test(`contact ${kind} failure keeps entered data without automatic POST retry`, async () => {
    const {page, context, requests} = await pageFor({post: async route => {
        if (kind === 'network') return route.abort();
        if (kind === 'timeout') { await new Promise(resolve => setTimeout(resolve, 12500)); try { return await route.fulfill({status: 500, json: {title: 'Late'}}); } catch { return; } }
        return route.fulfill({status: kind === 'validation' ? 400 : 503, json: {detail: 'Demonstration failure.'}});
    }});
    try {
        await fill(page); await page.locator('#contact-form button').click(); await page.waitForSelector('#form-status[data-state=error]', {timeout: 20000});
        assert.equal(await page.locator('#message').inputValue(), 'Please share plan information.');
        assert.equal(requests.filter(request => request.method === 'POST').length, 1);
        if (kind === 'timeout') assert.match(await page.locator('#form-status').innerText(), /tiempo de espera/);
    } finally { await context.close(); }
});

test('both video players load only by keyboard activation use privacy domain and keep fallback links', async () => {
    const {page, context} = await pageFor();
    try {
        assert.equal(await page.locator('iframe').count(), 0);
        for (const kind of ['product', 'team']) {
            const section = page.locator(`[data-video=${kind}]`), button = section.locator('button');
            await button.focus(); await button.press('Enter');
            const frame = section.locator('iframe'); await frame.waitFor();
            assert.match(await frame.getAttribute('src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
            assert.doesNotMatch(await frame.getAttribute('src'), /autoplay/);
            assert.ok(await frame.getAttribute('title')); assert.equal(await frame.getAttribute('loading'), 'lazy');
            assert.notEqual(await frame.getAttribute('allowfullscreen'), null);
            assert.match(await section.locator('.video-link').getAttribute('href'), /^https:\/\/www\.youtube\.com\/watch\?v=/);
        }
        await language(page, 'en'); assert.match(await page.locator('[data-video=team] iframe').getAttribute('title'), /Vanguard/);
    } finally { await context.close(); }
});
test('keyboard skip navigation menu Escape and footer anchors remain operable', async () => {
    const {page, context} = await pageFor({width: 360});
    try {
        await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
        await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content');
        const toggle = page.locator('.menu-toggle'); await toggle.focus(); await toggle.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        await toggle.press('Escape'); assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        await page.locator('.site-footer a[href="#about-team"]').click(); assert.match(page.url(), /#about-team$/);
    } finally { await context.close(); }
});
