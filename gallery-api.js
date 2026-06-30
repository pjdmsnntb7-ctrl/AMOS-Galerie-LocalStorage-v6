(function () {
    'use strict';

    const STORAGE_KEY = 'amos_gallery_local_v4';
    const TOKEN_KEY = 'amos_admin_token';
    // Lokální vývoj je výchozí: funguje rovnou přes VS Code Go Live bez backendu.
    // Až bude API připravené, otevřete web s parametrem ?backend (nebo nastavte
    // tuto hodnotu napevno na false).
    const DEMO_MODE = !new URLSearchParams(location.search).has('backend');

    const EMPTY_STORE = { version: 4, items: [] };

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function getDemoItems() {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(EMPTY_STORE));
            return [];
        }
        const parsed = JSON.parse(stored);
        const items = Array.isArray(parsed) ? parsed : parsed.items;
        return (items || []).map(item => ({
            ...item,
            active: item.active !== false,
            ...(item.type === 'album' ? { photos: item.photos || [] } : {})
        }));
    }

    function saveDemoItems(items) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 4, items }));
        } catch (error) {
            if (error.name === 'QuotaExceededError') {
                throw new Error('Místní úložiště je plné. Smažte část testovacích fotografií nebo použijte méně snímků.');
            }
            throw error;
        }
    }

    function fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Soubor se nepodařilo načíst.'));
            reader.readAsDataURL(file);
        });
    }

    function uniqueId(name) {
        const slug = name.toLocaleLowerCase('cs').normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') || 'polozka';
        return `${slug}-${Date.now().toString(36)}`;
    }

    async function request(path, options = {}) {
        const headers = new Headers(options.headers || {});
        const token = sessionStorage.getItem(TOKEN_KEY);
        if (token) headers.set('Authorization', `Bearer ${token}`);
        if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');

        const response = await fetch(`/api${path}`, {
            credentials: 'same-origin',
            ...options,
            headers
        });

        if (!response.ok) {
            let message = 'Požadavek se nepodařilo dokončit.';
            try {
                const payload = await response.json();
                message = payload.message || payload.error || message;
            } catch (_) { /* Server nevrátil JSON. */ }
            throw new Error(message);
        }
        if (response.status === 204) return null;
        return response.json();
    }

    async function getTree() {
        if (DEMO_MODE) return getDemoItems();
        const payload = await request('/gallery/tree');
        return Array.isArray(payload) ? payload : payload.items;
    }

    async function login(password) {
        if (DEMO_MODE) {
            if (password !== 'admin_Amos2026') throw new Error('Nesprávné heslo administrátora.');
            sessionStorage.setItem(TOKEN_KEY, 'demo-session');
            return;
        }
        const payload = await request('/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
        if (payload.token) sessionStorage.setItem(TOKEN_KEY, payload.token);
    }

    async function logout() {
        if (!DEMO_MODE) {
            try { await request('/admin/logout', { method: 'POST' }); } catch (_) { /* Lokální relace se ukončí vždy. */ }
        }
        sessionStorage.removeItem(TOKEN_KEY);
    }

    async function createItem({ parentId, name, type, tileFile, active = true }) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const item = {
                id: uniqueId(name), parentId, name, type, active,
                tileImg: await fileToDataUrl(tileFile),
                ...(type === 'album' ? { photos: [] } : {})
            };
            items.push(item);
            saveDemoItems(items);
            return clone(item);
        }
        const body = new FormData();
        body.append('parentId', parentId);
        body.append('name', name);
        body.append('type', type);
        body.append('active', String(active));
        body.append('tile', tileFile);
        const payload = await request('/gallery/items', { method: 'POST', body });
        return payload.item || payload;
    }

    async function updateItem(id, { name, tileFile, active = true }) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const item = items.find(entry => entry.id === id);
            if (!item) throw new Error('Položka již neexistuje.');
            item.name = name;
            item.active = active;
            if (tileFile) item.tileImg = await fileToDataUrl(tileFile);
            saveDemoItems(items);
            return clone(item);
        }
        const body = new FormData();
        body.append('name', name);
        body.append('active', String(active));
        if (tileFile) body.append('tile', tileFile);
        const payload = await request(`/gallery/items/${encodeURIComponent(id)}`, { method: 'PATCH', body });
        return payload.item || payload;
    }

    async function deleteItem(id) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const ids = new Set([id]);
            let changed = true;
            while (changed) {
                changed = false;
                items.forEach(item => {
                    if (ids.has(item.parentId) && !ids.has(item.id)) {
                        ids.add(item.id);
                        changed = true;
                    }
                });
            }
            saveDemoItems(items.filter(item => !ids.has(item.id)));
            return;
        }
        return request(`/gallery/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    async function addPhoto(albumId, file, caption) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const album = items.find(item => item.id === albumId && item.type === 'album');
            if (!album) throw new Error('Album již neexistuje.');
            album.photos ||= [];
            const photo = { id: uniqueId('foto'), img: await fileToDataUrl(file), desc: caption || '' };
            album.photos.push(photo);
            saveDemoItems(items);
            return clone(photo);
        }
        const body = new FormData();
        body.append('image', file);
        body.append('caption', caption || '');
        const payload = await request(`/gallery/albums/${encodeURIComponent(albumId)}/photos`, { method: 'POST', body });
        return payload.photo || payload;
    }

    async function updatePhoto(albumId, photoId, { caption, file }) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const album = items.find(item => item.id === albumId && item.type === 'album');
            const photo = album?.photos?.find(entry => entry.id === photoId);
            if (!photo) throw new Error('Fotografie již neexistuje.');
            photo.desc = caption || '';
            if (file) photo.img = await fileToDataUrl(file);
            saveDemoItems(items);
            return clone(photo);
        }
        const body = new FormData();
        body.append('caption', caption || '');
        if (file) body.append('image', file);
        const payload = await request(`/gallery/albums/${encodeURIComponent(albumId)}/photos/${encodeURIComponent(photoId)}`, { method: 'PATCH', body });
        return payload.photo || payload;
    }

    async function deletePhoto(albumId, photoId) {
        if (DEMO_MODE) {
            const items = getDemoItems();
            const album = items.find(item => item.id === albumId && item.type === 'album');
            if (!album) throw new Error('Album již neexistuje.');
            album.photos = (album.photos || []).filter(photo => photo.id !== photoId);
            saveDemoItems(items);
            return;
        }
        return request(`/gallery/albums/${encodeURIComponent(albumId)}/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' });
    }

    window.GalleryAPI = {
        demoMode: DEMO_MODE,
        getTree, login, logout, createItem, updateItem, deleteItem,
        addPhoto, updatePhoto, deletePhoto
    };
}());
