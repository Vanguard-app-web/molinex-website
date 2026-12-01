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
