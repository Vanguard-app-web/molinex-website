import {config} from '../../config/runtime-config.js';

export function embedUrl(id) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('Invalid approved video identifier.');
    return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
}

export function initMedia({t}) {
    const instances = [...document.querySelectorAll('[data-video]')].map(section => {
        const kind = section.dataset.video, id = config.videos[kind];
        const frame = section.querySelector('.video-frame'), button = section.querySelector('.video-play');
        const watch = section.querySelector('.video-link'), status = section.querySelector('.video-status');
        let iframe, timeout;
        watch.href = `https://www.youtube.com/watch?v=${id}`;
        button.addEventListener('click', () => {
            if (iframe) return;
            iframe = document.createElement('iframe');
            iframe.src = embedUrl(id); iframe.title = t(`videos.${kind}Title`); iframe.loading = 'lazy';
            iframe.allow = 'encrypted-media; picture-in-picture; fullscreen'; iframe.allowFullscreen = true;
            iframe.referrerPolicy = 'strict-origin-when-cross-origin';
            button.hidden = true; frame.querySelector('img').hidden = true;
            status.dataset.state = 'loading'; status.textContent = t('videos.loading');
            iframe.addEventListener('load', () => { clearTimeout(timeout); status.dataset.state = 'ready'; status.textContent = t('videos.fallback'); });
            iframe.addEventListener('error', () => { clearTimeout(timeout); status.dataset.state = 'error'; status.textContent = t('videos.unavailable'); });
            timeout = setTimeout(() => { status.dataset.state = 'error'; status.textContent = t('videos.unavailable'); }, 15000);
            frame.append(iframe); iframe.focus();
        });
        return {kind, button, watch, status, get iframe() { return iframe; }};
    });
    return () => instances.forEach(instance => {
        instance.button.textContent = t('videos.play'); instance.watch.textContent = t('videos.watch');
        instance.button.setAttribute('aria-label', t(`videos.${instance.kind}Title`));
        if (instance.iframe) instance.iframe.title = t(`videos.${instance.kind}Title`);
        const state = instance.status.dataset.state;
        instance.status.textContent = t(state === 'loading' ? 'videos.loading' : state === 'error' ? 'videos.unavailable' : 'videos.fallback');
    });
}
