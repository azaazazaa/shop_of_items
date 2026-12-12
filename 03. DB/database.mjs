import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { seed } from "./seed.mjs";

export function openDatabase(path = process.env.SHOP_DB_PATH || fileURLToPath(new URL("./data/shop.sqlite", import.meta.url))) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(path);
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  database.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  seed(database);
  return database;
}
