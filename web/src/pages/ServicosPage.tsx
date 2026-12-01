/** biome-ignore-all lint/a11y: <> */

import { type FormEvent, useState } from "react";
import PageHeader from "../components/PageHeader";
import Toggle from "../components/Toggle";
import { fmtDuration, fmtPrice } from "../lib/schedule";
import { useStore } from "../store";
import type { Service } from "../types";

type Form = { id?: string; name: string; durationMin: string; price: string };
const empty: Form = { name: "", durationMin: "30", price: "" };

export default function ServicosPage() {
  const { services, saveService, deleteService, setServiceActive, notify } =
    useStore();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState("");

  const openEdit = (s: Service) =>
    setForm({
      id: s.id,
      name: s.name,
      durationMin: String(s.durationMin),
      price: String(s.price),
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const durationMin = Number(form.durationMin);
    const price = Number(form.price.replace(",", "."));
    if (!form.name.trim()) return setFormError("Informe o nome do serviço.");
    if (!Number.isFinite(durationMin) || durationMin < 5)
      return setFormError("A duração precisa ser de pelo menos 5 minutos.");
    if (!Number.isFinite(price) || price <= 0)
      return setFormError("Informe um preço maior que zero.");
    setBusy(true);
    const ok = await saveService({
      id: form.id,
      name: form.name.trim(),
      durationMin: Math.round(durationMin),
      price,
    });
    setBusy(false);
    if (!ok) return;
    notify(form.id ? "Serviço atualizado" : "Serviço criado");
    setForm(null);
    setFormError("");
  };

  const remove = async () => {
    if (!form?.id || !window.confirm(`Excluir o serviço “${form.name}”?`))
      return;
    setBusy(true);
    const ok = await deleteService(form.id);
    setBusy(false);
    if (ok) {
      notify("Serviço excluído");
      setForm(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Serviços"
        subtitle="Cadastre os serviços e o tempo que cada um ocupa na agenda."
      />
      <div className="grid-services">
        <section className="card">
          <div className="card-head">
            <h2>Serviços</h2>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setFormError("");
                setForm(empty);
              }}
            >
              + Novo serviço
            </button>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Serviço</th>
                <th>Duração</th>
                <th>Preço</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.id} className={s.active ? "" : "inactive"}>
                  <td className="strong">{s.name}</td>
                  <td>{fmtDuration(s.durationMin)}</td>
                  <td>{fmtPrice(s.price)}</td>
                  <td>
                    <Toggle
                      checked={s.active}
                      onChange={(v) => setServiceActive(s.id, v)}
                      label={`${s.name}: ${s.active ? "ativo" : "inativo"}`}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        setFormError("");
                        openEdit(s);
                      }}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {services.length === 0 && (
            <p className="empty">
              Nenhum serviço ainda. Crie o primeiro em “Novo serviço”.
            </p>
          )}
        </section>

        <section className="card side">
          <h2>Regras gerais</h2>
          <div className="field">
            <span>Antecedência mínima</span>
            <strong>2 horas</strong>
          </div>
          <div className="field">
            <span>Limite de agendamento</span>
            <strong>60 dias</strong>
          </div>
          <p className="muted">
            A disponibilidade é calculada conforme a duração de cada serviço,
            sem sobreposição de atendimentos.
          </p>
        </section>
      </div>

      {form && (
        <div className="overlay" onClick={() => setForm(null)}>
          <form
            className="dialog"
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dlg-title"
          >
            <h2 id="dlg-title">
              {form.id ? "Editar serviço" : "Novo serviço"}
            </h2>
            <label className="field">
              <span>Nome</span>
              <input
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <div className="two">
              <label className="field">
                <span>Duração (min)</span>
                <input
                  inputMode="numeric"
                  value={form.durationMin}
                  onChange={(e) =>
                    setForm({ ...form, durationMin: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Preço (R$)</span>
                <input
                  inputMode="decimal"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </label>
            </div>
            {formError && (
              <p className="field-error" role="alert">
                {formError}
              </p>
            )}
            <div className="dialog-actions">
              {form.id && (
                <button
                  type="button"
                  className="btn danger-text"
                  onClick={remove}
                  disabled={busy}
                >
                  Excluir
                </button>
              )}
              <span className="spacer" />
              <button
                type="button"
                className="btn"
                onClick={() => setForm(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn primary" disabled={busy}>
                Salvar serviço
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
