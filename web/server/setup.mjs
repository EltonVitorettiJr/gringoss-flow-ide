import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { dataDir } from "./data-dir.mjs";

const dir = dataDir;
mkdirSync(dir, { recursive: true });
const path = resolve(dir, "admin.json");
if (existsSync(path)) {
  console.error(
    "Administrador já configurado. Para redefinir, pare o servidor, remova data/admin.json e execute novamente.",
  );
  process.exit(1);
}
const muted = new Writable({
  write(_c, _e, cb) {
    cb();
  },
});
const rl = createInterface({ input: stdin, output: muted, terminal: true });
stdout.write("Crie uma senha para o usuário admin (mínimo 12 caracteres): ");
const pass = await rl.question("");
stdout.write("\nConfirme a senha: ");
const confirm = await rl.question("");
stdout.write("\n");
rl.close();
if (pass.length < 12 || pass.length > 256 || pass !== confirm) {
  console.error("Senhas diferentes ou tamanho inválido.");
  process.exit(1);
}
const salt = randomBytes(32).toString("hex");
writeFileSync(
  path,
  JSON.stringify({
    username: "admin",
    salt,
    hash: scryptSync(pass, salt, 64).toString("hex"),
  }),
  { mode: 0o600, flag: "wx" },
);
console.log("Administrador criado.");
