'use strict';

const appState = {
    items: [],
    currentParentId: 'root',
    navigationHistory: [],
    currentAlbum: null,
    currentPhotoIndex: 0
};

let zoomState = { scale: 1, x: 0, y: 0, dragging: false, startX: 0, startY: 0, pinchDistance: 0 };

const elements = {
    grid: document.getElementById('dynamic-grid'),
    gridView: document.getElementById('grid-view'),
    detailView: document.getElementById('detail-view'),
    back: document.getElementById('back-btn'),
    title: document.getElementById('app-gallery-title'),
    mainImage: document.getElementById('main-display-img'),
    caption: document.getElementById('main-display-caption'),
    thumbnails: document.getElementById('thumbnails-container'),
    prev: document.getElementById('prev-photo-btn'),
    next: document.getElementById('next-photo-btn')
};

async function initApp() {
    bindNavigation();
    bindZoomAndPan();
    showGridMessage('Načítám galerii…');

    try {
        const allItems = await GalleryAPI.getTree();
        appState.items = allItems.filter(item => item.active !== false);
        renderCurrentLevel();
    } catch (error) {
        showGridMessage('Galerii se nepodařilo načíst. Zkontrolujte připojení k serveru.', true);
        console.error(error);
    }
}

function showGridMessage(message, isError = false) {
    elements.grid.replaceChildren();
    const state = document.createElement('div');
    state.className = `gallery-empty-state${isError ? ' error' : ''}`;
    state.textContent = message;
    elements.grid.appendChild(state);
}

function renderCurrentLevel() {
    elements.grid.replaceChildren();
    const items = appState.items.filter(item => item.parentId === appState.currentParentId);
    const parent = appState.items.find(item => item.id === appState.currentParentId);

    elements.title.textContent = parent?.name || 'ÁMOS Galerie';
    elements.back.classList.toggle('hidden', appState.currentParentId === 'root');

    if (!items.length) {
        showGridMessage('Tato kategorie je zatím prázdná.');
        return;
    }

    items.forEach(item => {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'country-tile-img-box';
        tile.setAttribute('aria-label', `${item.type === 'album' ? 'Otevřít album' : 'Otevřít kategorii'} ${item.name}`);

        const image = document.createElement('img');
        image.src = item.tileImg;
        image.alt = '';
        image.draggable = false;
        image.addEventListener('error', () => tile.classList.add('missing-image'));

        tile.appendChild(image);
        tile.addEventListener('click', () => openItem(item));
        elements.grid.appendChild(tile);
    });
}

function openItem(item) {
    appState.navigationHistory.push(appState.currentParentId);
    if (item.type === 'album') {
        openAlbum(item);
        return;
    }
    appState.currentParentId = item.id;
    renderCurrentLevel();
}

function openAlbum(album) {
    appState.currentAlbum = album;
    appState.currentPhotoIndex = 0;
    elements.title.textContent = album.name;
    elements.back.classList.remove('hidden');
    elements.gridView.classList.remove('active');
    elements.detailView.classList.add('active');
    renderAlbum();
}

function renderAlbum() {
    const photos = appState.currentAlbum?.photos || [];
    const hasPhotos = photos.length > 0;
    elements.mainImage.classList.toggle('hidden', !hasPhotos);
    elements.prev.classList.toggle('hidden', photos.length < 2);
    elements.next.classList.toggle('hidden', photos.length < 2);

    if (!hasPhotos) {
        elements.caption.textContent = 'V tomto albu zatím nejsou žádné fotografie.';
        elements.thumbnails.replaceChildren();
        return;
    }
    renderThumbnails();
    updateMainPhoto();
}

function updateMainPhoto() {
    const photo = appState.currentAlbum?.photos?.[appState.currentPhotoIndex];
    if (!photo) return;
    resetZoom();
    elements.mainImage.classList.add('fade-effect');
    elements.mainImage.src = photo.img;
    elements.mainImage.alt = photo.desc || `Fotografie ${appState.currentPhotoIndex + 1}`;
    elements.caption.textContent = photo.desc || 'Bez popisku';
    requestAnimationFrame(() => elements.mainImage.classList.remove('fade-effect'));

    [...elements.thumbnails.children].forEach((thumb, index) => {
        const active = index === appState.currentPhotoIndex;
        thumb.classList.toggle('active', active);
        thumb.setAttribute('aria-current', active ? 'true' : 'false');
        if (active) thumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    });
}

function renderThumbnails() {
    elements.thumbnails.replaceChildren();
    appState.currentAlbum.photos.forEach((photo, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `thumb-item${index === 0 ? ' active' : ''}`;
        button.setAttribute('aria-label', `Zobrazit fotografii ${index + 1}`);
        const image = document.createElement('img');
        image.src = photo.img;
        image.alt = '';
        image.draggable = false;
        button.appendChild(image);
        button.addEventListener('click', () => {
            appState.currentPhotoIndex = index;
            updateMainPhoto();
        });
        elements.thumbnails.appendChild(button);
    });
}

function movePhoto(direction) {
    const count = appState.currentAlbum?.photos?.length || 0;
    if (count < 2) return;
    appState.currentPhotoIndex = (appState.currentPhotoIndex + direction + count) % count;
    updateMainPhoto();
}

function bindNavigation() {
    elements.back.addEventListener('click', () => {
        if (elements.detailView.classList.contains('active')) {
            elements.detailView.classList.remove('active');
            elements.gridView.classList.add('active');
            appState.currentAlbum = null;
        }
        appState.currentParentId = appState.navigationHistory.pop() || 'root';
        renderCurrentLevel();
    });
    elements.prev.addEventListener('click', () => movePhoto(-1));
    elements.next.addEventListener('click', () => movePhoto(1));
    document.addEventListener('keydown', event => {
        if (!elements.detailView.classList.contains('active')) return;
        if (event.key === 'ArrowLeft') movePhoto(-1);
        if (event.key === 'ArrowRight') movePhoto(1);
    });
}

function bindZoomAndPan() {
    const wrapper = document.querySelector('.main-photo-wrapper');
    wrapper.addEventListener('wheel', event => {
        event.preventDefault();
        zoomState.scale = Math.max(1, Math.min(4, zoomState.scale + (event.deltaY < 0 ? 0.15 : -0.15)));
        if (zoomState.scale === 1) zoomState.x = zoomState.y = 0;
        applyTransform();
    }, { passive: false });

    wrapper.addEventListener('pointerdown', event => {
        if (zoomState.scale <= 1 || event.pointerType === 'touch') return;
        zoomState.dragging = true;
        zoomState.startX = event.clientX - zoomState.x;
        zoomState.startY = event.clientY - zoomState.y;
        wrapper.setPointerCapture(event.pointerId);
    });
    wrapper.addEventListener('pointermove', event => {
        if (!zoomState.dragging) return;
        zoomState.x = event.clientX - zoomState.startX;
        zoomState.y = event.clientY - zoomState.startY;
        applyTransform();
    });
    wrapper.addEventListener('pointerup', () => { zoomState.dragging = false; });

    wrapper.addEventListener('touchstart', event => {
        if (event.touches.length === 1 && zoomState.scale > 1) {
            zoomState.dragging = true;
            zoomState.startX = event.touches[0].clientX - zoomState.x;
            zoomState.startY = event.touches[0].clientY - zoomState.y;
        } else if (event.touches.length === 2) {
            zoomState.dragging = false;
            zoomState.pinchDistance = touchDistance(event.touches);
        }
    }, { passive: true });
    wrapper.addEventListener('touchmove', event => {
        if (event.touches.length === 1 && zoomState.dragging) {
            event.preventDefault();
            zoomState.x = event.touches[0].clientX - zoomState.startX;
            zoomState.y = event.touches[0].clientY - zoomState.startY;
        } else if (event.touches.length === 2) {
            event.preventDefault();
            const distance = touchDistance(event.touches);
            zoomState.scale = Math.max(1, Math.min(4, zoomState.scale * distance / zoomState.pinchDistance));
            zoomState.pinchDistance = distance;
            if (zoomState.scale === 1) zoomState.x = zoomState.y = 0;
        }
        applyTransform();
    }, { passive: false });
    wrapper.addEventListener('touchend', () => { zoomState.dragging = false; });
}

function touchDistance(touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
}

function applyTransform() {
    elements.mainImage.style.transform = `translate(${zoomState.x}px, ${zoomState.y}px) scale(${zoomState.scale})`;
}

function resetZoom() {
    zoomState = { scale: 1, x: 0, y: 0, dragging: false, startX: 0, startY: 0, pinchDistance: 0 };
    applyTransform();
}

initApp();
