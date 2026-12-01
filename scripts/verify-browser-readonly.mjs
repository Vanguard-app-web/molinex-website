import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {root} from './dev-server.mjs';
import {config} from '../src/config/runtime-config.js';

const url = new URL(process.env.LANDING_URL || 'http://127.0.0.1:5500');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
const browser = await chromium.launch({channel: 'msedge', headless: true});

try {
    const page = await browser.newPage();
    const logs = [];
    const blockedWrites = [];
    page.on('console', message => {
        if (message.type() === 'error') logs.push(message.text());
    });
    await page.route('**/*', route => {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
            blockedWrites.push(route.request().method());
            return route.abort();
        }
        return route.continue();
    });
    await page.goto(url.href);
    await page.waitForSelector('#plan-catalog .plan-card', {timeout: 30000});
    assert.equal(await page.locator('.plan-card').count(), 3);
    console.log('PASS real browser renders three catalog plans through local proxy');

    const direct = await page.evaluate(async endpoint => {
        try {
            const response = await fetch(endpoint, {credentials: 'omit'});
            return {readable: true, status: response.status};
        } catch {
            return {readable: false};
        }
    }, config.backendBaseUrl + config.publicPaths.plans);
    const corsMessage = logs.find(message => /CORS|Access-Control-Allow-Origin/i.test(message));
    if (!direct.readable) {
        assert.ok(corsMessage, 'A direct browser failure must be identified as CORS, not assumed.');
    }
    assert.deepEqual(blockedWrites, []);
    console.log('PASS direct browser CORS diagnostic: ' + (direct.readable ? 'allowed' : 'blocked by missing allow-origin'));
    await writeFile(resolve(root, 'docs/evidence/live-browser.json'), JSON.stringify({
        passed: 2,
        failed: 0,
        omitted: 0,
        methodsAllowed: ['GET', 'HEAD', 'OPTIONS'],
        productionWrites: 0,
        proxyCatalog: {renderedCards: 3},
        direct,
        corsMessage: corsMessage || null,
        expectedCorsConsoleDiagnostic: Boolean(corsMessage),
    }, null, 2));
} finally {
    await browser.close();
}
