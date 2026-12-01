/** biome-ignore-all lint/a11y: <> */
/** biome-ignore-all lint/suspicious/noArrayIndexKey: <> */

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { isAddon } from "../lib/booking";
import { dateKey, holidayName } from "../lib/holidays";
import { findConflicts, rulesForSunday, toHHMM, toMin } from "../lib/schedule";
import { useStore } from "../store";

const dayShort: Record<number, string> = {
  1: "Seg",
  2: "Ter",
  3: "Qua",
  4: "Qui",
  5: "Sex",
  6: "Sáb",
  0: "Dom",
};

export default function SimulacaoPage() {
  const {
    rules: weeklyRules,
    services,
    general,
    appointments: storedAppointments,
    cancelBooking,
    notify,
  } = useStore();
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [date, setDate] = useState("");
  const selectedDay = date ? new Date(`${date}T12:00:00`).getDay() : null;
  const dates = useMemo(
    () =>
      Array.from(
        {
          length: new Date(
            month.getFullYear(),
            month.getMonth() + 1,
            0,
          ).getDate(),
        },
        (_, i) =>
          dateKey(new Date(month.getFullYear(), month.getMonth(), i + 1)),
      ),
    [month],
  );
  const ruleFor = (key: string) =>
    rulesForSunday(weeklyRules, key).map((r) =>
      holidayName(key) ? { ...r, open: false, windows: [] } : r,
    );
  const savedForMonth = storedAppointments.filter(
    (a) => a.date && dates.includes(a.date),
  );
  const appointments = savedForMonth;
  const now = new Date();
  const today = dateKey(now);
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const pendingCount = appointments.filter(
    (a) =>
      !!a.date &&
      (a.date > today || (a.date === today && toMin(a.start) >= currentMinute)),
  ).length;
  const expectedRevenue = appointments.reduce(
    (sum, a) =>
      sum + (a.price ?? services.find((s) => s.id === a.serviceId)?.price ?? 0),
    0,
  );
  const revenueLabel = expectedRevenue.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  const navigate = useNavigate();
  const conflicts = dates.flatMap((key) =>
    findConflicts(
      appointments.filter((a) => a.date === key),
      services,
      ruleFor(key),
      general,
    ),
  );
  const conflictIds = new Set(conflicts.flatMap((c) => c.ids));
  const selectedRule = ruleFor(date).find((r) => r.day === selectedDay);
  const selectedAppointments = appointments
    .filter((a) => a.date === date)
    .sort((a, b) => toMin(a.start) - toMin(b.start));
  const move = (delta: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
    setDate("");
  };
  const entries = useMemo(() => {
    const rows: {
      start: number;
      end: number;
      label: string;
      kind: string;
      id: string;
    }[] = [];
    const busy = selectedAppointments.map((a) => {
      const svc = services.find((s) => s.id === a.serviceId);
      const start = toMin(a.start);
      return {
        start,
        end: start + (a.durationMin ?? svc?.durationMin ?? 0),
        label: [
          a.serviceName ?? svc?.name ?? "Serviço",
          a.customerName,
          a.customerPhone,
        ]
          .filter(Boolean)
          .join(" · "),
        kind: conflictIds.has(a.id) ? "conflict" : "busy",
        id: a.id,
      };
    });
    rows.push(...busy);
    const addGap = (start: number, end: number) => {
      const fits = services.some(
        (s) =>
          s.active &&
          !isAddon(s) &&
          s.durationMin > 0 &&
          s.durationMin <= end - Math.ceil(start / 15) * 15,
      );
      rows.push({
        start,
        end,
        label: fits ? "Livre" : "Intervalo insuficiente",
        kind: fits ? "free" : "unavailable",
        id: `gap-${start}`,
      });
    };
    if (selectedRule?.open)
      for (const w of selectedRule.windows) {
        const start = toMin(w.start),
          end = toMin(w.end);
        let cursor = start;
        for (const a of busy) {
          if (a.end <= start || a.start >= end) continue;
          const gapEnd = Math.min(end, Math.max(start, a.start));
          if (gapEnd > cursor) addGap(cursor, gapEnd);
          cursor = Math.max(cursor, Math.min(end, a.end));
        }
        if (cursor < end) addGap(cursor, end);
      }
    return rows.sort((a, b) => a.start - b.start);
  }, [selectedAppointments, selectedRule, services, conflictIds]);

  return (
    <>
      <PageHeader
        title="Agenda"
        subtitle="Gerencie os atendimentos e consulte a disponibilidade."
      />
      <div className="grid-sim">
        <section className="card">
          <div className="month-nav">
            <button
              className="btn"
              onClick={() => move(-1)}
              aria-label="Mês anterior"
            >
              ‹
            </button>
            <h2>
              {month.toLocaleDateString("pt-BR", {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <button
              className="btn"
              onClick={() => move(1)}
              aria-label="Próximo mês"
            >
              ›
            </button>
          </div>
          <p className="agenda-hint">
            Selecione uma data para consultar os horários livres e os
            agendamentos registrados.
          </p>
          <div className="month-grid">
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <strong className="month-weekday" key={d}>
                {dayShort[d]}
              </strong>
            ))}
            {Array.from({ length: month.getDay() }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {dates.map((key) => {
              const d = new Date(`${key}T12:00:00`).getDay();
              const rule = ruleFor(key).find((r) => r.day === d);
              const holiday = holidayName(key);
              const count = appointments.filter((a) => a.date === key).length;
              return (
                <button
                  type="button"
                  key={key}
                  title={
                    holiday ??
                    (rule?.open
                      ? `${count} atendimentos`
                      : "Fechado / sob consulta")
                  }
                  aria-pressed={date === key}
                  className={`week-day month-day ${date === key ? "chosen" : ""} ${holiday ? "holiday-day" : ""}`}
                  onClick={() => setDate(key)}
                >
                  <span>{Number(key.slice(-2))}</span>
                  <i
                    className={`day-dot ${holiday ? "gray" : count ? "gold" : rule?.open ? "green" : "gray"}`}
                  />
                  <small>
                    {holiday
                      ? "Fechado"
                      : count
                        ? `${count} atend.`
                        : rule?.open
                          ? "Livre"
                          : d === 0
                            ? "Consulta"
                            : "Fechado"}
                  </small>
                </button>
              );
            })}
          </div>
          <div className="agenda-legend">
            <span>
              <i className="day-dot gold" /> Com atendimentos
            </span>
            <span>
              <i className="day-dot green" /> Livre
            </span>
            <span>
              <i className="day-dot gray" /> Fechado / consulta
            </span>
          </div>
          {!date ? (
            <div className="agenda-placeholder">
              Escolha uma data acima para visualizar a agenda detalhada.
            </div>
          ) : (
            <div className="daily-panel">
              <div className="daily-heading">
                <div>
                  <h2>
                    {new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </h2>
                  <p className="muted">
                    {selectedAppointments.length} agendamento(s)
                  </p>
                </div>
                <button
                  className="link-btn"
                  type="button"
                  onClick={() => setDate("")}
                >
                  Fechar detalhes ×
                </button>
              </div>
              {!selectedRule?.open && (
                <p className="empty">
                  {holidayName(date)
                    ? `Fechado — ${holidayName(date)}`
                    : selectedDay === 0
                      ? "Sob consulta — sem atendimento regular nesta data."
                      : "Dia fechado."}
                </p>
              )}
              {entries.map((row) => (
                <div className={`daily-entry ${row.kind}`} key={row.id}>
                  <strong>
                    {toHHMM(row.start)} – {toHHMM(row.end)}
                  </strong>
                  <span>{row.label}</span>
                  <small>
                    {row.kind === "free"
                      ? "Livre"
                      : row.kind === "unavailable"
                        ? "Indisponível"
                        : row.kind === "conflict"
                          ? "Revisar horário"
                          : "Ocupado"}
                    {(row.kind === "busy" || row.kind === "conflict") && (
                      <button
                        className="link-btn cancel-booking"
                        onClick={async () => {
                          if (
                            window.confirm("Cancelar este agendamento?") &&
                            (await cancelBooking(row.id))
                          )
                            notify("Agendamento cancelado");
                        }}
                      >
                        Cancelar
                      </button>
                    )}
                  </small>
                </div>
              ))}
              {selectedRule?.open && (
                <p className="agenda-hint">
                  A duração completa do serviço deve caber no horário livre.
                  Intervalos insuficientes não permitem agendamento.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="card side">
          <h2>Resumo do mês</h2>
          <div className="stat">
            <b>{appointments.length}</b>
            <span>agendamentos no mês</span>
          </div>
          <div className="stat">
            <b
              className="ok"
              style={{
                fontSize: "clamp(20px, 2vw, 32px)",
                overflowWrap: "anywhere",
              }}
            >
              {revenueLabel}
            </b>
            <span>Faturamento previsto</span>
          </div>
          <div className="stat">
            <b>{pendingCount}</b>
            <span>Atendimentos pendentes</span>
          </div>
          <div className="push-bottom stack">
            <button
              type="button"
              className="btn block"
              onClick={() => navigate("/horarios")}
            >
              Ajustar regras
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
