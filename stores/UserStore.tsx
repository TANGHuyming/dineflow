"use client";

import { toast } from "sonner";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  User,
  UserRole,
  UserStatus,
  CreateUserBody,
  UpdateUserBody,
} from "@/types/User";
import {
  getUsers,
  getUserRoles,
  createUser,
  updateUser,
  deleteUser,
} from "@/lib/api/users";

/* ------------------------------------------------------------------ */
/* Types & Helpers                                                    */
/* ------------------------------------------------------------------ */
export const STATUS_LABEL: Record<UserStatus, string> = {
  active: "Active",
  disabled: "Disabled",
};

export const statusBadge: Record<UserStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  disabled: "bg-slate-500/15 text-slate-700 dark:text-slate-400",
};

export const roleBadge: Record<string, string> = {
  owner: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  manager: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-400",
  staff: "bg-slate-500/15 text-slate-700 dark:text-slate-400",
};

export const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-cyan-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-sky-500",
];

export function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/* ------------------------------------------------------------------ */
/* Context                                                            */
/* ------------------------------------------------------------------ */
type UserContextValue = {
  users: User[];
  userRoles: UserRole[];
  loading: boolean;
  loadData: (params?: any, isSilent?: boolean) => Promise<void>;
  addUser: (input: CreateUserBody) => Promise<User | void>;
  updateUserRecord: (id: string, input: UpdateUserBody) => Promise<User | void>;
  removeUser: (id: string) => Promise<void>;
};

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [userRoles, setUserRoles] = useState<UserRole[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(
    async (params?: any, isSilent: boolean = false) => {
      if (!isSilent) {
        setLoading(true);
      }
      try {
        const [fetchedUsers, roles] = await Promise.all([
          getUsers(params),
          getUserRoles(),
        ]);
        setUsers(fetchedUsers);
        setUserRoles(roles);
      } catch (error) {
        console.error("Failed to fetch users:", error);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const addUser = useCallback(
    async (input: CreateUserBody): Promise<User | void> => {
      try {
        const saved = await createUser(input);
        setUsers((prev) => [...prev, saved]);
        toast.success(`User ${saved.name} created successfully.`);
        return saved;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to create user. Please try again.",
        );
      }
    },
    [],
  );

  const updateUserRecord = useCallback(
    async (id: string, input: UpdateUserBody): Promise<User | void> => {
      try {
        const updated = await updateUser(id, input);
        setUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
        toast.success(`User ${updated.name} updated successfully.`);
        return updated;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to update user. Please try again.",
        );
      }
    },
    [],
  );

  const removeUser = useCallback(async (id: string): Promise<void> => {
    try {
      await deleteUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      toast.success(`User deleted successfully.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to delete user. Please try again.",
      );
    }
  }, []);

  const value = useMemo(
    () => ({
      users,
      userRoles,
      loading,
      loadData,
      addUser,
      updateUserRecord,
      removeUser,
    }),
    [
      users,
      userRoles,
      loading,
      loadData,
      addUser,
      updateUserRecord,
      removeUser,
    ],
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUsersStore() {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error("useUsersStore must be used inside <UserProvider>");
  }
  return ctx;
}
