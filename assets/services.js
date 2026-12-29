const grid = document.querySelector('.services-grid');
const mobile = matchMedia('(max-width: 900px)');
const articles = [...grid.querySelectorAll('article')];
const gallery = document.createElement('div');
gallery.className = 'services-photo';
grid.append(gallery);

let selected = 0;
let scrollTimer;
let interacted = false;

const photos = articles.map(article => article.querySelector('template').content.querySelector('img'));

function preview(index) {
    if (mobile.matches) return;
    const photo = photos[index];
    const show = () => {
        if (mobile.matches || photo.parentNode !== gallery) return;
        for (const image of gallery.children) {
            image.classList.toggle('visible', image === photo);
        }
    };
    if (photo.parentNode !== gallery) gallery.append(photo);
    for (const image of gallery.children) image.onload = null;
    if (photo.naturalWidth) show();
    else photo.onload = show;
}

function inlinePhoto(index) {
    if (mobile.matches && index >= 0) {
        articles[index].querySelector('template').after(photos[index]);
    }
}

function expand(index) {
    inlinePhoto(index);
    articles.forEach((article, i) => {
        article.querySelector('button').setAttribute('aria-expanded', String(i === index));
        article.querySelector('.service-details').inert = i !== index;
    });
}

articles.forEach((article, index) => {
    const title = article.querySelector('h2');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-controls', article.querySelector('.service-details').id);
    button.append(...title.childNodes);
    title.append(button);

    button.addEventListener('pointerenter', (event) => {
        if (!mobile.matches && event.pointerType === 'mouse') preview(index);
    });
    button.addEventListener('pointerleave', () => preview(selected));
    button.addEventListener('click', () => {
        clearTimeout(scrollTimer);
        interacted = true;
        const opening = button.getAttribute('aria-expanded') !== 'true';
        selected = index;
        expand(opening ? index : -1);
        preview(index);

        if (mobile.matches && opening) {
            const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
            scrollTimer = setTimeout(() => button.scrollIntoView({ block: 'start' }), delay);
        }
    });
});

function initialView() {
    clearTimeout(scrollTimer);
    if (!interacted) expand(mobile.matches ? -1 : selected);
    else inlinePhoto(articles.findIndex(article => !article.querySelector('.service-details').inert));
    preview(selected);
}

initialView();
grid.classList.add('interactive');
mobile.addEventListener('change', initialView);
