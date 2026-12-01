export async function initI18n() {
    const entries = await Promise.all(['es', 'en'].map(async language => {
        const response = await fetch(new URL(`./locales/${language}.json`, import.meta.url));
        if (!response.ok) throw new Error('Translations unavailable.');
        return [language, await response.json()];
    }));
    const messages = Object.fromEntries(entries);
    let language = 'es';
    try { if (localStorage.getItem('molinex-language') === 'en') language = 'en'; } catch { /* Language persistence is optional. */ }
    const listeners = new Set();
    const t = (key, fallback = key) => messages[language][key] ?? fallback;
    function setLanguage(next) {
        if (!messages[next]) return;
        language = next;
        document.documentElement.lang = next;
        document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
        document.querySelectorAll('[data-i18n-label]').forEach(node => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
        document.querySelectorAll('[data-language]').forEach(button => {
            const selected = button.dataset.language === next;
            button.setAttribute('aria-pressed', String(selected)); button.classList.toggle('active', selected);
        });
        document.title = t('meta.title');
        document.querySelector('meta[name="description"]').content = t('meta.description');
        try { localStorage.setItem('molinex-language', next); } catch { /* No personal data are persisted. */ }
        listeners.forEach(listener => listener(next));
    }
    document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => setLanguage(button.dataset.language)));
    return {t, getLanguage: () => language, setLanguage, onChange: listener => listeners.add(listener)};
}
