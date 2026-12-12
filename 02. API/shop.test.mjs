import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openDatabase } from "../03. DB/database.mjs";
import { createShopServer } from "./http.mjs";

async function start(t) {
  const db = openDatabase(":memory:");
  const server = createShopServer(db);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  return (path, params = {}) => {
    const { json, cookie, headers, ...init } = params;
    return fetch(base + path, {
      ...init,
      headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      ...(json ? { method: "POST", body: JSON.stringify(json) } : {}),
    });
  };
}

async function register(request, email) {
  const response = await request("/register", { json: { name: "Пользователь", email, password: "example-password" } });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Lax/);
  const { user } = await response.json();
  return { cookie: cookie.split(";")[0], user };
}

test("цифровая покупка открывает инструкцию только покупателю и не дублирует заказ", async (t) => {
  const request = await start(t);
  const buyer = await register(request, "buyer@example.test");
  const other = await register(request, "other@example.test");
  const entry = await (await request("/products/clay-guide")).json();
  assert.equal(entry.related.id, "clay-dishes");
  assert.equal("guide" in entry.product, false);
  assert.equal((await request("/guides/clay-guide")).status, 401);
  assert.equal((await request("/guides/clay-guide", buyer)).status, 404);

  const json = { requestKey: "digital-purchase", items: [{ productId: "clay-guide", quantity: 1, price: 1 }] };
  const first = await request("/orders", { ...buyer, json });
  assert.equal(first.status, 201);
  const { order } = await first.json();
  assert.equal(order.total, entry.product.price);
  assert.equal(order.address, "");
  const retry = await request("/orders", { ...buyer, json });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).order.id, order.id);
  assert.equal((await (await request("/account", buyer)).json()).orders.length, 1);
  assert.equal((await request("/guides/clay-guide", buyer)).status, 200);
  assert.equal((await request("/guides/clay-guide", other)).status, 404);
});

test("для набора нужен адрес, а выход отзывает сессию", async (t) => {
  const request = await start(t);
  const buyer = await register(request, "buyer@example.test");
  const json = { requestKey: "delivery", items: [{ productId: "clay-dishes", quantity: 2 }] };
  assert.equal((await request("/orders", { ...buyer, json })).status, 400);
  const response = await request("/orders", { ...buyer, json: { ...json, address: "Екатеринбург, ул. Ленина, 10" } });
  assert.equal(response.status, 201);
  const { order } = await response.json();
  assert.equal(order.total, 3780);
  assert.equal(order.address, "Екатеринбург, ул. Ленина, 10");
  assert.equal((await request("/guides/clay-dishes", buyer)).status, 200);

  assert.equal((await request("/logout", { ...buyer, method: "POST", headers: { Origin: "https://other.example.test" } })).status, 403);
  assert.equal((await request("/account", buyer)).status, 200);
  assert.equal((await request("/logout", { ...buyer, method: "POST" })).status, 200);
  assert.equal((await request("/account", buyer)).status, 401);
  const login = await request("/login", { json: { email: "BUYER@example.test", password: "example-password" } });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.id, buyer.user.id);
});

test("автор публикует фото, связывает форматы и видит тестовые продажи", async (t) => {
  const request = await start(t);
  const author = await register(request, "author@example.test");
  const buyer = await register(request, "buyer@example.test");
  const bytes = await readFile(new URL("../01. Frontend/shop-store/public/crafts/clay.webp", import.meta.url));
  const form = (type, relatedId = "") => {
    const data = new FormData();
    for (const [key, value] of Object.entries({
      title: "Тестовая тарелочка", description: "Полное описание новой карточки.", type, relatedId,
      categoryId: "clay", price: "700", duration: "1 час", difficulty: "Для новичков",
      materials: "Глина\nСкалка", guide: "Разомните глину и раскатайте её скалкой.",
    })) data.set(key, value);
    data.set("image", new File([bytes], "product.webp", { type: "image/webp" }));
    return data;
  };
  assert.equal((await request("/products", { method: "POST", body: form("guide") })).status, 401);
  assert.equal((await request("/products", { ...author, method: "POST", body: form("guide", "clay-dishes") })).status, 400);

  const kitResponse = await request("/products", { ...author, method: "POST", body: form("kit") });
  assert.equal(kitResponse.status, 201);
  const { product: kit } = await kitResponse.json();
  const response = await request("/products", { ...author, method: "POST", body: form("guide", kit.id) });
  assert.equal(response.status, 201);
  const { product } = await response.json();
  assert.equal(product.authorId, author.user.id);
  assert.equal(product.relatedId, kit.id);
  assert.equal("guide" in product, false);
  assert.equal((await (await request(`/products/${kit.id}`)).json()).related.id, product.id);
  const picture = await request(product.imageUrl.slice("/api".length));
  assert.equal(picture.headers.get("content-type"), "image/webp");
  assert.deepEqual(Buffer.from(await picture.arrayBuffer()), bytes);

  const json = { requestKey: "author-sale", items: [{ productId: product.id, quantity: 1 }] };
  assert.equal((await request("/orders", { ...author, json })).status, 400);
  assert.equal((await request("/orders", { ...buyer, json })).status, 201);
  const account = await (await request("/account", author)).json();
  assert.equal(account.sales, 1);
  assert.equal(account.revenue, 700);
  assert.equal(account.listings.length, 2);
});
