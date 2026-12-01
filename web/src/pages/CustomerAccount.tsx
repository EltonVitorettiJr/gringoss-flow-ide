/** biome-ignore-all lint/a11y: <> */

import { useEffect, useState } from "react";
import { request } from "../http";
import { fmtPrice } from "../lib/schedule";
import type { Appointment } from "../types";

type Customer = { name: string; phone: string };
export default function CustomerAccount() {
  const [customer, setCustomer] = useState<Customer | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [history, setHistory] = useState<(Appointment & { price?: number })[]>([]);
  const [editing, setEditing] = useState(false),
    [phone, setPhone] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null),
    [reason, setReason] = useState(""),
    [cancelError, setCancelError] = useState(""),
    [cancelSuccess, setCancelSuccess] = useState(false);
  const profile =
    new URLSearchParams(window.location.search).get("tab") === "perfil";
  useEffect(() => {
    request<{ customer: Customer | null }>("customer-session")
      .then(async (x) => {
        if (!x.customer) {
          window.location.replace("/");
          return;
        }
        setCustomer(x.customer);
        if (!profile)
          setHistory(
            await request<(Appointment & { price?: number })[]>(
              "customer-history",
            ),
          );
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [profile]);
  if (loading) return <main className="client-main">Carregando…</main>;
  if (!customer)
    return (
      <main className="client-main">
        {error || "Acesso necessário."} <a href="/">Voltar</a>
      </main>
    );
  const startTime = (a: Appointment) =>
    Date.parse(`${a.date}T${a.start}:00-03:00`);
  const upcomingRecord = (a: Appointment) =>
    a.status !== "cancelled" && startTime(a) > Date.now();
  const cancelAllowed = (a: Appointment) =>
    upcomingRecord(a) && startTime(a) - Date.now() >= 7200000;
  return (
    <div className="customer-dashboard">
      <header className="customer-dashboard-head">
        <img src="/logo.webp.png" alt="Gringoss" />
        <div>
          <span>ÁREA DO CLIENTE</span>
          <h1>{profile ? "Meu perfil" : "Histórico de serviços"}</h1>
        </div>
        <a className="customer-back-link" href="/agendar">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="m12 19-7-7 7-7M5 12h14" />
          </svg>
          Voltar à agenda
        </a>
      </header>
      <main className="client-main">
        {error && <p role="alert">{error}</p>}
        {cancelSuccess && (
          <p role="status" className="cancel-success">
            Agendamento cancelado com sucesso.
          </p>
        )}
        {profile ? (
          <section className="card customer-history profile-card">
            <div className="profile-person">
              <div className="profile-avatar" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 22v-2a8 8 0 0 1 16 0v2" />
                </svg>
              </div>
              <div>
                <h2>{customer.name}</h2>
                <span>Cliente Gringoss</span>
              </div>
            </div>
            <div className="profile-phone">
              <div>
                <span>Telefone / WhatsApp</span>
                <strong>{customer.phone}</strong>
              </div>
              {!editing && (
                <button
                  className="profile-edit"
                  type="button"
                  onClick={() => {
                    setPhone(customer.phone);
                    setEditing(true);
                    setSaved(false);
                    setError("");
                  }}
                >
                  Alterar telefone
                </button>
              )}
            </div>
            {editing && (
              <form
                className="profile-edit-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  try {
                    const x = await request<{ customer: Customer }>(
                      "customer-phone",
                      "PUT",
                      { phone },
                    );
                    setCustomer(x.customer);
                    setEditing(false);
                    setSaved(true);
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Não foi possível alterar.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label className="field">
                  Novo telefone
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
                <div className="profile-edit-actions">
                  <button className="btn primary" disabled={busy}>
                    Salvar telefone
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => setEditing(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
            {saved && <p role="status">Telefone atualizado com sucesso.</p>}
            <button
              className="btn"
              onClick={async () => {
                try {
                  await request("customer-logout", "POST");
                  window.location.href = "/";
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              Sair
            </button>
          </section>
        ) : (
          [true, false].map((upcoming) => (
            <section className="card customer-history" key={String(upcoming)}>
              <h2>
                {upcoming ? "Próximos agendamentos" : "Histórico de serviços"}
              </h2>
              {history
                .filter((a) => upcoming === upcomingRecord(a))
                .map((a) => (
                  <div className="customer-record" key={a.id}>
                    <strong>{a.serviceName}</strong>
                    <span>
                      {a.date?.split("-").reverse().join("/")} · {a.start}
                    </span>
                    {typeof a.price === "number" && (
                      <span>{fmtPrice(a.price)}</span>
                    )}
                    {a.status === "cancelled" ? (
                      <span className="cancelled-status">Cancelado</span>
                    ) : (
                      upcoming && (
                        <div className="customer-cancel-action">
                          {cancelAllowed(a) ? (
                            <button
                              type="button"
                              className="customer-cancel-btn"
                              onClick={() => {
                                setCancelTarget(a);
                                setReason("");
                                setCancelError("");
                                setCancelSuccess(false);
                              }}
                            >
                              Cancelar agendamento
                            </button>
                          ) : (
                            <small>
                              Para cancelar, entre em contato com a barbearia.
                            </small>
                          )}
                        </div>
                      )
                    )}
                  </div>
                ))}
              {!history.some((a) => upcoming === upcomingRecord(a)) && (
                <p>Nenhum registro nesta categoria.</p>
              )}
            </section>
          ))
        )}
        {cancelTarget && (
          <section
            className="cancel-overlay"
            onClick={() => {
              if (!busy) setCancelTarget(null);
            }}
          >
            <form
              className="cancel-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cancel-title"
              onClick={(e) => e.stopPropagation()}
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                setCancelError("");
                try {
                  const a = await request<Appointment>(
                    "customer-cancel",
                    "POST",
                    { id: cancelTarget.id, reason },
                  );
                  setHistory((h) => h.map((v) => (v.id === a.id ? a : v)));
                  setCancelTarget(null);
                  setCancelSuccess(true);
                } catch (e) {
                  setCancelError(
                    e instanceof Error
                      ? e.message
                      : "Não foi possível cancelar.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h2 id="cancel-title">Cancelar agendamento?</h2>
              <p>
                {cancelTarget.serviceName} ·{" "}
                {cancelTarget.date?.split("-").reverse().join("/")} às{" "}
                {cancelTarget.start}
              </p>
              <p>O horário será liberado e a barbearia será notificada.</p>
              <label className="field">
                Motivo (opcional)
                <textarea
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Informe o motivo, se desejar."
                  rows={3}
                />
              </label>
              {cancelError && (
                <p role="alert" className="danger-text">
                  {cancelError}
                </p>
              )}
              <div className="cancel-modal-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => setCancelTarget(null)}
                >
                  Manter agendamento
                </button>
                <button className="btn customer-cancel-confirm" disabled={busy}>
                  {busy ? "Cancelando…" : "Confirmar cancelamento"}
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
