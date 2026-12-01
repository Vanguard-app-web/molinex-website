import {appLink} from '../config/runtime-config.js';
import {initI18n} from '../i18n/i18n.js';
import {initNavigation} from '../features/navigation/navigation.js';
import {initPlans} from '../features/plans/plans.js';
import {initContact} from '../features/contact/contact.js';
import {initMedia} from '../features/media/media.js';

async function start() {
    const i18n = await initI18n();
    initNavigation();
    document.querySelectorAll('[data-app-page]').forEach(link => { link.href = appLink(link.dataset.appPage); });
    const plans = initPlans({container: document.querySelector('#plan-catalog'), status: document.querySelector('#plans-status'), retry: document.querySelector('#plans-retry'), ...i18n});
    const renderContact = initContact({form: document.querySelector('#contact-form'), ...i18n});
    const renderMedia = initMedia(i18n);
    i18n.onChange(() => { plans.load(); renderContact(); renderMedia(); });
    i18n.setLanguage(i18n.getLanguage());
    document.documentElement.dataset.ready = 'true';
}

start().catch(() => {
    const notice = document.querySelector('#startup-error');
    notice.hidden = false;
});
