import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  notifications,
  notificationTypeEnum,
  notificationUsers,
} from "@/lib/db/schema";
import { createNotifications } from "@/lib/db/notifications";
import { getActiveUser } from "@/lib/auth/active-user";

export async function GET(req: Request) {
  const user = await getActiveUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  if (user.role?.toLowerCase() === "guest") {
    return NextResponse.json({
      notifications: [],
      unreadCount: 0,
    });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const limit = Math.min(
    Math.max(Number(searchParams.get("limit")) || 20, 1),
    100,
  );

  const where =
    status === "unread" || status === "read"
      ? and(
          eq(notificationUsers.userId, user.id),
          eq(notificationUsers.status, status),
        )
      : eq(notificationUsers.userId, user.id);

  const [rows, [unread]] = await Promise.all([
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        message: notifications.message,
        type: notifications.type,
        status: notificationUsers.status,
        createdAt: notifications.createdAt,
        updatedAt: notifications.updatedAt,
      })
      .from(notificationUsers)
      .innerJoin(
        notifications,
        eq(notificationUsers.notificationId, notifications.id),
      )
      .where(where)
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    db
      .select({ value: count() })
      .from(notificationUsers)
      .where(
        and(
          eq(notificationUsers.userId, user.id),
          eq(notificationUsers.status, "unread"),
        ),
      ),
  ]);

  return NextResponse.json({
    notifications: rows,
    unreadCount: unread?.value ?? 0,
  });
}

// Create new notification
export async function POST(req: Request) {
  const user = await getActiveUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body" },
      { status: 400 },
    );
  }

  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const type = body?.type;

  const errors: Record<string, string> = {};

  if (!title) errors.title = "Title is required.";
  else if (title.length > 255)
    errors.title = "Title must be 255 characters or fewer.";

  if (!message) errors.message = "Message is required.";

  if (!notificationTypeEnum.enumValues.includes(type))
    errors.type = "Invalid notification type.";

  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ success: false, errors }, { status: 400 });
  }

  const [created] = await createNotifications([{ title, message, type }]);

  return NextResponse.json(
    { success: true, notification: { ...created, status: "unread" } },
    { status: 201 },
  );
}

// Mark all as read
export async function PATCH() {
  const user = await getActiveUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  await db
    .update(notificationUsers)
    .set({ status: "read" })
    .where(
      and(
        eq(notificationUsers.userId, user.id),
        eq(notificationUsers.status, "unread"),
      ),
    );

  return NextResponse.json({ success: true });
}
