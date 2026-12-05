import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  notifications,
  notificationUsers,
  userRoles,
  users,
} from "@/lib/db/schema";
import type { NotificationType } from "@/types/Notification";

export type CreateNotificationInput = {
  title: string;
  message: string;
  type: NotificationType;
};

const INVENTORY_NOTIFICATION_TYPES = new Set<NotificationType>([
  "inventory_alert",
  "low_stock_alert",
  "out_of_stock_alert",
]);

const INVENTORY_RECIPIENT_ROLES = ["owner", "manager"] as const;
const GENERAL_RECIPIENT_ROLES = ["owner", "manager", "staff"] as const;

export function getRecipientRolesForNotificationType(
  type: NotificationType,
): readonly string[] {
  return INVENTORY_NOTIFICATION_TYPES.has(type)
    ? INVENTORY_RECIPIENT_ROLES
    : GENERAL_RECIPIENT_ROLES;
}

type DbExecutor =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertNotificationsWithRecipients(
  tx: DbExecutor,
  items: CreateNotificationInput[],
) {
  if (items.length === 0) return [];

  const created = await tx.insert(notifications).values(items).returning();

  const recipients = await tx
    .select({
      id: users.id,
      role: userRoles.name,
    })
    .from(users)
    .innerJoin(userRoles, eq(users.roleId, userRoles.id))
    .where(
      and(
        eq(users.isActive, true),
        inArray(sql`lower(${userRoles.name})`, [...GENERAL_RECIPIENT_ROLES]),
      ),
    );

  const pivotRows: {
    notificationId: string;
    userId: string;
    status: "unread";
  }[] = [];

  for (const notification of created) {
    const allowedRoles = getRecipientRolesForNotificationType(
      notification.type,
    );
    for (const recipient of recipients) {
      if (allowedRoles.includes(recipient.role.toLowerCase())) {
        pivotRows.push({
          notificationId: notification.id,
          userId: recipient.id,
          status: "unread",
        });
      }
    }
  }

  if (pivotRows.length > 0) {
    await tx.insert(notificationUsers).values(pivotRows);
  }

  return created;
}

/**
 * Inserts notifications and populates per-user recipient rows in notification_users
 * based on notification type and user role (excluding guests, and excluding staff
 * from inventory alerts).
 */
export async function createNotifications(
  items: CreateNotificationInput[],
  executor?: DbExecutor,
) {
  if (items.length === 0) return [];
  if (executor) {
    return insertNotificationsWithRecipients(executor, items);
  }
  return db.transaction((tx) => insertNotificationsWithRecipients(tx, items));
}
