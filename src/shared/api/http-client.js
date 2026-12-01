import {config} from '../../config/runtime-config.js';

export class PublicApiError extends Error {
    constructor(kind, detail = '', status = 0) {
        super(kind);
        this.kind = kind;
        this.detail = detail;
        this.status = status;
    }
}

export async function requestJson(url, {method = 'GET', body, language = 'es', fetchImpl = globalThis.fetch, timeoutMs = config.timeoutMs} = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetchImpl(url, {
            method, signal: controller.signal, credentials: 'omit',
            headers: {Accept: 'application/json', 'Accept-Language': language === 'en' ? 'en-US' : 'es-PE',
                ...(body === undefined ? {} : {'Content-Type': 'application/json'})},
            ...(body === undefined ? {} : {body: JSON.stringify(body)}),
        });
        let data;
        try { data = await response.json(); } catch { throw new PublicApiError(response.ok ? 'unexpected' : 'server', '', response.status); }
        if (!response.ok) {
            const kind = [400, 422].includes(response.status) ? 'validation' : 'server';
            const detail = typeof data?.detail === 'string' ? data.detail : typeof data?.title === 'string' ? data.title : '';
            throw new PublicApiError(kind, detail, response.status);
        }
        return {status: response.status, data};
    } catch (failure) {
        if (failure instanceof PublicApiError) throw failure;
        throw new PublicApiError(controller.signal.aborted ? 'timeout' : 'network');
    } finally { clearTimeout(timer); }
}
