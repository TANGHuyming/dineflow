import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { notificationUsers } from "@/lib/db/schema";
import { getActiveUser } from "@/lib/auth/active-user";

// Mark one as read
export async function PATCH(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getActiveUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { id } = await params;
  const [updated] = await db
    .update(notificationUsers)
    .set({ status: "read" })
    .where(
      and(
        eq(notificationUsers.notificationId, id),
        eq(notificationUsers.userId, user.id),
      ),
    )
    .returning({ id: notificationUsers.notificationId });

  if (!updated) {
    return NextResponse.json(
      { success: false, error: "Not found" },
      { status: 404 },
    );
  }

  return NextResponse.json({ success: true });
}
