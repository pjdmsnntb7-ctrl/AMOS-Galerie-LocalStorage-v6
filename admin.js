'use strict';

const adminState = {
    items: [],
    currentItemId: null,
    rootTileFile: null,
    editTileFile: null,
    childTileFile: null,
    newAlbumPhotos: [],
    albumUploadQueue: []
};

const el = id => document.getElementById(id);

const views = {
    home: el('admin-home-view'),
    structure: el('admin-structure-view'),
    editor: el('admin-editor-view')
};

function setView(name) {
    Object.entries(views).forEach(([key, node]) => node.classList.toggle('active', key === name));
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showError(id, message = '') {
    const node = el(id);
    node.textContent = message;
    node.classList.toggle('hidden', !message);
}

function toast(message) {
    const node = el('admin-toast');
    node.textContent = message;
    node.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.add('hidden'), 2800);
}

async function withBusy(button, task) {
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Ukládám…';
    try { return await task(); }
    finally {
        button.disabled = false;
        button.textContent = original;
    }
}

async function loadItems() {
    adminState.items = await GalleryAPI.getTree();
}

function getItem(id) {
    return adminState.items.find(item => item.id === id);
}

function getChildren(parentId) {
    return adminState.items.filter(item => item.parentId === parentId);
}

function getAncestors(item) {
    const result = [];
    let current = item;
    while (current && current.parentId !== 'root') {
        current = getItem(current.parentId);
        if (current) result.unshift(current);
    }
    return result;
}

function getLevel(item) {
    return getAncestors(item).length + 1;
}

function previewFile(file, image, status) {
    if (!file?.type.startsWith('image/')) return false;
    image.src = URL.createObjectURL(file);
    image.classList.remove('hidden');
    if (status) status.textContent = file.name;
    return true;
}

function bindDropZone(zoneId, inputId, onFiles) {
    const zone = el(zoneId);
    const input = el(inputId);
    input.addEventListener('change', () => onFiles([...input.files]));
    ['dragenter', 'dragover'].forEach(type => zone.addEventListener(type, event => {
        event.preventDefault();
        zone.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach(type => zone.addEventListener(type, event => {
        event.preventDefault();
        zone.classList.remove('dragover');
    }));
    zone.addEventListener('drop', event => onFiles([...event.dataTransfer.files]));
}

el('admin-login-form').addEventListener('submit', async event => {
    event.preventDefault();
    showError('login-error');
    const button = event.submitter;
    try {
        await withBusy(button, async () => {
            await GalleryAPI.login(el('admin-password-input').value);
            await loadItems();
        });
        el('admin-auth-page').classList.add('hidden');
        el('admin-dashboard-page').classList.remove('hidden');
        setView('home');
    } catch (error) {
        showError('login-error', error.message);
    }
});

el('admin-logout-btn').addEventListener('click', async () => {
    await GalleryAPI.logout();
    el('admin-password-input').value = '';
    el('admin-dashboard-page').classList.add('hidden');
    el('admin-auth-page').classList.remove('hidden');
});

el('admin-home-btn').addEventListener('click', () => setView('home'));
el('open-structure-btn').addEventListener('click', openStructure);
document.querySelector('[data-admin-back="home"]').addEventListener('click', () => setView('home'));

async function openStructure() {
    try {
        await loadItems();
        renderRootItems();
        setView('structure');
    } catch (error) {
        toast(error.message);
    }
}

bindDropZone('root-tile-zone', 'root-tile-input', files => {
    const file = files[0];
    if (previewFile(file, el('root-tile-preview'), el('root-tile-status'))) adminState.rootTileFile = file;
});

el('root-create-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = event.submitter;
    showError('root-create-error');
    const name = el('root-item-name').value.trim();
    if (!name || !adminState.rootTileFile) {
        showError('root-create-error', 'Vyplňte název a nahrajte obrázek hlavní dlaždice.');
        return;
    }
    try {
        await withBusy(submitButton, () => GalleryAPI.createItem({
            parentId: 'root', name, type: 'category', tileFile: adminState.rootTileFile,
            active: !el('root-item-inactive').checked
        }));
        form.reset();
        adminState.rootTileFile = null;
        el('root-tile-preview').classList.add('hidden');
        el('root-tile-status').textContent = 'Nahrát obrázek dlaždice';
        await loadItems();
        toast('Hlavní kategorie byla vytvořena.');
    } catch (error) {
        showError('root-create-error', error.message);
    }
});

function renderRootItems() {
    const roots = getChildren('root');
    const grid = el('root-items-grid');
    grid.replaceChildren();
    el('root-empty-state').classList.toggle('hidden', roots.length > 0);
    roots.forEach(item => grid.appendChild(createItemCard(item)));
}

function createItemCard(item) {
    const card = document.createElement('article');
    card.className = 'admin-item-card';

    const image = document.createElement('img');
    image.className = 'admin-item-image';
    image.src = item.tileImg;
    image.alt = '';

    const body = document.createElement('div');
    body.className = 'admin-item-body';
    const level = getLevel(item);
    const count = item.type === 'album' ? (item.photos || []).length : getChildren(item.id).length;
    body.innerHTML = `<div class="item-meta"><span class="item-level">Úroveň ${level}</span><span class="status-badge ${item.active === false ? 'inactive' : 'active'}">${item.active === false ? 'Neaktivní' : 'Aktivní'}</span></div><h3></h3><p>${item.type === 'album' ? `${count} fotografií` : `${count} podřízených dlaždic`}</p>`;
    body.querySelector('h3').textContent = item.name;

    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn-primary';
    edit.textContent = 'Upravit';
    edit.addEventListener('click', () => openEditor(item.id));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn-danger';
    remove.textContent = 'Smazat';
    remove.addEventListener('click', () => removeItem(item));
    actions.append(edit, remove);
    card.append(image, body, actions);
    return card;
}

async function removeItem(item) {
    const nested = item.type !== 'album' && getChildren(item.id).length > 0;
    const warning = nested
        ? `Opravdu chcete smazat „${item.name}“ včetně všech vnořených dlaždic a fotografií?`
        : `Opravdu chcete smazat „${item.name}“?`;
    if (!window.confirm(warning)) return;
    try {
        await GalleryAPI.deleteItem(item.id);
        await loadItems();
        if (views.structure.classList.contains('active')) renderRootItems();
        if (views.editor.classList.contains('active')) renderEditor();
        toast('Položka byla smazána.');
    } catch (error) {
        toast(error.message);
    }
}

async function openEditor(id) {
    adminState.currentItemId = id;
    closeChildForm();
    try {
        await loadItems();
        renderEditor();
        setView('editor');
    } catch (error) {
        toast(error.message);
    }
}

function renderEditor() {
    const item = getItem(adminState.currentItemId);
    if (!item) {
        openStructure();
        return;
    }
    const level = getLevel(item);
    adminState.editTileFile = null;
    el('edit-item-name').value = item.name;
    el('edit-item-inactive').checked = item.active === false;
    el('edit-tile-input').value = '';
    el('edit-tile-preview').src = item.tileImg;
    showError('edit-item-error');

    const heading = el('editor-heading');
    heading.replaceChildren();
    const eyebrow = document.createElement('span');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = `Úroveň ${level}${item.type === 'album' ? ' · Fotoalbum' : ' · Kategorie'}`;
    const title = document.createElement('h1');
    title.textContent = item.name;
    const description = document.createElement('p');
    description.textContent = level === 1
        ? 'Upravte hlavní dlaždici nebo spravujte její druhou úroveň.'
        : level === 2
            ? 'Upravte dlaždici nebo přidejte fotoalba třetí úrovně.'
            : 'Upravte album, jeho fotografie a popisky.';
    heading.append(eyebrow, title, description);
    renderBreadcrumbs(item);

    const isAlbum = item.type === 'album' || level === 3;
    el('children-manager').classList.toggle('hidden', isAlbum);
    el('photos-manager').classList.toggle('hidden', !isAlbum);
    if (isAlbum) renderAlbumPhotos(item);
    else renderChildren(item, level);
}

function renderBreadcrumbs(item) {
    const nav = el('editor-breadcrumbs');
    nav.replaceChildren();
    const structure = document.createElement('button');
    structure.type = 'button';
    structure.textContent = 'Struktura';
    structure.addEventListener('click', openStructure);
    nav.appendChild(structure);
    [...getAncestors(item), item].forEach(node => {
        const separator = document.createElement('span');
        separator.textContent = '/';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = node.name;
        button.disabled = node.id === item.id;
        if (!button.disabled) button.addEventListener('click', () => openEditor(node.id));
        nav.append(separator, button);
    });
}

el('editor-back-btn').addEventListener('click', () => {
    const item = getItem(adminState.currentItemId);
    if (!item || item.parentId === 'root') openStructure();
    else openEditor(item.parentId);
});

bindDropZone('edit-tile-zone', 'edit-tile-input', files => {
    const file = files[0];
    if (previewFile(file, el('edit-tile-preview'))) adminState.editTileFile = file;
});

el('edit-item-form').addEventListener('submit', async event => {
    event.preventDefault();
    const item = getItem(adminState.currentItemId);
    const name = el('edit-item-name').value.trim();
    if (!name) return showError('edit-item-error', 'Název nesmí být prázdný.');
    showError('edit-item-error');
    try {
        await withBusy(event.submitter, () => GalleryAPI.updateItem(item.id, {
            name,
            tileFile: adminState.editTileFile,
            active: !el('edit-item-inactive').checked
        }));
        await loadItems();
        renderEditor();
        toast('Změny byly uloženy.');
    } catch (error) {
        showError('edit-item-error', error.message);
    }
});

function renderChildren(item, level) {
    el('children-level-label').textContent = `Úroveň ${level + 1}`;
    el('children-title').textContent = level === 1 ? 'Dlaždice druhé úrovně' : 'Fotoalba třetí úrovně';
    el('toggle-child-form-btn').textContent = level === 1 ? '＋ Přidat dlaždici' : '＋ Přidat fotoalbum';
    el('new-album-photos').classList.toggle('hidden', level !== 2);
    el('children-empty-state').textContent = level === 1
        ? 'V této kategorii zatím nejsou žádné dlaždice druhé úrovně.'
        : 'V této kategorii zatím nejsou žádná fotoalba.';

    const children = getChildren(item.id);
    const grid = el('children-grid');
    grid.replaceChildren();
    el('children-empty-state').classList.toggle('hidden', children.length > 0);
    children.forEach(child => grid.appendChild(createItemCard(child)));
}

el('toggle-child-form-btn').addEventListener('click', () => {
    el('child-create-form').classList.toggle('hidden');
    if (!el('child-create-form').classList.contains('hidden')) el('child-item-name').focus();
});
el('cancel-child-form-btn').addEventListener('click', closeChildForm);

function closeChildForm() {
    el('child-create-form').classList.add('hidden');
    el('child-create-form').reset();
    adminState.childTileFile = null;
    adminState.newAlbumPhotos = [];
    el('child-tile-preview').classList.add('hidden');
    el('child-tile-status').textContent = 'Nahrát obrázek';
    el('new-photos-list').replaceChildren();
    showError('child-create-error');
}

bindDropZone('child-tile-zone', 'child-tile-input', files => {
    const file = files[0];
    if (previewFile(file, el('child-tile-preview'), el('child-tile-status'))) adminState.childTileFile = file;
});
bindDropZone('new-photos-zone', 'new-photos-input', files => addFilesToQueue(files, 'newAlbumPhotos', 'new-photos-list'));

function loadImageFile(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const url = URL.createObjectURL(file);
        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error(`Fotografii „${file.name}“ se nepodařilo načíst.`));
        };
        image.src = url;
    });
}

function canvasToBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Fotografii se nepodařilo zkomprimovat.')), 'image/jpeg', quality);
    });
}

async function compressAlbumPhoto(file) {
    const image = await loadImageFile(file);
    const maxLongSide = 1920;
    const targetBytes = 350 * 1024;
    const maximumBytes = 500 * 1024;
    const sourceLongSide = Math.max(image.naturalWidth, image.naturalHeight);
    let scale = Math.min(1, maxLongSide / sourceLongSide);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });

    function drawAtScale(nextScale) {
        scale = nextScale;
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
    }

    drawAtScale(scale);
    let low = 0.5;
    let high = 0.92;
    let bestBlob = null;

    for (let attempt = 0; attempt < 7; attempt += 1) {
        const quality = (low + high) / 2;
        const blob = await canvasToBlob(canvas, quality);
        if (blob.size <= targetBytes) {
            bestBlob = blob;
            low = quality;
        } else {
            high = quality;
        }
    }

    let result = bestBlob || await canvasToBlob(canvas, 0.5);
    while (result.size > maximumBytes && Math.max(canvas.width, canvas.height) > 1100) {
        drawAtScale(scale * 0.84);
        result = await canvasToBlob(canvas, 0.58);
    }

    const originalAlreadyOptimal = file.size <= maximumBytes
        && sourceLongSide <= maxLongSide
        && file.size <= result.size
        && file.type === 'image/jpeg';
    if (originalAlreadyOptimal) return file;

    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'fotografie';
    return new File([result], `${cleanName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
}

async function addFilesToQueue(files, stateKey, listId) {
    const imageFiles = files.filter(file => file.type.startsWith('image/'));
    if (!imageFiles.length) return;
    toast(imageFiles.length === 1 ? 'Komprimuji fotografii…' : `Komprimuji ${imageFiles.length} fotografií…`);

    for (const originalFile of imageFiles) {
        try {
            const file = await compressAlbumPhoto(originalFile);
            adminState[stateKey].push({
                id: `${Date.now()}-${Math.random()}`,
                file,
                caption: '',
                url: URL.createObjectURL(file),
                originalBytes: originalFile.size
            });
            renderPhotoQueue(stateKey, listId);
        } catch (error) {
            toast(error.message);
        }
    }
    toast('Fotografie jsou připravené k uložení.');
}

function renderPhotoQueue(stateKey, listId) {
    const container = el(listId);
    container.replaceChildren();
    adminState[stateKey].forEach(entry => {
        const row = document.createElement('div');
        row.className = 'photo-edit-row queued';
        const image = document.createElement('img');
        image.src = entry.url;
        image.alt = '';
        const input = document.createElement('textarea');
        input.rows = 2;
        input.placeholder = 'Napište popisek fotografie…';
        input.value = entry.caption;
        input.addEventListener('input', () => { entry.caption = input.value; });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-icon-danger';
        remove.textContent = '×';
        remove.setAttribute('aria-label', 'Odebrat fotografii z výběru');
        remove.addEventListener('click', () => {
            adminState[stateKey] = adminState[stateKey].filter(item => item.id !== entry.id);
            renderPhotoQueue(stateKey, listId);
        });
        row.append(image, input, remove);
        container.appendChild(row);
    });
}

el('child-create-form').addEventListener('submit', async event => {
    event.preventDefault();
    const parent = getItem(adminState.currentItemId);
    const parentLevel = getLevel(parent);
    const name = el('child-item-name').value.trim();
    if (!name || !adminState.childTileFile) {
        return showError('child-create-error', 'Vyplňte název a nahrajte obrázek dlaždice.');
    }
    showError('child-create-error');
    try {
        await withBusy(event.submitter, async () => {
            const type = parentLevel === 2 ? 'album' : 'category';
            const created = await GalleryAPI.createItem({
                parentId: parent.id, name, type, tileFile: adminState.childTileFile,
                active: !el('child-item-inactive').checked
            });
            if (type === 'album') {
                for (const photo of adminState.newAlbumPhotos) {
                    await GalleryAPI.addPhoto(created.id, photo.file, photo.caption.trim());
                }
            }
        });
        closeChildForm();
        await loadItems();
        renderEditor();
        toast(parentLevel === 2 ? 'Fotoalbum bylo vytvořeno.' : 'Dlaždice byla vytvořena.');
    } catch (error) {
        showError('child-create-error', error.message);
    }
});

function ensurePhotoIds(album) {
    return (album.photos || []).map((photo, index) => ({ ...photo, id: photo.id || `legacy-${index}` }));
}

function renderAlbumPhotos(album) {
    const photos = ensurePhotoIds(album);
    const container = el('album-photos-list');
    container.replaceChildren();
    el('photos-empty-state').classList.toggle('hidden', photos.length > 0);

    photos.forEach(photo => {
        const card = document.createElement('article');
        card.className = 'photo-manager-card';
        const image = document.createElement('img');
        image.src = photo.img;
        image.alt = photo.desc || 'Fotografie bez popisku';
        const content = document.createElement('div');
        content.className = 'photo-manager-content';
        const caption = document.createElement('textarea');
        caption.rows = 3;
        caption.value = photo.desc || '';
        caption.placeholder = 'Napište popisek fotografie…';
        const replaceId = `replace-${album.id}-${photo.id}`.replace(/[^a-zA-Z0-9_-]/g, '-');
        const replaceInput = document.createElement('input');
        replaceInput.type = 'file';
        replaceInput.accept = 'image/*';
        replaceInput.id = replaceId;
        replaceInput.className = 'visually-hidden';
        const replaceLabel = document.createElement('label');
        replaceLabel.className = 'text-action';
        replaceLabel.htmlFor = replaceId;
        replaceLabel.textContent = 'Vyměnit fotografii';
        const actions = document.createElement('div');
        actions.className = 'photo-actions';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'btn-primary';
        save.textContent = 'Uložit popisek';
        save.addEventListener('click', async () => {
            try {
                await withBusy(save, async () => {
                    const replacement = replaceInput.files[0]
                        ? await compressAlbumPhoto(replaceInput.files[0])
                        : null;
                    await GalleryAPI.updatePhoto(album.id, photo.id, {
                        caption: caption.value.trim(),
                        file: replacement
                    });
                });
                await loadItems();
                renderEditor();
                toast('Fotografie byla upravena.');
            } catch (error) { toast(error.message); }
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-danger';
        remove.textContent = 'Smazat';
        remove.addEventListener('click', () => removePhoto(album, photo));
        replaceInput.addEventListener('change', () => {
            if (replaceInput.files[0]) {
                image.src = URL.createObjectURL(replaceInput.files[0]);
                save.textContent = 'Uložit fotografii';
            }
        });
        actions.append(save, remove);
        content.append(caption, replaceInput, replaceLabel, actions);
        card.append(image, content);
        container.appendChild(card);
    });
}

async function removePhoto(album, photo) {
    if (!window.confirm('Opravdu chcete tuto fotografii smazat?')) return;
    try {
        await GalleryAPI.deletePhoto(album.id, photo.id);
        await loadItems();
        renderEditor();
        toast('Fotografie byla smazána.');
    } catch (error) { toast(error.message); }
}

el('album-photo-input').addEventListener('change', async event => {
    adminState.albumUploadQueue = [];
    await addFilesToQueue([...event.target.files], 'albumUploadQueue', 'album-upload-list');
    el('album-upload-queue').classList.toggle('hidden', adminState.albumUploadQueue.length === 0);
    event.target.value = '';
});

el('cancel-album-upload-btn').addEventListener('click', clearAlbumQueue);
function clearAlbumQueue() {
    adminState.albumUploadQueue = [];
    el('album-upload-list').replaceChildren();
    el('album-upload-queue').classList.add('hidden');
}

el('save-album-upload-btn').addEventListener('click', async event => {
    const album = getItem(adminState.currentItemId);
    try {
        await withBusy(event.currentTarget, async () => {
            for (const photo of adminState.albumUploadQueue) {
                await GalleryAPI.addPhoto(album.id, photo.file, photo.caption.trim());
            }
        });
        clearAlbumQueue();
        await loadItems();
        renderEditor();
        toast('Fotografie byly přidány.');
    } catch (error) { toast(error.message); }
});
