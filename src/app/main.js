import {appLink} from '../config/runtime-config.js';
import {initI18n} from '../i18n/i18n.js';
import {initNavigation} from '../features/navigation/navigation.js';

async function start() {
    const i18n = await initI18n();
    initNavigation();
    document.querySelectorAll('[data-app-page]').forEach(link => { link.href = appLink(link.dataset.appPage); });
    i18n.setLanguage(i18n.getLanguage());
    document.documentElement.dataset.ready = 'true';
}

start().catch(() => {
    const notice = document.querySelector('#startup-error');
    notice.hidden = false;
});
