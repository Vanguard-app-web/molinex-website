import {embedUrl} from '../../src/features/media/media.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCatalog, formatPrice, catalogText} from '../../src/features/plans/plans.js';
import {appLink, config, publicEndpoint} from '../../src/config/runtime-config.js';
import {requestJson, PublicApiError} from '../../src/shared/api/http-client.js';
import {createDevServer} from '../../scripts/dev-server.mjs';

import {createContactController, validateContact, isCreatedInquiry} from '../../src/features/contact/contact.js';

const input = {fullName: 'Demo Person', companyName: 'Demo Mill', email: 'person@example.test', message: 'Please share plan information.'};
const created = {status: 201, data: {id: 12, ...input, submittedAt: '2026-11-30T12:00:00Z'}};
const plans = JSON.parse(await readFile(new URL('../../docs/evidence/plans.json', import.meta.url), 'utf8'));

test('application links use verified Vue routes and preserve the selected plan', () => {
    assert.equal(new URL(appLink('plans')).pathname, '/plans');
    assert.equal(new URL(appLink('signIn')).pathname, '/sign-in');
    const link = new URL(appLink('purchase', 'BASIC & TEAM'));
    assert.equal(link.origin, config.appBaseUrl); assert.equal(link.pathname, '/purchase');
    assert.equal(link.searchParams.get('plan'), 'BASIC & TEAM');
    assert.deepEqual([...link.searchParams.keys()], ['plan']);
    assert.throws(() => appLink('unknown')); assert.throws(() => appLink('purchase', ''));
});

test('local API access uses fixed proxy endpoints and public hosting uses the authorized backend', () => {
    assert.equal(publicEndpoint('plans', '127.0.0.1'), '/api/public/plans');
    assert.equal(publicEndpoint('contact', 'localhost'), '/api/public/inquiries');
    assert.equal(publicEndpoint('plans', 'example.test'), config.backendBaseUrl + '/api/v1/commercial/plans');
    assert.throws(() => publicEndpoint('private'));
});

test('HTTP transport reads ProblemDetails without leaking authorization or browser credentials', async () => {
    let options;
    await assert.rejects(requestJson('https://example.test', {method: 'POST', body: input, language: 'en', fetchImpl: async (url, init) => {
        options = init; return new Response(JSON.stringify({detail: 'Please review the email.'}), {status: 422});
    }}), error => error.kind === 'validation' && error.detail === 'Please review the email.');
    assert.equal(options.credentials, 'omit'); assert.equal(options.headers['Accept-Language'], 'en-US');
    assert.equal(options.headers.Authorization, undefined);
});

test('HTTP transport separates network timeout server and invalid JSON responses', async () => {
    await assert.rejects(requestJson('test', {fetchImpl: async () => { throw new TypeError('offline'); }}), error => error.kind === 'network');
    await assert.rejects(requestJson('test', {timeoutMs: 5, fetchImpl: async (url, {signal}) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))}), error => error.kind === 'timeout');
    await assert.rejects(requestJson('test', {fetchImpl: async () => new Response('unexpected html', {status: 200})}), error => error.kind === 'unexpected');
    await assert.rejects(requestJson('test', {fetchImpl: async () => new Response(JSON.stringify({title: 'Unavailable'}), {status: 500})}), error => error.kind === 'server');
});

test('catalog preserves included and excluded benefits from the published contract', () => {
    assert.deepEqual(validateCatalog(plans).map(plan => plan.id), ['BASIC', 'PROFESSIONAL', 'ENTERPRISE']);
    assert.equal(plans[0].featureAvailability.find(feature => feature.code === 'REPORTS').included, false);
    assert.equal(plans[2].featureAvailability.find(feature => feature.code === 'REPORTS').included, true);
    assert.deepEqual(validateCatalog([]), []);
});

test('invalid amounts currencies shapes and duplicate plans cannot become a silent fallback catalog', () => {
    for (const data of [null, {}, [plans[0], plans[0]], [{...plans[0], amount: ''}], [{...plans[0], amount: -1}],
        [{...plans[0], amount: 'bad'}], [{...plans[0], currency: 'bad-currency'}], [{...plans[0], featureAvailability: [{code: 'X', label: 'X', included: 'yes'}]}]]) {
        assert.throws(() => validateCatalog(data), PublicApiError);
    }
});

test('prices respect API amount currency and billing period in both languages', () => {
    const en = formatPrice(plans[0], 'en', key => key === 'billing.MONTHLY' ? 'month' : key);
    const es = formatPrice(plans[0], 'es', key => key === 'billing.MONTHLY' ? 'mes' : key);
    assert.match(en, /99\.00.*month/); assert.match(es, /99\.00.*mes/);
    assert.match(formatPrice({...plans[0], amount: '12.5', currency: 'USD', billingPeriod: 'YEARLY'}, 'en', () => 'year'), /12\.50.*year/);
});

test('known catalog text is localized without changing live amounts flags or unknown labels', async () => {
    const en = JSON.parse(await readFile(new URL('../../src/i18n/locales/en.json', import.meta.url), 'utf8'));
    const t = (key, fallback) => en[key] ?? fallback;
    assert.equal(catalogText('Básico', t), 'Basic');
    assert.equal(catalogText('New API benefit', t), 'New API benefit');
    assert.equal(plans[0].amount, 99);
    assert.equal(plans[0].featureAvailability.find(feature => feature.code === 'REPORTS').included, false);
});

test('contact requires the four real fields and applies the local backend text limits', () => {
    assert.deepEqual(validateContact(input), {});
    assert.deepEqual(Object.keys(validateContact({})).sort(), ['companyName', 'email', 'fullName', 'message']);
    assert.equal(validateContact({...input, fullName: '   '}).fullName, 'required');
    assert.equal(validateContact({...input, message: 'a'.repeat(2049)}).message, 'tooLong');
    assert.equal(validateContact({...input, email: 'invalid'}).email, 'emailError');
    assert.deepEqual(validateContact({...input, message: 'a'.repeat(2048)}), {});
});
test('only 201 with a numeric positive safe id and complete resource confirms creation', () => {
    assert.equal(isCreatedInquiry(created), true);
    for (const result of [{...created, status: 200}, {...created, data: {...created.data, id: '12'}}, {...created, data: {...created.data, id: 0}},
        {...created, data: {...created.data, id: Number.MAX_SAFE_INTEGER + 1}}, {...created, data: {...created.data, submittedAt: 'invalid'}}, {status: 201, data: {id: 12}}]) {
        assert.equal(isCreatedInquiry(result), false);
    }
});

test('contact sends only contract fields and confirms after the server responds', async () => {
    let request;
    const contact = createContactController({send: async (url, options) => { request = options; return created; }});
    assert.equal(await contact.submit({...input, phoneNumber: 'ignored', millSize: 'ignored'}, 'en'), true);
    assert.deepEqual(request.body, input); assert.equal(request.method, 'POST'); assert.equal(request.language, 'en');
    assert.equal(contact.state.phase, 'success');
});
test('duplicate pending contact submissions are blocked without restarting the request', async () => {
    let release, calls = 0;
    const contact = createContactController({send: () => { calls++; return new Promise(resolve => { release = resolve; }); }});
    const first = contact.submit(input, 'es');
    assert.equal(contact.state.phase, 'sending'); assert.equal(await contact.submit(input, 'en'), false);
    assert.equal(calls, 1); release(created); assert.equal(await first, true);
});
test('invalid contact data never reaches the transport', async () => {
    let calls = 0; const contact = createContactController({send: async () => { calls++; return created; }});
    assert.equal(await contact.submit({...input, email: ''}, 'es'), false);
    assert.equal(calls, 0); assert.equal(contact.state.phase, 'invalid');
});
test('validation server network timeout and malformed responses preserve inputs and never auto retry', async () => {
    for (const kind of ['validation', 'server', 'network', 'timeout', 'unexpected']) {
        let calls = 0; const copy = {...input};
        const contact = createContactController({send: async () => { calls++; if (kind === 'unexpected') return {status: 201, data: {id: 2}}; throw new PublicApiError(kind, 'Test detail'); }});
        assert.equal(await contact.submit(copy, 'es'), false);
        assert.equal(contact.state.phase, 'error'); assert.equal(contact.state.failure.kind, kind);
        assert.equal(calls, 1); assert.deepEqual(copy, input);
    }
});

test('videos accept only configured identifiers and have no autoplay query', () => {
    for (const id of Object.values(config.videos)) {
        const url = new URL(embedUrl(id)); assert.equal(url.hostname, 'www.youtube-nocookie.com');
        assert.equal(url.searchParams.has('autoplay'), false);
    }
    assert.throws(() => embedUrl('https://evil.test'));
});

async function withServer(upstreamFetch, run) {
    const server = createDevServer({upstreamFetch});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try { await run(`http://127.0.0.1:${server.address().port}`); }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('development proxy has a fixed destination and preserves method body status and ProblemDetails', async () => {
    let call;
    await withServer(async (url, options) => {
        call = {url, options};
        return new Response(JSON.stringify({detail: 'Rejected'}), {
            status: 422,
            headers: {'content-type': 'application/problem+json'},
        });
    }, async base => {
        const response = await fetch(base + '/api/public/inquiries', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(input),
        });
        assert.equal(response.status, 422);
        assert.equal((await response.json()).detail, 'Rejected');
        assert.equal(call.url, config.backendBaseUrl + '/api/v1/commercial-inquiries');
        assert.equal(call.options.method, 'POST');
        assert.deepEqual(JSON.parse(call.options.body.toString()), input);
        assert.equal(call.options.redirect, 'error');
    });
});

test('development proxy rejects unknown paths target queries methods foreign origins and oversized bodies', async () => {
    let calls = 0;
    await withServer(async () => { calls++; return new Response('[]'); }, async base => {
        for (const [path, options, expected] of [
            ['/api/private', {}, 404],
            ['/api/public/plans?target=https://evil.test', {}, 405],
            ['/api/public/plans', {method: 'POST'}, 405],
            ['/api/public/inquiries', {method: 'POST', headers: {'content-type': 'text/plain'}, body: '{}'}, 415],
            ['/api/public/inquiries', {method: 'POST', headers: {'content-type': 'application/json', Origin: 'https://evil.test'}, body: '{}'}, 403],
            ['/api/public/inquiries', {method: 'POST', headers: {'content-type': 'application/json'}, body: 'a'.repeat(32769)}, 413],
        ]) assert.equal((await fetch(base + path, options)).status, expected, path);
        assert.equal(calls, 0);
    });
});

test('development server hides private generated and source tooling paths', async () => {
    await withServer(async () => { throw new Error('Unexpected upstream call'); }, async base => {
        assert.equal((await fetch(base + '/')).status, 200);
        for (const path of [
            '/.git/config',
            '/.env.local',
            '/node_modules/playwright/package.json',
            '/scripts/dev-server.mjs',
            '/graphify-out/index.html',
        ]) assert.equal((await fetch(base + path)).status, 404);
    });
});

test('English and Spanish message keys match and cover static page references', async () => {
    const en = JSON.parse(await readFile(new URL('../../src/i18n/locales/en.json', import.meta.url), 'utf8'));
    const es = JSON.parse(await readFile(new URL('../../src/i18n/locales/es.json', import.meta.url), 'utf8'));
    assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort());
    const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
    for (const match of html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) {
        assert.ok(en[match[1]] && es[match[1]], match[1]);
    }
});
