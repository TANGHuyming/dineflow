import { getActiveUser } from "@/lib/auth/active-user";

export class OrderAccessError extends Error {
  readonly status = 401;
}

export async function canReadKitchenNotes() {
  const user = await getActiveUser();
  return ["staff", "manager", "owner"].includes(user?.role?.toLowerCase() ?? "");
}

export async function requireOrderStaff() {
  const user = await getActiveUser();
  if (!user) {
    throw new OrderAccessError("Please sign in to manage kitchen orders.");
  }
  return { id: user.id, isActive: user.isActive };
}
