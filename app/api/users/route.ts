import { NextResponse } from "next/server";
import { unstable_cache, revalidateTag } from "next/cache";
import { or, and, eq, ilike } from "drizzle-orm";
const bcrypt = require("bcrypt");

import { db } from "@/lib/db/index";
import { users, userRoles } from "@/lib/db/schema";
import { CreateUserBody } from "@/types/User";
import { isAuthenticated } from "@/lib/auth/jwt";

export const USERS_CACHE_TAG = "users";

function sanitizeUser(row: any) {
  const { passwordHash, ...safe } = row;
  return safe;
}

const getCachedUsers = unstable_cache(
  async (q?: string, roleId?: string, status?: string) => {
    const conditions: any = [];

    if (q) {
      conditions.push(
        or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`)),
      );
    }

    if (status) {
      const isActive = status === "active";
      conditions.push(eq(users.isActive, isActive));
    } else {
      conditions.push(eq(users.isActive, true));
    }

    if (roleId) {
      conditions.push(eq(users.roleId, roleId));
    }

    const rows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
        role: userRoles.name,
        roleId: userRoles.id,
      })
      .from(users)
      .leftJoin(userRoles, eq(users.roleId, userRoles.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(users.createdAt);

    return rows.map(sanitizeUser);
  },
  ["users-list"],
  { tags: [USERS_CACHE_TAG], revalidate: 60 },
);

export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || undefined;
  const roleId = searchParams.get("roleId") || undefined;
  const status = searchParams.get("status") || undefined;

  const data = await getCachedUsers(q, roleId, status);

  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

export async function POST(req: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = (await req.json()) as Partial<CreateUserBody>;

    if (!body.name || !body.email || !body.password) {
      return NextResponse.json(
        { error: "name, email, and password are required" },
        { status: 400 },
      );
    }

    const email = body.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(body.password, 12);

    const inserted = await db
      .insert(users)
      .values({
        name: body.name.trim(),
        email,
        passwordHash,
        phone: body.phone?.trim(),
        roleId: body.roleId,
        isActive: body.isActive ?? true,
      })
      .returning();

    revalidateTag(USERS_CACHE_TAG, { expire: 0 });

    return NextResponse.json(sanitizeUser(inserted[0]), { status: 201 });
  } catch (error: any) {
    if (error?.code === "23505") {
      return NextResponse.json(
        { error: "Email already exists" },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { error: "Failed to create user" },
      { status: 500 },
    );
  }
}
