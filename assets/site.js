const header = document.querySelector('header');

if (header) {
    const updateHeader = () => {
        header.classList.toggle('is-scrolled', window.scrollY > 16);
    };

    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });
    window.addEventListener('pageshow', updateHeader);
}

const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('#main-nav');
if (toggle && nav) {
    const backdrop = document.createElement('div');
    backdrop.className = 'menu-backdrop';
    backdrop.hidden = true;
    document.body.append(backdrop);
    toggle.hidden = false;
    document.documentElement.classList.add('js');
    const close = () => {
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Ava menüü');
        nav.classList.remove('open');
        backdrop.hidden = true;
    };
    backdrop.addEventListener('click', () => {
        close();
        toggle.focus({ preventScroll: true });
    });
    toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Sulge menüü' : 'Ava menüü');
        nav.classList.toggle('open', open);
        backdrop.hidden = !open;
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && nav.classList.contains('open')) {
            close();
            toggle.focus();
        }
    });
    nav.addEventListener('click', (event) => {
        if (event.target.closest('a')) close();
    });
    const closeOutside = (event) => {
        if (!nav.contains(event.target) && !toggle.contains(event.target)) close();
    };
    document.addEventListener('focusin', closeOutside);
    window.matchMedia('(max-width: 900px)').addEventListener('change', close);
    window.addEventListener('pageshow', close);
}
// Animate each content block once, shortly before it enters the viewport.
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

if (!motionPreference.matches && 'IntersectionObserver' in window) {
    const revealTargets = document.querySelectorAll(
        [
            'header .header-brand',
            'header nav',
            '.hero h1',
            '.hero p',
            '.hero .actions',
            '.page-intro > *',
            '.split > div:first-child',
            '.service',
            '.section-heading',
            '.projects > article',
            '.gallery-grid > .gallery-card',
            '.steps > article',
            'main > .section > .eyebrow',
            'main > .section > h2',
            '.contact > aside',
            '.form-panel',
            '.cta-inner > *',
            '.footer-grid > *',
            '.copyright',
        ].join(', '),
    );

    const revealObserver = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('reveal-visible');
                    revealObserver.unobserve(entry.target);
                }
            });
        },
        { threshold: 0, rootMargin: '0px 0px 100px 0px' },
    );

    revealTargets.forEach((element) => {
        const siblings = Array.from(element.parentElement.children);
        const order = Math.min(siblings.indexOf(element), 2);

        element.classList.add('reveal-target');
        element.style.setProperty('--reveal-delay', `${order * 80}ms`);
        revealObserver.observe(element);

        // Keyboard users can reach a block before the observer reveals it.
        element.addEventListener(
            'focusin',
            () => {
                element.classList.add('reveal-visible');
                revealObserver.unobserve(element);
            },
            { once: true },
        );
    });

    // Stop immediately if the visitor enables reduced motion while browsing.
    motionPreference.addEventListener('change', (event) => {
        if (event.matches) {
            revealObserver.disconnect();
            revealTargets.forEach((element) => {
                element.classList.remove('reveal-target', 'reveal-visible');
                element.style.removeProperty('--reveal-delay');
            });
        }
    });
}
