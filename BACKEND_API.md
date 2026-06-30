# Datové rozhraní ÁMOS Galerie

Frontend očekává stejné API na doméně, ze které je spuštěný. Administrační požadavky používají přihlašovací relaci nebo hlavičku `Authorization: Bearer <token>`.

## Přihlášení

- `POST /api/admin/login` – JSON `{ "password": "…" }`, odpověď `{ "token": "…" }` (token lze vynechat při cookie relaci)
- `POST /api/admin/logout`

## Struktura galerie

- `GET /api/gallery/tree` – pole položek nebo `{ "items": [...] }`
- `POST /api/gallery/items` – `multipart/form-data`: `parentId`, `name`, `type`, `tile`
- `PATCH /api/gallery/items/:id` – `multipart/form-data`: `name`, volitelně `tile`
- `DELETE /api/gallery/items/:id` – server musí smazat také všechny potomky a jejich fotografie

Položka má tvar:

```json
{
  "id": "unikatni-id",
  "parentId": "root-nebo-id-rodice",
  "name": "Název",
  "type": "category",
  "active": true,
  "tileImg": "/uploads/dlazdice.webp"
}
```

Položka 3. úrovně používá `type: "album"` a navíc pole `photos`.

## Fotografie

- `POST /api/gallery/albums/:albumId/photos` – `multipart/form-data`: `image`, `caption`
- `PATCH /api/gallery/albums/:albumId/photos/:photoId` – `multipart/form-data`: `caption`, volitelně `image`
- `DELETE /api/gallery/albums/:albumId/photos/:photoId`

Fotografie má tvar `{ "id": "…", "img": "/uploads/foto.webp", "desc": "Popisek" }`. Každá fotografie musí mít stabilní unikátní `id`.

Pole `active` je dostupné na všech úrovních. Veřejná galerie položky s `active: false` nezobrazuje, administrace je však nadále načítá a umožňuje upravit.

Projekt nyní ve výchozím stavu používá Local Storage `amos_gallery_local_v4`, takže funguje rovnou přes VS Code **Go Live** a začíná bez ukázkových dat. Fotografie alb frontend před uložením převádí na JPEG, zmenšuje na maximálně 1920 px na delší straně a dynamicky upravuje kvalitu přibližně k 350 KB (nejvýše 500 KB). Backendové API lze vyzkoušet přidáním parametru `?backend` k adrese stránky. Po dokončení backendu lze v `gallery-api.js` nastavit `DEMO_MODE` napevno na `false`.
