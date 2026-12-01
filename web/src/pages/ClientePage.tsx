/** biome-ignore-all lint/a11y: <> */

import { useEffect, useState } from "react";
import Notifications from "../components/Notifications";
import { request } from "../http";
import { availableSlots, combineService, isAddon } from "../lib/booking";
import { dateKey, holidayName } from "../lib/holidays";
import { fmtDuration, fmtPrice } from "../lib/schedule";
import { useStore } from "../store";
import type { Appointment } from "../types";

function serviceImage(id: string, name: string) {
  const n = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const kind = [
    "corte",
    "barba",
    "corte-barba",
    "sobrancelha",
    "pigmentacao",
  ].includes(id)
    ? id
    : n.includes("corte") && n.includes("barba")
      ? "corte-barba"
      : n.includes("sobrancelha")
        ? "sobrancelha"
        : n.includes("pigment") || n.includes("tintura")
          ? "pigmentacao"
          : n.includes("barba")
            ? "barba"
            : n.includes("corte")
              ? "corte"
              : "generico";
  return `/services/${kind}.${kind === "generico" ? "svg" : "webp"}`;
}

type Customer = { name: string; phone: string };
export default function ClientePage() {
  const { services, rules, general, appointments, reload, status } = useStore();
  const [hoursOpen, setHoursOpen] = useState(false);
  const [readyToBook, setReadyToBook] = useState(false),
    [loginMode, setLoginMode] = useState(false);
  const [serviceId, setServiceId] = useState(""),
    [date, setDate] = useState(dateKey(new Date())),
    [time, setTime] = useState("");
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [entryError, setEntryError] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState<Appointment | null>(null);
  useEffect(() => {
    request<{ customer: Customer | null }>("customer-session")
      .then((x) => {
        if (x.customer) {
          setName(x.customer.name);
          setPhone(x.customer.phone);
          setReadyToBook(true);
        }
      })
      .catch(() => {});
  }, []);
  const [addonSelected, setAddonSelected] = useState(false);
  const addon = services.find((s) => s.active && isAddon(s));
  const service = combineService(
    services.find((s) => s.id === serviceId && s.active),
    addonSelected ? addon : undefined,
  );
  const slots = availableSlots(
    date,
    service,
    rules,
    services,
    appointments,
    general,
  );

  const saveGuestAndContinue = async () => {
    if (busy) return;
    setBusy(true);
    setEntryError("");
    try {
      const x = await request<{ customer: Customer }>(
        loginMode ? "phone-login" : "phone-register",
        "POST",
        { name, phone },
      );
      setName(x.customer.name);
      setPhone(x.customer.phone);
      setReadyToBook(true);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha no acesso.";
      if (message.includes("já possui cadastro")) setLoginMode(true);
      setEntryError(message);
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    setError("");
    if (busy) return;
    setBusy(true);
    try {
      const booking = await request<Appointment>("book", "POST", {
        serviceId,
        addonId: addonSelected ? addon?.id : undefined,
        date,
        start: time,
        customerName: name,
        customerPhone: phone,
      });
      setConfirmed(booking);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível agendar.");
      setTime("");
      await reload();
    } finally {
      setBusy(false);
    }
  };

  if (!readyToBook) {
    return (
      <main className="admin-login customer-entry-page">
        <section className="admin-login-hero customer-login-hero">
          <div className="admin-login-brand">
            <img src="/logo.webp.png" alt="Gringoss Barbearia" />
          </div>
        </section>
        <section className="admin-login-side">
          <div className="admin-login-content">
            <span className="admin-login-kicker">GRINGOSS BARBEARIA</span>
            <h2>Área do cliente</h2>
            <p className="admin-login-intro">
              {loginMode
                ? "Informe seu telefone para entrar."
                : "Cadastre seu nome e telefone para agendar."}
            </p>
            <form
              className="admin-login-form"
              onSubmit={(e) => {
                e.preventDefault();
                saveGuestAndContinue();
              }}
            >
              {!loginMode && (
                <label className="admin-login-field">
                  Nome
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    placeholder="Digite seu nome"
                  />
                </label>
              )}
              <label className="admin-login-field">
                Telefone / WhatsApp
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  placeholder="(14) 99999-9999"
                />
              </label>
              {entryError && (
                <p role="alert" className="admin-login-error">
                  {entryError}
                </p>
              )}
              <button disabled={busy} className="admin-login-submit">
                {loginMode ? "Entrar" : "Cadastrar"}
              </button>
            </form>
            <button
              className="admin-login-back customer-switch"
              onClick={() => {
                setLoginMode(!loginMode);
                setEntryError("");
              }}
            >
              {loginMode ? "Ainda não tenho cadastro" : "Já tenho cadastro"}
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="client-shell">
      <header className="client-header">
        <img src="/logo.webp.png" alt="Gringoss Barbearia" />
        <div className="client-header-main">
          <h1>Agende seu horário</h1>
          <p>Escolha seu serviço e reserve um momento para você.</p>
          <div className="client-opening-hours">
            <button
              type="button"
              className="hours-trigger"
              onClick={() => setHoursOpen((v) => !v)}
              aria-expanded={hoursOpen}
              aria-controls="opening-hours-dialog"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l4 2" strokeLinecap="round" />
              </svg>
              <span>Horário de funcionamento</span>
              <svg
                className="hours-trigger-arrow"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                aria-hidden="true"
              >
                <path
                  d="M6 9l6 6 6-6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <section
              id="opening-hours-dialog"
              className="hours-dialog hours-popover"
              aria-labelledby="hours-title"
              hidden={!hoursOpen}
            >
              <div className="hours-dialog-inner">
                <div className="hours-dialog-heading">
                  <h2 id="hours-title">Horário de funcionamento</h2>
                  <button
                    type="button"
                    aria-label="Fechar"
                    onClick={() => setHoursOpen(false)}
                  >
                    ×
                  </button>
                </div>
                {status === "ready" ? (
                  <>
                    <div className="hours-list">
                      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                        const rule = rules.find((r) => r.day === day);
                        return (
                          <div className="hours-row" key={day}>
                            <strong>
                              {
                                [
                                  "Domingo",
                                  "Segunda-feira",
                                  "Terça-feira",
                                  "Quarta-feira",
                                  "Quinta-feira",
                                  "Sexta-feira",
                                  "Sábado",
                                ][day]
                              }
                            </strong>
                            <span>
                              {day === 0
                                ? "Sob consulta"
                                : rule?.open && rule.windows.length
                                  ? rule.windows.map((w) => (
                                      <span key={w.id}>
                                        {w.start} às {w.end}
                                      </span>
                                    ))
                                  : "Fechado"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <p>
                      Domingos somente em casos excepcionais. Feriados e datas
                      bloqueadas: consulte a disponibilidade na agenda.
                    </p>
                  </>
                ) : (
                  <p>
                    {status === "error"
                      ? "Não foi possível consultar os horários."
                      : "Carregando horários…"}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
        <nav className="client-header-icons">
          <Notifications audience="customer" />
          <a
            href="/minha-conta?tab=perfil"
            aria-label="Meu perfil"
            title="Meu perfil"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <circle cx="12" cy="8" r="3.5" />
              <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
            </svg>
            <span>Perfil</span>
          </a>
          <a
            href="/minha-conta?tab=historico"
            aria-label="Histórico"
            title="Histórico"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <path d="M3 12a9 9 0 1 1 3 6.7M3 4v8h8" />
              <path d="M12 7v5l4 2" />
            </svg>
            <span>Histórico</span>
          </a>
          <button type="button" aria-label="WhatsApp" title="WhatsApp">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.5L3 20.6l1.3-4.8A8.5 8.5 0 1 1 20.5 11.8Z" />
              <path d="M8.2 7.8c-.8.4-1 1.5-.6 2.5 1 2.5 3.1 4.5 5.7 5.4 1.1.4 2.2 0 2.6-.8l.4-1-2.5-1.2-.9 1c-1.4-.6-2.5-1.7-3.1-3.1l.8-.9-1.1-2.4Z" />
            </svg>
            <span>WhatsApp</span>
          </button>
          <button type="button" aria-label="Instagram" title="Instagram">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
              <circle
                cx="17.5"
                cy="6.5"
                r=".9"
                fill="currentColor"
                stroke="none"
              />
            </svg>
            <span>Instagram</span>
          </button>
          <button
            type="button"
            aria-label="Sair"
            title="Sair"
            onClick={async () => {
              try {
                await request("customer-logout", "POST");
                window.location.replace("/");
              } catch (e) {
                window.alert(
                  e instanceof Error
                    ? e.message
                    : "Não foi possível sair. Tente novamente.",
                );
              }
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h6M11 12h10m-4-4 4 4-4 4" />
            </svg>
            <span>Sair</span>
          </button>
        </nav>
      </header>
      <main className="client-main">
        {status === "error" ? (
          <p>
            Não foi possível conectar.{" "}
            <button className="btn" onClick={() => void reload()}>
              Tentar novamente
            </button>
          </p>
        ) : status !== "ready" ? (
          <p>Carregando…</p>
        ) : confirmed ? (
          <section className="card client-success">
            <h2>Agendamento registrado!</h2>
            <p>
              {confirmed.customerName}, seu horário está reservado na agenda da
              barbearia.
            </p>
            <strong>
              {confirmed.serviceName} ·{" "}
              {confirmed.date?.split("-").reverse().join("/")} às{" "}
              {confirmed.start}
            </strong>
            <button
              className="btn primary"
              onClick={() => {
                setConfirmed(null);
                setTime("");
              }}
            >
              Novo agendamento
            </button>
          </section>
        ) : (
          <form
            className="client-form"
            onSubmit={(e) => {
              e.preventDefault();
              confirm();
            }}
          >
            <section className="card">
              <h2>Escolha seu serviço</h2>
              <div className="client-services">
                {services
                  .filter((s) => s.active && !isAddon(s))
                  .map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      className={`client-service ${serviceId === s.id ? "selected" : ""}`}
                      aria-pressed={serviceId === s.id}
                      onClick={() => {
                        setServiceId(s.id);
                        setAddonSelected(false);
                        setTime("");
                      }}
                    >
                      <img
                        className="client-service-image"
                        src={serviceImage(s.id, s.name)}
                        alt=""
                      />
                      <div className="client-service-details">
                        <strong>{s.name}</strong>
                        <span>{fmtDuration(s.durationMin)}</span>
                        <b>{fmtPrice(s.price)}</b>
                      </div>
                    </button>
                  ))}
              </div>
              {addon && (
                <label className="client-addon">
                  <input
                    type="checkbox"
                    disabled={!serviceId}
                    checked={addonSelected}
                    onChange={(e) => {
                      setAddonSelected(e.target.checked);
                      setTime("");
                    }}
                  />
                  <span className="client-addon-copy">
                    <strong>
                      Adicionar {addon.name.toLowerCase()} ao atendimento
                    </strong>
                    <small>
                      Opcional · acrescenta {fmtDuration(addon.durationMin)} e{" "}
                      {fmtPrice(addon.price)} ao valor total
                    </small>
                  </span>
                </label>
              )}
              {!services.some((s) => s.active && !isAddon(s)) && (
                <p>Nenhum serviço disponível.</p>
              )}
            </section>
            <section className="card">
              <h2>Data e horário</h2>
              <label className="field">
                Data
                <input
                  type="date"
                  min={dateKey(new Date())}
                  max={dateKey(
                    new Date(Date.now() + general.bookingLimitDays * 86400000),
                  )}
                  required
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setTime("");
                  }}
                />
              </label>
              <p className="hint">
                {holidayName(date)
                  ? `Fechado — ${holidayName(date)}`
                  : !service
                    ? "Escolha um serviço para consultar horários."
                    : slots.length
                      ? "Horários disponíveis"
                      : "Nenhum horário disponível nesta data."}
              </p>
              <div className="client-slots">
                {slots.map((t) => (
                  <button
                    type="button"
                    key={t}
                    className={`btn ${time === t ? "primary" : ""}`}
                    aria-pressed={time === t}
                    onClick={() => setTime(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </section>
            <section className="card booking-review">
              <h2>Confirmar agendamento</h2>
              {service && time ? (
                <div className="booking-summary">
                  <strong>{service.name}</strong>
                  <span>
                    {date.split("-").reverse().join("/")} às {time} ·{" "}
                    {fmtDuration(service.durationMin)}
                  </span>
                  <b>{fmtPrice(service.price)}</b>
                </div>
              ) : (
                <p className="hint">
                  Selecione o serviço, a data e o horário para confirmar.
                </p>
              )}
              {error && (
                <p role="alert" className="danger-text">
                  {error}
                </p>
              )}
              <button
                className="btn primary block"
                disabled={busy || !service || !slots.includes(time)}
              >
                Confirmar agendamento
              </button>
            </section>
          </form>
        )}
        <p className="client-note">
          Seus dados são utilizados para organizar o atendimento e entrar em
          contato sobre o agendamento.
        </p>
      </main>
    </div>
  );
}
