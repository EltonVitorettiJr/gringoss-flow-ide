import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { request } from "./http";
import { seedGeneral, seedRules, seedServices } from "./lib/seed";
import type { Appointment, DayRule, GeneralRules, Service } from "./types";

type Data = {
  rules: DayRule[];
  services: Service[];
  general: GeneralRules;
  appointments: Appointment[];
};

type ToastKind = "ok" | "error";

type Toast = {
  id: number;
  text: string;
  kind: ToastKind;
} | null;

type StoreStatus = "loading" | "ready" | "error";

export type ServiceInput = {
  id?: string;
  name: string;
  durationMin: number;
  price: number;
};

type Store = Data & {
  admin: boolean;
  login: (u: string, p: string) => Promise<void>;
  logout: () => Promise<void>;
  status: StoreStatus;
  reload: () => Promise<void>;
  toast: Toast;
  notify: (text: string, kind?: ToastKind) => void;
  saveRules: (r: DayRule[]) => Promise<boolean>;
  saveService: (s: ServiceInput) => Promise<boolean>;
  deleteService: (id: string) => Promise<boolean>;
  setServiceActive: (id: string, active: boolean) => Promise<boolean>;
  saveGeneral: (g: GeneralRules) => Promise<boolean>;
  cancelBooking: (id: string) => Promise<boolean>;
};

const PRIVATE_ROUTES: ReadonlySet<string> = new Set([
  "/admin",
  "/agenda",
  "/horarios",
  "/servicos",
  "/simulacao",
]);

const TOAST_DURATION_MS = 3600;
const FOCUS_REFETCH_COOLDOWN_MS = 15_000;

const INITIAL_DATA: Data = {
  rules: seedRules,
  services: seedServices,
  general: seedGeneral,
  appointments: [],
};

const EMPTY_FALLBACK_DATA: Data = {
  rules: seedRules,
  services: [],
  general: seedGeneral,
  appointments: [],
};

function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_ROUTES.has(pathname);
}

function areRulesEqual(previous: DayRule[], next: DayRule[]): boolean {
  return JSON.stringify(previous) === JSON.stringify(next);
}

function getSafeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(INITIAL_DATA);
  const [admin, setAdmin] = useState<boolean>(false);
  const [status, setStatus] = useState<StoreStatus>("loading");
  const [toast, setToast] = useState<Toast>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reloadPromiseRef = useRef<Promise<void> | null>(null);
  const pendingReloadRef = useRef<boolean>(false);
  const lastSyncAtRef = useRef<number>(0);

  const notify = useCallback((text: string, kind: ToastKind = "ok") => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }

    const id = Date.now();
    setToast({ id, text, kind });

    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, TOAST_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    if (reloadPromiseRef.current) {
      pendingReloadRef.current = true;
      return reloadPromiseRef.current;
    }

    const run = (async () => {
      try {
        do {
          pendingReloadRef.current = false;
          const session = await request<{ admin: boolean }>("session");
          const privateView =
            session.admin && isPrivateRoute(window.location.pathname);
          const next = await request<Data>(privateView ? "admin" : "public");

          setAdmin(session.admin);
          setData((old) => ({
            rules: areRulesEqual(old.rules, next.rules)
              ? old.rules
              : next.rules,
            services: next.services,
            general: next.general,
            appointments: next.appointments,
          }));
          setStatus("ready");
          lastSyncAtRef.current = Date.now();
        } while (pendingReloadRef.current);
      } catch {
        setStatus("error");
        setAdmin(false);
        setData(EMPTY_FALLBACK_DATA);
      } finally {
        pendingReloadRef.current = false;
        reloadPromiseRef.current = null;
      }
    })();

    reloadPromiseRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    void reload();

    const handleVisibilityChange = () => {
      const isVisible = document.visibilityState === "visible";
      const cooldownElapsed =
        Date.now() - lastSyncAtRef.current >= FOCUS_REFETCH_COOLDOWN_MS;

      if (isVisible && cooldownElapsed && !reloadPromiseRef.current) {
        void reload();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reload]);

  const login = useCallback(
    async (username: string, password: string) => {
      const normalizedUser = username.trim();
      if (!normalizedUser || !password) {
        throw new Error("Informe usuário e senha.");
      }

      try {
        await request("login", "POST", {
          username: normalizedUser,
          password,
        });
        await reload();
      } catch (error: unknown) {
        throw new Error(
          getSafeErrorMessage(error, "Não foi possível realizar o login."),
        );
      }
    },
    [reload],
  );

  const logout = useCallback(async () => {
    try {
      await request("logout", "POST", {});
    } catch (error: unknown) {
      notify(getSafeErrorMessage(error, "Erro ao encerrar a sessão."), "error");
    } finally {
      setAdmin(false);
      setData(EMPTY_FALLBACK_DATA);
      await reload();
    }
  }, [notify, reload]);

  const action = useCallback(
    async (path: string, method: string, body: unknown): Promise<boolean> => {
      try {
        await request(path, method, body);
        await reload();
        return true;
      } catch (error: unknown) {
        notify(getSafeErrorMessage(error, "Erro ao salvar."), "error");
        return false;
      }
    },
    [notify, reload],
  );

  const saveRules = useCallback(
    (rules: DayRule[]) => action("rules", "PUT", rules),
    [action],
  );
  const saveService = useCallback(
    (service: ServiceInput) => action("service", "POST", service),
    [action],
  );
  const deleteService = useCallback(
    (id: string) => action("service-delete", "POST", { id }),
    [action],
  );
  const setServiceActive = useCallback(
    (id: string, active: boolean) =>
      action("service-active", "PUT", { id, active }),
    [action],
  );
  const saveGeneral = useCallback(
    (general: GeneralRules) => action("general", "PUT", general),
    [action],
  );
  const cancelBooking = useCallback(
    (id: string) => action("cancel", "POST", { id }),
    [action],
  );

  const value = useMemo<Store>(
    () => ({
      ...data,
      admin,
      login,
      logout,
      status,
      reload,
      toast,
      notify,
      saveRules,
      saveService,
      deleteService,
      setServiceActive,
      saveGeneral,
      cancelBooking,
    }),
    [
      data,
      admin,
      login,
      logout,
      status,
      reload,
      toast,
      notify,
      saveRules,
      saveService,
      deleteService,
      setServiceActive,
      saveGeneral,
      cancelBooking,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const value = useContext(Ctx);
  if (!value) {
    throw new Error("useStore fora do StoreProvider");
  }
  return value;
}
