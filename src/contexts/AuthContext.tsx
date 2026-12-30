import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { useIdleSessionSignOut } from "../hooks/useIdleSessionSignOut";

type AuthState = {
  session: Session | null;
  user: User | null;
  permissions: string[];
  /** false hasta la primera respuesta de permisos del usuario actual. */
  permissionsReady: boolean;
  loading: boolean;
  refreshPermissions: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [permissionsFor, setPermissionsFor] = useState<string | null>(null);

  const userId = session?.user?.id ?? null;
  const userIdRef = useRef<string | null>(null);

  const loadPermissions = useCallback(async () => {
    const forUser = userIdRef.current;
    if (!forUser) return;
    const { data, error } = await supabase.rpc("get_my_permissions");
    if (userIdRef.current !== forUser) return;
    /* Si falla un refresco puntual se conservan los permisos ya cargados. */
    if (error) console.error("get_my_permissions", error);
    else setPermissions(Array.isArray(data) ? data : []);
    setPermissionsFor(forUser);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    /* Supabase emite INITIAL_SESSION al suscribirse: no hace falta un getSession() aparte. */
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      const nextUserId = s?.user?.id ?? null;
      if (userIdRef.current !== nextUserId) {
        userIdRef.current = nextUserId;
        setPermissions([]);
        setPermissionsFor(null);
      }
      /* Al volver a la pestaña llega el mismo token: se conserva el objeto para no redibujar toda la app. */
      setSession((prev) => (prev && s && prev.access_token === s.access_token ? prev : s));
      setLoading(false);
      if (s) void loadPermissions();
    });

    return () => subscription.unsubscribe();
  }, [loadPermissions]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setPermissions([]);
  }, []);

  useIdleSessionSignOut(Boolean(session) && isSupabaseConfigured, signOut);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      permissions,
      permissionsReady: userId !== null && permissionsFor === userId,
      loading,
      refreshPermissions: loadPermissions,
      signOut,
    }),
    [session, userId, permissions, permissionsFor, loading, loadPermissions, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth dentro de AuthProvider");
  return ctx;
}
