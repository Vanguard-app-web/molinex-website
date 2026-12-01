// Read-only production verification. This script never issues a POST.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {config} from '../src/config/runtime-config.js';
import {validateCatalog} from '../src/features/plans/plans.js';
import {root} from './dev-server.mjs';

const local = new URL(process.env.LANDING_URL || 'http://127.0.0.1:5500');
assert.ok(['127.0.0.1', 'localhost'].includes(local.hostname));
const checks = [];

async function check(name, run) {
    try {
        const evidence = await run();
        checks.push({name, passed: true, evidence});
        console.log(`PASS ${name}`);
    } catch (error) {
        checks.push({name, passed: false, error: error.message});
        console.log(`FAIL ${name}: ${error.message}`);
    }
}

async function get(url, headers = {}) {
    const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(25000),
        redirect: 'error',
    });
    assert.equal(response.status, 200);
    return {response, data: await response.json()};
}

await check('published OpenAPI canonical contact and numeric resource id', async () => {
    const {data} = await get(config.backendBaseUrl + '/openapi/v1.json');
    assert.ok(data.paths['/api/v1/commercial-inquiries'].post.responses['201']);
    assert.equal(data.components.schemas.CommercialInquiryResource.properties.id.type, 'integer');
    assert.equal(data.components.schemas.CommercialInquiryResource.properties.id.format, 'int64');
    assert.deepEqual(
        Object.keys(data.components.schemas.CreateCommercialInquiryResource.properties).sort(),
        ['companyName', 'email', 'fullName', 'message'],
    );
    return {status: 200, idType: 'integer/int64', path: '/api/v1/commercial-inquiries'};
});

for (const language of ['es-PE', 'en-US']) {
    await check(`direct real catalog ${language}`, async () => {
        const {data} = await get(config.backendBaseUrl + config.publicPaths.plans, {'Accept-Language': language});
        validateCatalog(data);
        assert.deepEqual(data.map(plan => plan.id), ['BASIC', 'PROFESSIONAL', 'ENTERPRISE']);
        return {
            status: 200,
            plans: data.map(plan => ({
                id: plan.id,
                name: plan.name,
                amount: plan.amount,
                currency: plan.currency,
                billingPeriod: plan.billingPeriod,
            })),
        };
    });
}

await check('direct browser-origin CORS GET diagnostic', async () => {
    const {response} = await get(config.backendBaseUrl + config.publicPaths.plans, {Origin: local.origin});
    return {
        status: response.status,
        origin: local.origin,
        allowOrigin: response.headers.get('access-control-allow-origin'),
        conclusion: response.headers.has('access-control-allow-origin')
            ? 'Inspect allowed origin'
            : 'Direct browser access blocked by missing CORS allow-origin; local proxy required',
    };
});

await check('contact CORS preflight OPTIONS without creating a record', async () => {
    const response = await fetch(config.backendBaseUrl + config.publicPaths.contact, {
        method: 'OPTIONS',
        signal: AbortSignal.timeout(25000),
        headers: {
            Origin: local.origin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type,accept-language',
        },
    });
    assert.ok([200, 204].includes(response.status));
    return {
        status: response.status,
        allowOrigin: response.headers.get('access-control-allow-origin'),
        allowMethods: response.headers.get('access-control-allow-methods'),
    };
});

for (const language of ['es-PE', 'en-US']) {
    await check(`real catalog through local proxy ${language}`, async () => {
        const {data} = await get(new URL(config.proxyPaths.plans, local), {'Accept-Language': language});
        validateCatalog(data);
        assert.equal(data.length, 3);
        return {status: 200, ids: data.map(plan => plan.id)};
    });
}

await writeFile(resolve(root, 'docs/evidence/live-checks.json'), JSON.stringify({
    date: new Date().toISOString(),
    methods: ['GET', 'OPTIONS'],
    productionWrites: 0,
    checks,
    passed: checks.filter(check => check.passed).length,
    failed: checks.filter(check => !check.passed).length,
    note: 'Diagnostic CORS checks pass when the observed restriction is correctly recorded; they do not assert that direct CORS access is allowed.',
}, null, 2));

console.log(`RESULT ${checks.filter(check => check.passed).length} passed; ${checks.filter(check => !check.passed).length} failed.`);
if (checks.some(check => !check.passed)) process.exitCode = 1;
