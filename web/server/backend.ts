// @ts-nocheck
/** biome-ignore-all lint/suspicious: <> */


import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { availableSlots, combineService, isAddon } from "../src/lib/booking";
import { dateKey, holidayName } from "../src/lib/holidays";
import { validateWindows } from "../src/lib/schedule";
import { seedGeneral, seedRules, seedServices } from "../src/lib/seed";
import { dataDir } from "./data-dir.mjs";

export function backend(onClose?: (cleanup: () => void) => void) {
  const dir = dataDir;
  mkdirSync(dir, { recursive: true });
  const adminPath = resolve(dir, "admin.json");
  if (!existsSync(adminPath)) {
    const custom = process.env.GRINGOSS_ADMIN_PASSWORD;
    if (custom && (custom.length < 12 || custom.length > 256))
      throw new Error(
        "GRINGOSS_ADMIN_PASSWORD deve ter entre 12 e 256 caracteres.",
      );
    const salt = randomBytes(32).toString("hex");
    const credentials = custom
      ? {
        username: "admin",
        salt,
        hash: scryptSync(custom, salt, 64).toString("hex"),
      }
      : {
        username: "admin",
        salt: "c34ee262783a1013f107fd9748a5905778b87b8943b7cda86f94591d65337a35",
        hash: "1f13950b7be98ee93bf4a528bff694eaa95500f4f458e5b4d912c2ba82d4e7a28b79d512783047355c3cb4c96cde507825d6373740b7ac1622637a2cb9352372",
      };
    try {
      writeFileSync(adminPath, JSON.stringify(credentials), {
        mode: 0o600,
        flag: "wx",
      });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  const db = new DatabaseSync(resolve(dir, "gringoss.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);",
  );
  db.prepare("INSERT OR IGNORE INTO state VALUES (1,?)").run(
    JSON.stringify({
      rules: seedRules,
      services: seedServices,
      general: seedGeneral,
      appointments: [],
    }),
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS customer_sessions (token TEXT PRIMARY KEY, customer_id TEXT NOT NULL, expires INTEGER NOT NULL);",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, recipient TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);",
  );
  const notify = (recipient, title, message) =>
    db
      .prepare(
        "INSERT INTO notifications (id,recipient,title,message,created) VALUES (?,?,?,?,?)",
      )
      .run(randomUUID(), recipient, title, message, Date.now());
  const read = () => {
    const s = JSON.parse(
      db.prepare("SELECT payload FROM state WHERE id=1").get().payload,
    );
    s.general = {
      ...s.general,
      bufferMin: 0,
      maxPerClientPerDay: 0,
      minAdvanceHours: 2,
      bookingLimitDays: 60,
    };
    return s;
  };
  // Lembretes persistentes: o identificador determinístico impede duplicações.
  const reminderInsert = db.prepare(
    "INSERT OR IGNORE INTO notifications (id,recipient,title,message,created) VALUES (?,?,?,?,?)",
  );
  const generateReminders = () => {
    const now = Date.now();
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const a of read().appointments) {
        if (!a.customerId || !a.date || !a.start) continue;
        // Horário de Brasília (UTC-03:00) para as datas atuais de atendimento.
        const start = Date.parse(`${a.date}T${a.start}:00-03:00`);
        if (!Number.isFinite(start) || start <= now || start - now > 3600000)
          continue;
        reminderInsert.run(
          `reminder:${a.id}`,
          `customer:${a.customerId}`,
          "Lembrete de atendimento",
          `Hoje você tem ${a.serviceName || "um atendimento"} marcado às ${a.start} na Gringoss Barbearia. Esperamos por você!`,
          now,
        );
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const checkReminders = () => {
    try {
      generateReminders();
    } catch (e) {
      console.error("Falha ao gerar lembretes:", e);
    }
  };
  checkReminders();
  const reminderTimer = setInterval(checkReminders, 15000);
  reminderTimer.unref();
  if (onClose)
    onClose(() => {
      clearInterval(reminderTimer);
      db.close();
    });
  const write = (s) =>
    db.prepare("UPDATE state SET payload=? WHERE id=1").run(JSON.stringify(s));
  const hash = (t) => createHash("sha256").update(t).digest("hex");
  const token = (req) =>
    String(req.headers.cookie ?? "").match(
      /(?:^|;\s*)gringoss_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  const authorized = (req) => {
    const t = token(req);
    return (
      !!t &&
      !!db
        .prepare("SELECT 1 FROM sessions WHERE token=? AND expires>?")
        .get(hash(t), Date.now())
    );
  };
  const customerToken = (req) =>
    String(req.headers.cookie ?? "").match(
      /(?:^|;\s*)gringoss_customer=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  const customer = (req) => {
    const t = customerToken(req);
    return t
      ? db
        .prepare(
          "SELECT c.id,c.email,c.name,c.phone FROM customers c JOIN customer_sessions s ON c.id=s.customer_id WHERE s.token=? AND s.expires>?",
        )
        .get(hash(t), Date.now())
      : undefined;
  };
  const customerAttempts = new Map();
  const attempts = new Map();
  const bookingAttempts = new Map();
  const validDate = (d) =>
    typeof d === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) &&
    new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
  const validTime = (t) =>
    typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const windowValid = (w) =>
    w &&
    typeof w.id === "string" &&
    validTime(w.start) &&
    validTime(w.end) &&
    w.start < w.end;
  const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const nowBR = () =>
    new Date(
      new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }),
    );
  const fail = (status, message) =>
    Object.assign(new Error(message), { status });
  const check = (ok, message = "Dados inválidos.") => {
    if (!ok) throw fail(400, message);
  };
  const mutate = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const s = read();
      const result = fn(s);
      write(s);
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const body = async (req) => {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100000) throw fail(413, "Requisição muito grande.");
    }
    try {
      return JSON.parse(raw || "{}");
    } catch {
      throw fail(400, "JSON inválido.");
    }
  };
  const publicState = (s) => ({
    rules: s.rules,
    general: s.general,
    services: s.services.filter((x) => x.active),
    appointments: s.appointments
      .filter((a) => a.date >= dateKey(nowBR()))
      .map(({ id, date, day, start, serviceId, durationMin }) => ({
        id,
        date,
        day,
        start,
        serviceId,
        durationMin,
      })),
  });
  return async (req, res, next) => {
    const path = (req.url || "").split("?")[0];
    if (!path.startsWith("/backend/")) return next();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const send = (code, data) => {
      res.statusCode = code;
      res.end(JSON.stringify(data));
    };
    try {
      const method = req.method;
      const admin = authorized(req);
      if (method !== "GET") {
        const origin = req.headers.origin;
        if (
          req.headers["sec-fetch-site"] === "cross-site" ||
          (origin && new URL(origin).host !== req.headers.host)
        )
          throw fail(403, "Origem não permitida.");
      }
      if (path === "/backend/session" && method === "GET")
        return send(200, { admin });
      if (path === "/backend/login" && method === "POST") {
        const key = req.socket.remoteAddress || "local";
        const a = attempts.get(key) || { count: 0, until: 0 };
        if (a.until > Date.now() && a.count >= 5)
          throw fail(429, "Muitas tentativas. Aguarde 15 minutos.");
        if (a.until <= Date.now()) {
          a.count = 0;
          a.until = Date.now() + 900000;
        }
        a.count++;
        attempts.set(key, a);
        let credentials;
        try {
          credentials = JSON.parse(
            readFileSync(resolve(dir, "admin.json"), "utf8"),
          );
        } catch {
          throw fail(503, "Configure a senha do administrador no terminal.");
        }
        const b = await body(req);
        const pass = typeof b.password === "string" ? b.password : "";
        const expected = Buffer.from(credentials.hash, "hex");
        if (
          b.username !== credentials.username ||
          pass.length > 256 ||
          !timingSafeEqual(scryptSync(pass, credentials.salt, 64), expected)
        )
          throw fail(401, "Usuário ou senha incorretos.");
        attempts.delete(key);
        const t = randomBytes(32).toString("hex");
        db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
        db.prepare("INSERT INTO sessions VALUES (?,?)").run(
          hash(t),
          Date.now() + 43200000,
        );
        res.setHeader(
          "Set-Cookie",
          `gringoss_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${req.socket.encrypted || process.env.GRINGOSS_HTTPS === "1" ? "; Secure" : ""}`,
        );
        return send(200, { admin: true });
      }
      if (path === "/backend/logout" && method === "POST") {
        const t = token(req);
        if (t) db.prepare("DELETE FROM sessions WHERE token=?").run(hash(t));
        res.setHeader(
          "Set-Cookie",
          "gringoss_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        return send(200, {});
      }
      if (path === "/backend/customer-session" && method === "GET")
        return send(200, { customer: customer(req) || null });
      if (
        (path === "/backend/phone-register" ||
          path === "/backend/phone-login") &&
        method === "POST"
      ) {
        const key = req.socket.remoteAddress || "local";
        const now = Date.now();
        const rate = customerAttempts.get(key) || { count: 0, until: 0 };
        if (rate.until <= now) {
          rate.count = 0;
          rate.until = now + 900000;
        }
        if (++rate.count > 12)
          throw fail(429, "Muitas tentativas. Tente mais tarde.");
        customerAttempts.set(key, rate);
        const b = await body(req);
        let phone =
          typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
        if (phone.length === 12 || phone.length === 13) {
          check(phone.startsWith("55"), "Informe um telefone brasileiro.");
          phone = phone.slice(2);
        }
        check(/^\d{10,11}$/.test(phone), "Informe o telefone com DDD.");
        let c = db
          .prepare("SELECT * FROM customers WHERE phone=? OR phone=?")
          .get(phone, `55${phone}`);
        const device = String(req.headers.cookie ?? "").match(
          /(?:^|;\s*)gringoss_device=([a-f0-9]{64})(?:;|$)/,
        )?.[1];
        let d = device;
        if (path.endsWith("register")) {
          const name = typeof b.name === "string" ? b.name.trim() : "";
          check(name.length >= 2 && name.length <= 120, "Informe seu nome.");
          if (c)
            throw fail(
              409,
              "Você já possui cadastro. Entre com seu número de telefone.",
            );
          d = randomBytes(32).toString("hex");
          c = {
            id: randomUUID(),
            email: `${randomUUID()}@phone.invalid`,
            name,
            phone,
            salt: "device",
            hash: hash(d),
          };
          db.prepare("INSERT INTO customers VALUES (?,?,?,?,?,?)").run(
            c.id,
            c.email,
            c.name,
            c.phone,
            c.salt,
            c.hash,
          );
        } else if (!c || !d || c.salt !== "device" || c.hash !== hash(d))
          throw fail(
            401,
            "Acesso disponível no navegador do cadastro. Em outro aparelho será necessária a verificação do telefone.",
          );
        const t = randomBytes(32).toString("hex");
        db.prepare("INSERT INTO customer_sessions VALUES (?,?,?)").run(
          hash(t),
          c.id,
          now + 43200000,
        );
        const secure =
          req.socket.encrypted || process.env.GRINGOSS_HTTPS === "1"
            ? "; Secure"
            : "";
        res.setHeader("Set-Cookie", [
          `gringoss_session_unused=; Max-Age=0; Path=/`,
          `gringoss_customer=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`,
          `gringoss_device=${d}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${secure}`,
        ]);
        return send(200, {
          customer: { id: c.id, name: c.name, phone: c.phone },
        });
      }
      if (
        (path === "/backend/customer-login" ||
          path === "/backend/customer-register") &&
        method === "POST"
      ) {
        const key = req.socket.remoteAddress || "local";
        const now = Date.now();
        const rate = customerAttempts.get(key) || { count: 0, until: 0 };
        if (rate.until <= now) {
          rate.count = 0;
          rate.until = now + 900000;
        }
        if (++rate.count > 12)
          throw fail(429, "Muitas tentativas. Tente mais tarde.");
        customerAttempts.set(key, rate);
        const b = await body(req);
        const email =
          typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
        const pass = typeof b.password === "string" ? b.password : "";
        check(
          email.length <= 254 &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
          pass.length >= 8 &&
          pass.length <= 256,
          "Informe um e-mail válido e senha de pelo menos 8 caracteres.",
        );
        let c = db.prepare("SELECT * FROM customers WHERE email=?").get(email);
        if (path.endsWith("register")) {
          const name = typeof b.name === "string" ? b.name.trim() : "";
          const phone =
            typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
          check(
            name.length >= 2 &&
            name.length <= 120 &&
            phone.length >= 10 &&
            phone.length <= 13,
          );
          if (c) throw fail(409, "Não foi possível cadastrar. Tente entrar.");
          const salt = randomBytes(32).toString("hex");
          c = {
            id: randomUUID(),
            email,
            name,
            phone,
            salt,
            hash: scryptSync(pass, salt, 64).toString("hex"),
          };
          db.prepare("INSERT INTO customers VALUES (?,?,?,?,?,?)").run(
            c.id,
            email,
            name,
            phone,
            salt,
            c.hash,
          );
        } else if (
          !c ||
          !timingSafeEqual(
            scryptSync(pass, c.salt, 64),
            Buffer.from(c.hash, "hex"),
          )
        )
          throw fail(401, "E-mail ou senha incorretos.");
        const t = randomBytes(32).toString("hex");
        db.prepare("DELETE FROM customer_sessions WHERE expires<=?").run(now);
        db.prepare("INSERT INTO customer_sessions VALUES (?,?,?)").run(
          hash(t),
          c.id,
          now + 43200000,
        );
        res.setHeader(
          "Set-Cookie",
          `gringoss_customer=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${req.socket.encrypted || process.env.GRINGOSS_HTTPS === "1" ? "; Secure" : ""}`,
        );
        return send(200, {
          customer: { id: c.id, email: c.email, name: c.name, phone: c.phone },
        });
      }
      if (path === "/backend/customer-logout" && method === "POST") {
        const t = customerToken(req);
        if (t)
          db.prepare("DELETE FROM customer_sessions WHERE token=?").run(
            hash(t),
          );
        res.setHeader(
          "Set-Cookie",
          "gringoss_customer=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        return send(200, {});
      }
      if (path === "/backend/customer-phone" && method === "PUT") {
        const c = customer(req);
        if (!c) throw fail(401, "Entre na sua conta.");
        const b = await body(req);
        let phone =
          typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
        if (phone.length === 12 || phone.length === 13) {
          check(phone.startsWith("55"), "Informe um telefone brasileiro.");
          phone = phone.slice(2);
        }
        check(/^\d{10,11}$/.test(phone), "Informe o telefone com DDD.");
        const other = db
          .prepare(
            "SELECT id FROM customers WHERE (phone=? OR phone=?) AND id<>?",
          )
          .get(phone, `55${phone}`, c.id);
        if (other) throw fail(409, "Telefone já cadastrado.");
        db.prepare("UPDATE customers SET phone=? WHERE id=?").run(phone, c.id);
        return send(200, { customer: { id: c.id, name: c.name, phone } });
      }
      if (path === "/backend/customer-history" && method === "GET") {
        const c = customer(req);
        if (!c) throw fail(401, "Entre na sua conta.");
        const s = read();
        return send(
          200,
          [...s.appointments, ...(s.cancelledAppointments ?? [])].filter(
            (a) => a.customerId === c.id,
          ),
        );
      }
      if (path === "/backend/customer-cancel" && method === "POST") {
        const c = customer(req);
        if (!c) throw fail(401, "Entre na sua conta.");
        const b = await body(req);
        check(typeof b.id === "string" && b.id.length <= 100);
        check(
          b.reason === undefined ||
          (typeof b.reason === "string" && b.reason.length <= 300),
          "Motivo muito longo.",
        );
        const cancelled = mutate((s) => {
          const a = s.appointments.find(
            (x) => x.id === b.id && x.customerId === c.id,
          );
          if (!a)
            throw fail(404, "Agendamento não encontrado ou já cancelado.");
          const start = Date.parse(`${a.date}T${a.start}:00-03:00`);
          if (!Number.isFinite(start) || start - Date.now() < 7200000)
            throw fail(
              409,
              "Cancelamentos pelo site são permitidos até 2 horas antes. Entre em contato com a barbearia.",
            );
          const reason = (b.reason ?? "").trim();
          const record = {
            ...a,
            status: "cancelled",
            cancelledAt: new Date().toISOString(),
            cancelledBy: "customer",
            cancelReason: reason,
          };
          (s.cancelledAppointments ??= []).push(record);
          s.appointments = s.appointments.filter((x) => x.id !== a.id);
          notify(
            "admin",
            "Agendamento cancelado pelo cliente",
            `${a.customerName || c.name} — ${a.serviceName || "Serviço"}, ${a.date.split("-").reverse().join("/")} às ${a.start}.${reason ? ` Motivo: ${reason}` : ""}`,
          );
          return record;
        });
        return send(200, cancelled);
      }
      if (
        path === "/backend/notifications" ||
        path === "/backend/notifications-read"
      ) {
        const audience = new URL(req.url, "http://localhost").searchParams.get(
          "audience",
        );
        const c = audience === "customer" ? customer(req) : null;
        const recipient =
          audience === "admin" && admin
            ? "admin"
            : c
              ? `customer:${c.id}`
              : null;
        if (!recipient) throw fail(401, "Acesso restrito.");
        if (path.endsWith("-read") && method === "POST") {
          const b = await body(req);
          check(Array.isArray(b.ids) && b.ids.length <= 500);
          const stmt = db.prepare(
            "UPDATE notifications SET seen=1 WHERE recipient=? AND id=?",
          );
          for (const id of b.ids)
            if (typeof id === "string") stmt.run(recipient, id);
          return send(200, {});
        }
        if (path.endsWith("/notifications") && method === "GET") {
          generateReminders();
          return send(
            200,
            db
              .prepare(
                "SELECT id,title,message,created,seen FROM notifications WHERE recipient=? ORDER BY created DESC LIMIT 500",
              )
              .all(recipient),
          );
        }
        return send(405, { error: "Método inválido." });
      }
      if (path === "/backend/public" && method === "GET")
        return send(200, publicState(read()));
      if (path === "/backend/book" && method === "POST") {
        const ip = req.socket.remoteAddress || "local";
        const rate = bookingAttempts.get(ip) || { count: 0, until: 0 };
        if (rate.until <= Date.now()) {
          rate.count = 0;
          rate.until = Date.now() + 60000;
        }
        if (++rate.count > 20)
          throw fail(429, "Muitas tentativas. Aguarde um minuto.");
        bookingAttempts.set(ip, rate);
        const c = customer(req);
        if (!c) throw fail(401, "Entre na sua conta para agendar.");
        const b = await body(req);
        const booking = mutate((s) => {
          const base = s.services.find(
            (x) => x.id === b.serviceId && x.active && !isAddon(x),
          );
          const addon =
            b.addonId === undefined
              ? undefined
              : s.services.find(
                (x) => x.id === b.addonId && x.active && isAddon(x),
              );
          check(b.addonId === undefined || !!addon, "Adicional indisponível.");
          const service = combineService(base, addon);
          const name = c.name;
          const phone = c.phone;
          check(
            service &&
            validDate(b.date) &&
            validTime(b.start) &&
            name.length >= 2 &&
            name.length <= 120 &&
            phone.length >= 10 &&
            phone.length <= 13,
          );
          const now = nowBR();
          const max = new Date(now);
          max.setDate(max.getDate() + s.general.bookingLimitDays);
          check(b.date <= dateKey(max), "Data fora do limite de agendamento.");
          if (
            !availableSlots(
              b.date,
              service,
              s.rules,
              s.services,
              s.appointments,
              s.general,
              now,
            ).includes(b.start)
          )
            throw fail(409, "Horário indisponível. Escolha outro.");
          const a = {
            id: randomUUID(),
            date: b.date,
            day: new Date(`${b.date}T12:00:00`).getDay(),
            start: b.start,
            serviceId: service.id,
            serviceName: service.name,
            durationMin: service.durationMin,
            customerName: name,
            customerPhone: phone,
            customerId: c.id,
            price: service.price,
          };
          s.appointments.push(a);
          notify(
            "admin",
            "Novo agendamento",
            `${name} — ${service.name}, ${b.date.split("-").reverse().join("/")} às ${b.start}.`,
          );
          return a;
        });
        return send(201, booking);
      }
      if (!admin) throw fail(401, "Acesso administrativo restrito.");
      if (path === "/backend/admin" && method === "GET") {
        const { cancelledAppointments, ...active } = read();
        return send(200, active);
      }
      const b = await body(req);
      if (path === "/backend/rules" && method === "PUT") {
        check(
          Array.isArray(b) &&
          b.length === 7 &&
          new Set(b.map((r) => r.day)).size === 7 &&
          b.every(
            (r) =>
              int(r.day, 0, 6) &&
              typeof r.open === "boolean" &&
              Array.isArray(r.windows) &&
              r.windows.length <= 24 &&
              r.windows.every(windowValid) &&
              !validateWindows(r.windows) &&
              (!r.open || r.windows.length > 0) &&
              Array.isArray(r.exceptions ?? []) &&
              (r.exceptions ?? []).every(
                (e) =>
                  r.day === 0 &&
                  windowValid(e) &&
                  validDate(e.date) &&
                  new Date(`${e.date}T12:00:00`).getDay() === 0 &&
                  !holidayName(e.date),
              ) &&
              new Set((r.exceptions ?? []).map((e) => e.date)).size ===
              (r.exceptions ?? []).length,
          ),
        );
        mutate((s) => {
          s.rules = b.map((r) => ({
            ...r,
            ...(r.day === 0 ? { open: false, windows: [] } : {}),
          }));
        });
        return send(200, {});
      }
      if (path === "/backend/service" && method === "POST") {
        check(
          typeof b.name === "string" &&
          b.name.trim().length > 0 &&
          b.name.length <= 120 &&
          int(b.durationMin, 5, 720) &&
          Number.isFinite(b.price) &&
          b.price > 0 &&
          b.price <= 100000,
        );
        mutate((s) => {
          const existing = s.services.find((x) => x.id === b.id);
          if (b.id && !existing) throw fail(404, "Serviço não encontrado.");
          const x = {
            id: existing?.id ?? randomUUID(),
            name: b.name.trim(),
            durationMin: b.durationMin,
            price: b.price,
            active: existing?.active ?? true,
          };
          if (existing)
            s.services = s.services.map((v) => (v.id === x.id ? x : v));
          else s.services.push(x);
        });
        return send(200, {});
      }
      if (path === "/backend/service-active" && method === "PUT") {
        check(typeof b.active === "boolean");
        mutate((s) => {
          const x = s.services.find((v) => v.id === b.id);
          if (!x) throw fail(404, "Serviço não encontrado.");
          x.active = b.active;
        });
        return send(200, {});
      }
      if (path === "/backend/service-delete" && method === "POST") {
        mutate((s) => {
          s.services = s.services.filter((x) => x.id !== b.id);
        });
        return send(200, {});
      }
      if (path === "/backend/general" && method === "PUT") {
        mutate((s) => {
          s.general = { ...seedGeneral };
        });
        return send(200, {});
      }
      if (path === "/backend/cancel" && method === "POST") {
        mutate((s) => {
          const a = s.appointments.find((x) => x.id === b.id);
          if (!a) throw fail(404, "Agendamento não encontrado.");
          if (a.customerId)
            notify(
              `customer:${a.customerId}`,
              "Agendamento cancelado",
              `${a.serviceName || "Seu serviço"} de ${a.date.split("-").reverse().join("/")} às ${a.start} foi cancelado pelo barbeiro.`,
            );
          notify(
            "admin",
            "Cancelamento registrado",
            `${a.customerName || "Cliente"} — ${a.serviceName || "Serviço"}, ${a.date} às ${a.start}.`,
          );
          (s.cancelledAppointments ??= []).push({
            ...a,
            status: "cancelled",
            cancelledAt: new Date().toISOString(),
            cancelledBy: "admin",
          });
          s.appointments = s.appointments.filter((x) => x.id !== b.id);
        });
        return send(200, {});
      }
      return send(404, { error: "Rota não encontrada." });
    } catch (e) {
      if (!e.status) console.error(e);
      return send(e.status || 500, {
        error: e.status ? e.message : "Erro interno no servidor.",
      });
    }
  };
}
