import "server-only";

import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { verifyToken } from "@/lib/auth/jwt";
import { db } from "@/lib/db/index";
import { userRoles, users } from "@/lib/db/schema";

export async function getActiveUser() {
  const token = (await cookies()).get("auth_token")?.value;
  const payload = token ? await verifyToken(token) : null;
  if (typeof payload?.id !== "string") return null;
  const [user] = await db
    .select({ id: users.id, isActive: users.isActive, role: userRoles.name })
    .from(users)
    .leftJoin(userRoles, eq(users.roleId, userRoles.id))
    .where(eq(users.id, payload.id))
    .limit(1);
  return user?.isActive ? user : null;
}
