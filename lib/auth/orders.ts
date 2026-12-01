import "server-only";

import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { verifyToken } from "@/lib/auth/jwt";
import { db } from "@/lib/db/index";
import { userRoles, users } from "@/lib/db/schema";

export class OrderAccessError extends Error {
  readonly status = 401;
}

async function getActiveOrderUser() {
  const token = (await cookies()).get("auth_token")?.value;
  const payload = token ? await verifyToken(token) : null;
  if (typeof payload?.id !== "string") return null;
  const [user] = await db
    .select({ id: users.id, isActive: users.isActive, role: userRoles.name })
    .from(users)
    .leftJoin(userRoles, eq(users.roleId, userRoles.id))
    .where(and(eq(users.id, payload.id), eq(users.isActive, true)))
    .limit(1);
  return user ?? null;
}

export async function canReadKitchenNotes() {
  const user = await getActiveOrderUser();
  return ["staff", "manager", "owner"].includes(user?.role?.toLowerCase() ?? "");
}

export async function requireOrderStaff() {
  const user = await getActiveOrderUser();
  if (!user) {
    throw new OrderAccessError("Please sign in to manage kitchen orders.");
  }
  return { id: user.id, isActive: user.isActive };
}
