/** biome-ignore-all lint/a11y: <> */

import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useStore } from "../store";

export default function LoginPage() {
  const { admin, login } = useStore();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (admin) return <Navigate to="/agenda" replace />;
  return (
    <main className="admin-login">
      <section className="admin-login-hero" aria-label="Gringoss Barbearia">
        <div className="admin-login-brand">
          <img src="/logo.webp.png" alt="Gringoss Barbearia" />
        </div>
      </section>
      <section className="admin-login-side">
        <div className="admin-login-content">
          <div className="admin-login-mark" aria-hidden="true">
            <svg
              width="25"
              height="25"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <rect x="5" y="10" width="14" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
            </svg>
          </div>
          <span className="admin-login-kicker">ACESSO RESTRITO</span>
          <h2>Área do barbeiro</h2>
          <p className="admin-login-intro">
            Bem-vindo de volta. Entre para gerenciar sua barbearia.
          </p>
          <form
            className="admin-login-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await login(username, password);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Falha no login.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="admin-login-field">
              Usuário
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <div className="admin-login-field">
              <label htmlFor="admin-password">Senha</label>
              <div className="admin-login-password">
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  placeholder="Digite sua senha"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="admin-login-error">
                {error}
              </p>
            )}
            <button className="admin-login-submit" disabled={busy}>
              {busy ? "Entrando…" : "Entrar no painel"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <a className="admin-login-back" href="/">
            ← Voltar ao agendamento
          </a>
          <div className="admin-login-foot">
            GRINGOSS BARBEARIA <span>·</span> Painel administrativo
          </div>
        </div>
      </section>
    </main>
  );
}
