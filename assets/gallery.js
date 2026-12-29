const galleryDialog = document.querySelector('#gallery-lightbox');

if (galleryDialog && typeof galleryDialog.showModal === 'function') {
    const cards = document.querySelectorAll('[data-gallery]');
    const title = galleryDialog.querySelector('#lightbox-title');
    const image = galleryDialog.querySelector('.lightbox-image');
    const counter = galleryDialog.querySelector('.lightbox-counter');
    const previous = galleryDialog.querySelector('.lightbox-previous');
    const next = galleryDialog.querySelector('.lightbox-next');
    const close = galleryDialog.querySelector('.lightbox-close');

    let slides = [];
    let slideIndex = 0;
    let activeCard = null;

    const renderSlide = () => {
        const slide = slides[slideIndex];
        image.src = slide.getAttribute('src');
        image.alt = slide.alt;
        image.hidden = false;

        counter.textContent = `${slideIndex + 1} / ${slides.length}`;
        previous.disabled = slides.length < 2;
        next.disabled = slides.length < 2;
    };

    const moveSlide = (direction) => {
        if (slides.length < 2) return;
        slideIndex = (slideIndex + direction + slides.length) % slides.length;
        renderSlide();
    };

    image.addEventListener('load', () => {
        if (window.matchMedia('(max-width: 900px) and (prefers-reduced-motion: no-preference)').matches) {
            image.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        }
    });

    let startTouch = null;
    image.addEventListener('touchstart', (event) => {
        startTouch = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    image.addEventListener('touchcancel', () => {
        startTouch = null;
    });
    image.addEventListener('touchend', (event) => {
        const start = startTouch;
        startTouch = null;
        if (!start || event.touches.length || window.visualViewport?.scale > 1) return;
        const end = event.changedTouches[0];
        const dx = end.clientX - start.clientX;
        const dy = end.clientY - start.clientY;
        if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            moveSlide(dx < 0 ? 1 : -1);
        }
    }, { passive: true });

    cards.forEach((card) => {
        card.addEventListener('click', () => {
            activeCard = card;
            const template = document.getElementById(card.dataset.gallery);
            slides = template.content.querySelectorAll('img');
            slideIndex = 0;
            title.textContent = card.dataset.title;
            renderSlide();
            galleryDialog.showModal();
            document.documentElement.classList.add('gallery-open');
        });
    });

    previous.addEventListener('click', () => moveSlide(-1));
    next.addEventListener('click', () => moveSlide(1));
    close.addEventListener('click', () => galleryDialog.close());

    galleryDialog.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            moveSlide(event.key === 'ArrowLeft' ? -1 : 1);
        }
    });

    galleryDialog.addEventListener('click', (event) => {
        if (event.target === galleryDialog) {
            const bounds = galleryDialog.getBoundingClientRect();
            const outside =
                event.clientX < bounds.left ||
                event.clientX > bounds.right ||
                event.clientY < bounds.top ||
                event.clientY > bounds.bottom;

            if (outside) galleryDialog.close();
        }
    });

    galleryDialog.addEventListener('close', () => {
        document.documentElement.classList.remove('gallery-open');
        activeCard?.focus({ preventScroll: true });
    });
}
