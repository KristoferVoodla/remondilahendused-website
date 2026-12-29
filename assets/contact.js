const contactForm = document.querySelector('#contact-form');

if (contactForm) {
    const fields = contactForm.querySelector('fieldset');
    const submit = contactForm.querySelector('button[type="submit"]');
    const status = document.querySelector('#contact-status');
    const endpoint = new URL('/api/contact.php', window.location.href);
    let token = null;
    let busy = false;
    let sitekey = null;

    const challenge = () => new Promise((resolve, reject) => {
        const container = document.createElement('div');
        document.body.append(container);
        let widget;
        let script;
        let done = false;
        const finish = (value) => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            if (value) {
                resolve(value);
            } else {
                if (!window.turnstile) script?.remove();
                const error = new Error('Turvakontroll ei õnnestunud. Proovi uuesti või kirjuta info@remondilahendused.ee.');
                error.status = 422;
                reject(error);
            }
            if (widget != null) window.turnstile.remove(widget);
            container.remove();
        };
        const timer = window.setTimeout(() => finish(), 20000);
        const render = () => {
            if (done) return;
            try {
                widget = window.turnstile.render(container, {
                    sitekey,
                    action: 'contact',
                    retry: 'never',
                    callback: finish,
                    'error-callback': () => {
                        finish();
                        return true;
                    },
                });
            } catch {
                finish();
            }
        };
        if (window.turnstile) return render();
        script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.onload = render;
        script.onerror = () => finish();
        document.head.append(script);
    });

    const showStatus = (message, error = false) => {
        status.textContent = message;
        status.classList.toggle('is-error', error);
    };

    const request = async (options = {}) => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 20000);

        try {
            const response = await fetch(endpoint, {
                credentials: 'same-origin',
                cache: 'no-store',
                ...options,
                signal: controller.signal,
            });

            if (!response.headers.get('content-type')?.includes('application/json')) {
                throw new Error(
                    'Vormi saatmine pole hetkel saadaval. Palun kirjuta meile e-postiga.',
                );
            }

            const data = await response.json();

            if (!response.ok) {
                const error = new Error(data.message || 'Saatmine ei õnnestunud. Proovi hiljem.');
                error.status = response.status;
                throw error;
            }

            return data;
        } finally {
            window.clearTimeout(timeout);
        }
    };

    const prepare = async () => {
        token = null;
        submit.disabled = true;
        const data = await request();

        if (typeof data.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)) {
            throw new Error('Vormi ettevalmistamine ei õnnestunud. Palun värskenda lehte.');
        }

        token = data.token;
        sitekey = data.sitekey;
        fields.disabled = false;
        submit.disabled = false;
        submit.textContent = 'Saada päring';
    };

    contactForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (busy || !token || !contactForm.reportValidity()) return;

        const payload = Object.fromEntries(new FormData(contactForm));
        payload.token = token;
        busy = true;
        submit.disabled = true;
        submit.textContent = 'Saadan…';
        contactForm.setAttribute('aria-busy', 'true');
        showStatus('Saadan sinu päringut…');

        try {
            if (sitekey) payload.turnstile = await challenge();
            const data = await request({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            contactForm.reset();
            token = null;
            submit.textContent = 'Päring vastu võetud';
            showStatus(data.message);
        } catch (error) {
            const uncertain = !error.status;
            showStatus(
                uncertain
                    ? 'Saatmise kinnitust ei saadud. Ära saada kohe uuesti; kontrolli ühendust või võta meiega ühendust e-postiga. Sinu tekst jäi vormi alles.'
                    : error.message,
                true,
            );

            if (error.status === 403 || error.status === 503) {
                try {
                    await prepare();
                } catch {
                    token = null;
                }
            }

            submit.textContent = 'Saada päring';
            submit.disabled = !token || uncertain;
        } finally {
            busy = false;
            contactForm.removeAttribute('aria-busy');
        }
    });

    if (window.location.protocol === 'https:' || window.location.protocol === 'http:') {
        prepare().catch((error) => {
            submit.textContent = 'Saatmine pole hetkel avatud';
            showStatus(error.message, true);
        });
    } else {
        showStatus('Vormi saatmine pole hetkel saadaval. Palun kirjuta meile e-postiga.');
    }
}
