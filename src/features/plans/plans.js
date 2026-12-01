import {appLink, publicEndpoint} from '../../config/runtime-config.js';
import {PublicApiError, requestJson} from '../../shared/api/http-client.js';

export function validateCatalog(data) {
    if (!Array.isArray(data) || !data.every(plan => plan && typeof plan.id === 'string' && plan.id.trim() &&
        ['name', 'description', 'priceLabel', 'currency', 'billingPeriod'].every(key => typeof plan[key] === 'string' && plan[key].trim()) &&
        (typeof plan.amount === 'number' || typeof plan.amount === 'string') && String(plan.amount).trim() &&
        Number.isFinite(Number(plan.amount)) && Number(plan.amount) >= 0 && /^[A-Z]{3}$/.test(plan.currency) &&
        Array.isArray(plan.features) && plan.features.every(feature => typeof feature === 'string') &&
        Array.isArray(plan.featureAvailability) && plan.featureAvailability.every(feature => typeof feature.code === 'string' &&
            typeof feature.label === 'string' && typeof feature.included === 'boolean'))) throw new PublicApiError('unexpected');
    if (new Set(data.map(plan => plan.id)).size !== data.length) throw new PublicApiError('unexpected');
    return data;
}

export function formatPrice(plan, language, t) {
    let amount;
    try { amount = new Intl.NumberFormat(language === 'en' ? 'en-US' : 'es-PE', {style: 'currency', currency: plan.currency}).format(Number(plan.amount)); }
    catch { amount = `${plan.currency} ${plan.amount}`; }
    return `${amount} / ${t(`billing.${plan.billingPeriod}`, plan.billingPeriod)}`;
}

// Translate recognized API text without replacing the live catalog or its availability flags.
export function catalogText(value, t) { return t(`catalog.${value}`, value); }

export function initPlans({container, status, retry, t, getLanguage}) {
    let sequence = 0;
    async function load() {
        const request = ++sequence;
        container.replaceChildren();
        status.textContent = t('plans.loading'); status.dataset.state = 'loading';
        container.setAttribute('aria-busy', 'true'); retry.hidden = true;
        try {
            const {data} = await requestJson(publicEndpoint('plans'), {language: getLanguage()});
            const plans = validateCatalog(data);
            if (request !== sequence) return;
            status.dataset.state = plans.length ? 'loaded' : 'empty';
            status.textContent = plans.length ? '' : t('plans.empty');
            for (const plan of plans) {
                const card = document.createElement('article'); card.className = 'plan-card';
                const name = catalogText(plan.name, t);
                const heading = document.createElement('h3'); heading.textContent = name;
                const price = document.createElement('p'); price.className = 'plan-price'; price.textContent = formatPrice(plan, getLanguage(), t);
                const description = document.createElement('p'); description.textContent = catalogText(plan.description, t);
                const list = document.createElement('ul'); list.className = 'plan-features';
                for (const feature of plan.featureAvailability) {
                    const item = document.createElement('li'); item.className = feature.included ? 'included' : 'excluded';
                    const mark = document.createElement('span'); mark.setAttribute('aria-hidden', 'true'); mark.textContent = feature.included ? '✓ ' : '– ';
                    item.append(mark, `${catalogText(feature.label, t)} — ${t(feature.included ? 'plans.included' : 'plans.excluded')}`);
                    list.append(item);
                }
                const link = document.createElement('a'); link.className = 'button button-outline'; link.href = appLink('purchase', plan.id);
                link.textContent = `${t('plans.select')} ${name}`;
                card.append(heading, price, description, list, link); container.append(card);
            }
        } catch (failure) {
            if (request !== sequence) return;
            status.dataset.state = 'error'; status.textContent = t('plans.error'); retry.hidden = false;
        } finally { if (request === sequence) container.setAttribute('aria-busy', 'false'); }
    }
    retry.addEventListener('click', load);
    return {load};
}
