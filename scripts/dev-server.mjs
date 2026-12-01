import http from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve, extname, sep} from 'node:path';
import {config} from '../src/config/runtime-config.js';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const proxyRoutes = Object.freeze({
    [config.proxyPaths.plans]: {method: 'GET', path: config.publicPaths.plans},
    [config.proxyPaths.contact]: {method: 'POST', path: config.publicPaths.contact},
});
const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon'};

export function createDevServer({upstreamFetch = globalThis.fetch} = {}) {
    return http.createServer(async (request, response) => {
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        response.setHeader('Cache-Control', 'no-store');
        try {
            const url = new URL(request.url, 'http://127.0.0.1');
            const route = proxyRoutes[url.pathname];
            if (route) {
                if (request.method !== route.method || url.search) { response.writeHead(405); return response.end('Method or query not allowed.'); }
                if (request.headers.origin && ![`http://127.0.0.1:${request.socket.localPort}`, `http://localhost:${request.socket.localPort}`].includes(request.headers.origin)) {
                    response.writeHead(403); return response.end('Origin not allowed.');
                }
                let body;
                if (request.method === 'POST') {
                    if (!(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) { response.writeHead(415); return response.end('JSON required.'); }
                    const chunks = []; let length = 0;
                    for await (const chunk of request) {
                        length += chunk.length;
                        if (length > 32768) { response.writeHead(413); response.end('Request too large.'); return; }
                        chunks.push(chunk);
                    }
                    body = Buffer.concat(chunks);
                }
                try {
                    const upstream = await upstreamFetch(config.backendBaseUrl + route.path, {
                        method: route.method, redirect: 'error', signal: AbortSignal.timeout(12000),
                        headers: {Accept: 'application/json', 'Accept-Language': String(request.headers['accept-language'] || 'es-PE').slice(0, 128),
                            ...(body ? {'Content-Type': 'application/json'} : {})}, ...(body ? {body} : {}),
                    });
                    const chunks = []; let size = 0;
                    for await (const chunk of upstream.body || []) {
                        size += chunk.length;
                        if (size > 1048576) throw new Error('Upstream response too large.');
                        chunks.push(Buffer.from(chunk));
                    }
                    const bytes = Buffer.concat(chunks);
                    response.writeHead(upstream.status, {'Content-Type': upstream.headers.get('content-type') || 'application/json'});
                    return response.end(bytes);
                } catch (failure) {
                    const timeout = failure.name === 'TimeoutError' || failure.name === 'AbortError';
                    response.writeHead(timeout ? 504 : 502, {'Content-Type': 'application/problem+json'});
                    return response.end(JSON.stringify({status: timeout ? 504 : 502, title: 'Public API unavailable', detail: 'The local development proxy could not reach the public backend.'}));
                }
            }
            if (url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method)) { response.writeHead(404); return response.end('Not found.'); }
            let pathname;
            try { pathname = decodeURIComponent(url.pathname); } catch { response.writeHead(400); return response.end('Invalid path.'); }
            const parts = pathname.split('/');
            if (parts.some(part => part.startsWith('.') || ['node_modules', 'graphify-out', 'scripts', 'tests'].includes(part))) { response.writeHead(404); return response.end('Not found.'); }
            const file = await realpath(resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname)));
            if (!file.startsWith(resolve(root) + sep)) { response.writeHead(403); return response.end('Forbidden.'); }
            const bytes = await readFile(file);
            response.writeHead(200, {'Content-Type': types[extname(file)] || 'application/octet-stream'});
            response.end(request.method === 'HEAD' ? undefined : bytes);
        } catch { if (!response.headersSent) response.writeHead(404); response.end('Not found.'); }
    });
}

export async function startServer({port = 5500, fallback = true} = {}) {
    let selected = Number(port);
    for (let attempt = 0; attempt < (fallback ? 20 : 1); attempt++, selected++) {
        const server = createDevServer();
        try {
            await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(selected, '127.0.0.1', resolveListen); });
            return {server, url: `http://127.0.0.1:${server.address().port}`};
        } catch (error) { server.close(); if (error.code !== 'EADDRINUSE') throw error; }
    }
    throw new Error('No available local port.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const {server, url} = await startServer({port: process.env.PORT || 5500});
    console.log(`Molinex Applications Web landing: ${url} (PID ${process.pid})`);
    console.log('Public API proxy enabled. Stop with Ctrl+C.');
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
