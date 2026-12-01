import {
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dataDir } from "./data-dir.mjs";

const source = process.argv[2];
if (!source) {
  console.error("Informe o caminho da pasta web/data da versão anterior.");
  process.exit(1);
}
const old = resolve(source),
  target = resolve(dataDir, "gringoss.sqlite"),
  tmp = `${target}.migration`;
if (!existsSync(resolve(old, "gringoss.sqlite")))
  throw Error(`Banco anterior não encontrado: ${old}`);
if (!existsSync(resolve(old, "admin.json")))
  throw Error("admin.json anterior não encontrado.");
mkdirSync(dataDir, { recursive: true });
if (existsSync(target) || existsSync(resolve(dataDir, "admin.json")))
  throw Error("Já existem dados no destino. Nenhum dado foi sobrescrito.");
if (existsSync(tmp))
  throw Error(`Migração anterior incompleta. Verifique ${tmp}`);
const db = new DatabaseSync(resolve(old, "gringoss.sqlite"), {
  readOnly: true,
});
try {
  db.prepare("VACUUM INTO ?").run(tmp);
} finally {
  db.close();
}
try {
  copyFileSync(resolve(old, "admin.json"), resolve(dataDir, "admin.json"), 1);
  renameSync(tmp, target);
} catch (e) {
  if (!existsSync(target)) {
    rmSync(tmp, { force: true });
  }
  throw e;
}
console.log(`Banco e credenciais preservados em: ${dataDir}`);
