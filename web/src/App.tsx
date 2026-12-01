import { useEffect } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ClientePage from "./pages/ClientePage";
import CustomerAccount from "./pages/CustomerAccount";
import HorariosPage from "./pages/HorariosPage";
import LoginPage from "./pages/LoginPage";
import ServicosPage from "./pages/ServicosPage";
import SimulacaoPage from "./pages/SimulacaoPage";
import { useStore } from "./store";

function Protected() {
  const { admin, status } = useStore();
  if (status === "loading") return <p>Carregando…</p>;
  return admin ? <Outlet /> : <Navigate to="/admin" replace />;
}
export default function App() {
  const { reload } = useStore();
  useEffect(() => {
    void reload();
  }, [reload]);
  return (
    <Routes>
      <Route index element={<ClientePage />} />
      <Route path="agendar" element={<ClientePage />} />
      <Route path="minha-conta" element={<CustomerAccount />} />
      <Route path="admin" element={<LoginPage />} />
      <Route element={<Protected />}>
        <Route element={<Layout />}>
          <Route path="horarios" element={<HorariosPage />} />
          <Route path="servicos" element={<ServicosPage />} />
          <Route path="agenda" element={<SimulacaoPage />} />
          <Route path="simulacao" element={<Navigate to="/agenda" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
