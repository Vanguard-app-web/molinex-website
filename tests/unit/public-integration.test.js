import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appLink, config, publicEndpoint} from '../../src/config/runtime-config.js';
import {requestJson, PublicApiError} from '../../src/shared/api/http-client.js';

const input = {fullName: 'Demo Person', companyName: 'Demo Mill', email: 'person@example.test', message: 'Please share plan information.'};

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
