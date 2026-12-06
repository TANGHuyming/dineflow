"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Role, AuthUser, Credentials, LoginResult } from "@/types/Auth";
import { login as apiLogin, logout as apiLogout } from "@/lib/api/users"; // Import your API helper
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/* Roles                                                             */
/* ------------------------------------------------------------------ */
export const ROLE_LABEL: Record<string, string> = {
  guest: "Guest",
  staff: "Staff",
  manager: "Manager",
  owner: "Owner",
};

/** Where each role lands after signing in. Adjust to your routes. */
export const ROLE_HOME: Record<string, string> = {
  guest: "/order",
  staff: "/order",
  manager: "/",
  owner: "/",
};

const GUEST: AuthUser = {
  id: "guest",
  name: "Guest",
  role: "guest",
};

/* ------------------------------------------------------------------ */
/* Context                                                           */
/* ------------------------------------------------------------------ */
type AuthContextValue = {
  user: AuthUser | null;
  login: (credentials: Credentials) => Promise<LoginResult>;
  continueAsGuest: () => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;
  const pathname = usePathname();

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();

      if (data.success && data.user) {
        const nextUser: AuthUser = {
          id: data.user.id,
          name: data.user.name,
          role: data.user.role,
        };
        setUser((prev) =>
          prev &&
          prev.id === nextUser.id &&
          prev.name === nextUser.name &&
          prev.role === nextUser.role
            ? prev
            : nextUser,
        );
      } else if (data.success && !data.user) {
        if (userRef.current && userRef.current.role !== "guest") {
          userRef.current = null;
          setUser(null);
          const currentPath = window.location.pathname;
          if (
            currentPath !== "/login" &&
            currentPath !== "/order" &&
            !currentPath.startsWith("/order/")
          ) {
            window.location.assign("/login");
          }
        }
      }
    } catch (err) {
      console.error("Failed to restore session", err);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession, pathname]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkSession();
      }
    };
    const handleFocus = () => {
      checkSession();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkSession]);

  async function login({ email, password }: Credentials): Promise<LoginResult> {
    try {
      const data = await apiLogin({ email, password });

      if (data.success && data.user) {
        const signedIn: AuthUser = {
          id: data.user.id,
          name: data.user.name,
          role: data.user.role,
        };
        setUser(signedIn);
        toast.success(`Welcome back, ${signedIn.name}!`);
        return { ok: true, user: signedIn };
      }

      throw new Error(data.error || "Incorrect email or password.");
    } catch (err: any) {
      toast.error(err.message || "Login failed. Please try again.");
      return {
        ok: false,
        error: err.message || "Login failed. Please try again.",
      };
    }
  }

  const continueAsGuest = () => setUser(GUEST);

  const logout = async () => {
    try {
      await apiLogout();
      toast.success("Logged out successfully.");
    } catch {
      toast.error("Logout failed. Please try again.");
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, continueAsGuest, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
