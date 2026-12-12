# HTTP API «Сделайки»

Node.js слушает только loopback по умолчанию. Витрина передаёт запросы через Next.js, а сервер устанавливает cookie сессии `craft_session` с атрибутами `HttpOnly` и `SameSite=Lax`. `SHOP_ORIGIN` задаёт разрешённый браузерный origin для запросов записи и включает `Secure` для HTTPS.

| Метод и путь | Назначение |
| --- | --- |
| `GET /api/health` | Состояние API |
| `GET /api/catalog` | `{ categories, products }` с публичными карточками |
| `GET /api/products/:id` | `{ product, related }`, где `related` содержит связанный товар либо `null` |
| `GET /api/media/:id` | Фото опубликованного товара |
| `POST /api/register` | JSON с `name`, `email`, `password`. Устанавливает сессию и возвращает `{ user }` |
| `POST /api/login` | JSON с `email`, `password`. Устанавливает сессию и возвращает `{ user }` |
| `GET /api/session` | `{ user }` с текущим пользователем либо `null` |
| `POST /api/logout` | Завершает текущую сессию |
| `POST /api/products` | Публикация работы авторизованным пользователем. Возвращает `{ product }` |
| `POST /api/orders` | Тестовый заказ авторизованного пользователя. Возвращает `{ order }` |
| `GET /api/account` | `{ orders, listings, sales, revenue }` для текущего пользователя |
| `GET /api/guides/:id` | `{ title, guide }` для автора и покупателей товара |

## Публикация товара

Отправьте `multipart/form-data` с полями `title`, `description`, `type` (`kit` или `guide`), `categoryId` из каталога, `price` (целые рубли), `duration`, `difficulty`, `materials` (по одному на строку), `guide` (текст шагов) и `image` (JPG, PNG или WebP до 4 МБ). Допустимые значения `difficulty`: `Для новичков`, `Средний уровень`, `С опытом`. Необязательный `relatedId` указывает на свою карточку другого формата в той же категории.

## Оформление заказа

Отправьте JSON с `requestKey`, `items` (массив `{ productId, quantity }`) и `address` для заказов с набором. Для цифровой инструкции количество равно 1. Цена берётся из каталога. Повторный запрос с тем же ключом и сессией того же пользователя возвращает уже созданный заказ. У заказов этой версии статус `demo_paid`. Ошибки API возвращаются в формате `{ error }`.

[Запуск приложения](../README.md) · [Схема SQLite](../03.%20DB/schema.sql)
