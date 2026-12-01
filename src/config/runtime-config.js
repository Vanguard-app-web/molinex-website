export const config = Object.freeze({
    appBaseUrl: 'https://red-sand-0da76971e.1.azurestaticapps.net',
    backendBaseUrl: 'https://molinex-backend-appweb-vanguard-bkeyccezegcbc4ga.canadacentral-01.azurewebsites.net',
    publicPaths: {plans: '/api/v1/commercial/plans', contact: '/api/v1/commercial-inquiries'},
    proxyPaths: {plans: '/api/public/plans', contact: '/api/public/inquiries'},
    videos: {product: '2xwqsVhfKFI', team: 'TSdG_-Hh3wQ'},
    timeoutMs: 12000,
});

export function appLink(page, plan) {
    const routes = {plans: '/plans', signIn: '/sign-in', purchase: '/purchase'};
    if (!routes[page]) throw new Error('Unknown public application route.');
    const url = new URL(routes[page], config.appBaseUrl);
    if (page === 'purchase') {
        if (typeof plan !== 'string' || !plan.trim()) throw new Error('A plan identifier is required.');
        url.searchParams.set('plan', plan);
    }
    return url.href;
}

export function publicEndpoint(name, hostname = globalThis.location?.hostname) {
    if (!config.publicPaths[name]) throw new Error('Unknown public API endpoint.');
    return ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)
        ? config.proxyPaths[name] : config.backendBaseUrl + config.publicPaths[name];
}
