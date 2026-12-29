const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../assets/contact.js'), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function scenario(submission) {
    const fields = { disabled: true };
    const submit = { disabled: true, textContent: '' };
    const status = { textContent: '', classList: { toggle() {} } };
    const form = {
        resetCalled: false,
        querySelector: (selector) => (selector === 'fieldset' ? fields : submit),
        addEventListener(name, callback) {
            this[name] = callback;
        },
        reportValidity: () => true,
        setAttribute() {},
        removeAttribute() {},
        reset() {
            this.resetCalled = true;
        },
    };
    const payload = new Map([
        ['name', 'Jüri Õun'],
        ['email', 'customer@example.invalid'],
        ['phone', ''],
        ['location', 'Viljandimaa'],
        ['message', 'Töösoov'],
        ['website', ''],
    ]);
    const reply = (code, data) => ({
        ok: code === 200,
        status: code,
        headers: { get: () => 'application/json; charset=utf-8' },
        json: async () => data,
    });
    let posted = null;

    vm.runInNewContext(source, {
        URL,
        AbortController,
        FormData: class {
            constructor() {
                return payload;
            }
        },
        window: {
            turnstile: {
                render(container, options) {
                    if (submission === 'blocked') options['error-callback']();
                    else options.callback('verified');
                    return 1;
                },
                remove() {},
            },
            location: {
                href: 'https://example.invalid/kontakt.html',
                protocol: 'https:',
            },
            setTimeout: () => 1,
            clearTimeout() {},
        },
        document: {
            querySelector: (selector) => (selector === '#contact-form' ? form : status),
            createElement: () => ({ remove() {} }),
            body: { append() {} },
        },
        fetch: async (url, options) => {
            assert.equal(url.pathname, '/api/contact.php');
            if (options.method !== 'POST') return reply(200, {
                token: 'a'.repeat(64),
                sitekey: submission === 'invalid' ? null : 'public',
            });
            posted = JSON.parse(options.body);
            if (submission === 'network') throw new TypeError('Offline');
            return submission === 'invalid'
                ? reply(422, { message: 'Kontrolli välju.' })
                : reply(200, { message: 'Päring vastu võetud.' });
        },
    });

    await tick();
    assert.equal(fields.disabled, false);
    await form.submit({ preventDefault() {} });
    if (submission === 'blocked') {
        assert.equal(posted, null);
        assert.equal(form.resetCalled, false);
        assert.equal(submit.disabled, false);
        assert.match(status.textContent, /info@remondilahendused.ee/);
        return;
    }
    if (submission === 'success') assert.equal(posted.turnstile, 'verified');
    assert.equal(posted.name, 'Jüri Õun');
    assert.equal(posted.token.length, 64);

    if (submission === 'success') {
        assert(form.resetCalled);
        assert.equal(submit.disabled, true);
        assert.equal(status.textContent, 'Päring vastu võetud.');
    } else {
        assert.equal(form.resetCalled, false, 'Failed submission erased the message');
        assert.equal(submit.disabled, submission === 'network');
        assert(status.textContent.length > 0);
    }
}

(async () => {
    await scenario('success');
    await scenario('blocked');
    await scenario('invalid');
    await scenario('network');
    console.log(
        'OK: form activation, payload, successful reset, validation retry and uncertain delivery.',
    );
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
