import {publicEndpoint} from '../../config/runtime-config.js';
import {PublicApiError, requestJson} from '../../shared/api/http-client.js';

export function validateContact(input) {
    const errors = {};
    for (const key of ['fullName', 'companyName', 'message']) {
        if (typeof input[key] !== 'string' || !input[key].trim()) errors[key] = 'required';
        else if (input[key].trim().length > 2048) errors[key] = 'tooLong';
    }
    if (typeof input.email !== 'string' || !input.email.trim()) errors.email = 'required';
    else if (input.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) errors.email = 'emailError';
    return errors;
}

export function isCreatedInquiry(result) {
    const data = result?.data;
    return result?.status === 201 && Number.isSafeInteger(data?.id) && data.id > 0 &&
        ['fullName', 'companyName', 'email', 'message'].every(key => typeof data[key] === 'string' && data[key].trim()) &&
        typeof data.submittedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(data.submittedAt) && Number.isFinite(Date.parse(data.submittedAt));
}

export function createContactController({send = requestJson, endpoint = publicEndpoint('contact'), onChange = () => {}} = {}) {
    const state = {phase: 'idle', errors: {}, failure: null};
    async function submit(input, language) {
        if (state.phase === 'sending') return false;
        state.errors = validateContact(input);
        state.failure = null;
        if (Object.keys(state.errors).length) { state.phase = 'invalid'; onChange(state); return false; }
        state.phase = 'sending'; onChange(state);
        const body = Object.fromEntries(['fullName', 'companyName', 'email', 'message'].map(key => [key, input[key].trim()]));
        try {
            const result = await send(endpoint, {method: 'POST', body, language});
            if (!isCreatedInquiry(result)) throw new PublicApiError('unexpected');
            state.phase = 'success';
            return true;
        } catch (failure) {
            state.phase = 'error';
            state.failure = failure instanceof PublicApiError ? failure : new PublicApiError('network');
            return false;
        } finally { onChange(state); }
    }
    return {state, submit};
}

export function initContact({form, t, getLanguage}) {
    const fields = ['fullName', 'companyName', 'email', 'message'];
    const status = form.querySelector('#form-status');
    const controller = createContactController({onChange: render});
    function render() {
        const state = controller.state;
        form.setAttribute('aria-busy', String(state.phase === 'sending'));
        form.querySelector('button[type="submit"]').disabled = state.phase === 'sending';
        for (const field of fields) {
            const input = form.elements.namedItem(field), message = form.querySelector(`#${field}-error`);
            const code = state.errors[field];
            input.setAttribute('aria-invalid', String(Boolean(code)));
            input.readOnly = state.phase === 'sending';
            message.textContent = code ? t(`contact.${code}`) : '';
            message.hidden = !code;
        }
        status.dataset.state = state.phase;
        status.setAttribute('role', ['invalid', 'error'].includes(state.phase) ? 'alert' : 'status');
        status.textContent = state.phase === 'error'
            ? `${t(`errors.${state.failure.kind}`)}${state.failure.detail ? ` ${state.failure.detail}` : ''}`
            : t(`contact.${state.phase}`);
    }
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const input = Object.fromEntries(fields.map(key => [key, form.elements.namedItem(key).value]));
        if (await controller.submit(input, getLanguage())) form.reset();
        else if (controller.state.phase === 'invalid') form.querySelector('[aria-invalid="true"]')?.focus();
    });
    render();
    form.removeAttribute('inert');
    return render;
}
