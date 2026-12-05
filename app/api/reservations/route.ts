import { NextResponse } from "next/server";
import { unstable_cache, revalidateTag } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { floorTables, reservations } from "@/lib/db/schema";
import { isAuthenticated } from "@/lib/auth/jwt";
import {
  findBookingConflict,
  findTableAssignmentConflict,
  isActiveReservation,
} from "@/lib/reservations/conflicts";
import type { FloorTable } from "@/types/Floor";
import type { Reservation } from "@/types/Reservation";

class BookingConflictError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
    this.name = "BookingConflictError";
  }
}

class ReservationNotFoundError extends Error {
  constructor() {
    super("Reservation not found");
    this.name = "ReservationNotFoundError";
  }
}

export const RESERVATIONS_CACHE_TAG = "reservations";

const getCachedReservations = unstable_cache(
  async () => db.select().from(reservations),
  ["reservations-route"],
  { tags: [RESERVATIONS_CACHE_TAG], revalidate: 300 }, // Revalidates every 5 mins or on reservation mutation
);

export async function GET() {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const allReservations = await getCachedReservations();

    return NextResponse.json({ success: true, reservations: allReservations });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }
    const body = await request.json();
    const { name, phone, party, date, time, notes } = body;

    // Use db transactions
    const newRes = await db.transaction(async (tx) => {
      const [sameDayActive, allTables] = await Promise.all([
        tx
          .select()
          .from(reservations)
          .where(
            and(
              eq(reservations.date, date),
              inArray(reservations.status, ["booked", "seated"]),
            ),
          ),
        tx.select().from(floorTables),
      ]);

      const conflict = findBookingConflict({
        reservations: sameDayActive as unknown as Reservation[],
        tables: allTables as unknown as FloorTable[],
        candidate: {
          name: String(name ?? ""),
          phone: phone ? String(phone) : "",
          party: Number(party),
          date,
          time,
          tableId: body.tableId ?? null,
        },
      });

      if (conflict) {
        throw new BookingConflictError(conflict.message, conflict.kind);
      }

      const [reservation] = await tx
        .insert(reservations)
        .values({
          name,
          phone: phone || "",
          party: Number(party),
          date,
          time,
          notes: notes || "",
          status: "booked",
          tableId: body.tableId ?? null,
        })
        .returning();

      return reservation;
    });

    // Revalidate only AFTER the transaction has committed
    revalidateTag(RESERVATIONS_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true, reservation: newRes });
  } catch (error: any) {
    if (error instanceof BookingConflictError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }
    const body = await request.json();
    const { id, ...patch } = body;

    if (!id)
      return NextResponse.json(
        { success: false, error: "ID required" },
        { status: 400 },
      );

    const updateData: Record<string, any> = { updatedAt: sql`NOW()` };
    if (patch.name !== undefined) updateData.name = patch.name;
    if (patch.phone !== undefined) updateData.phone = patch.phone;
    if (patch.party !== undefined) updateData.party = Number(patch.party);
    if (patch.date !== undefined) updateData.date = patch.date;
    if (patch.time !== undefined) updateData.time = patch.time;
    if (patch.notes !== undefined) updateData.notes = patch.notes;
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.tableId !== undefined) updateData.tableId = patch.tableId;

    // Use db transaction
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.id, id))
        .limit(1);

      if (!existing) {
        throw new ReservationNotFoundError();
      }

      const mergedStatus = patch.status ?? existing.status;
      const mergedDate = patch.date ?? existing.date;
      const mergedTime = patch.time ?? existing.time;
      const mergedName = patch.name ?? existing.name;
      const mergedPhone = patch.phone ?? existing.phone;
      const mergedParty =
        patch.party !== undefined ? Number(patch.party) : existing.party;
      const mergedTableId =
        patch.tableId !== undefined ? patch.tableId : existing.tableId;

      const isTableAssignmentOnly =
        patch.tableId !== undefined &&
        patch.name === undefined &&
        patch.phone === undefined &&
        patch.party === undefined &&
        patch.date === undefined &&
        patch.time === undefined &&
        patch.status === undefined;

      if (isActiveReservation({ status: mergedStatus })) {
        const [sameDayActive, allTables] = await Promise.all([
          tx
            .select()
            .from(reservations)
            .where(
              and(
                eq(reservations.date, mergedDate),
                inArray(reservations.status, ["booked", "seated"]),
              ),
            ),
          tx.select().from(floorTables),
        ]);

        const conflict = isTableAssignmentOnly
          ? findTableAssignmentConflict({
              reservations: sameDayActive as unknown as Reservation[],
              tables: allTables as unknown as FloorTable[],
              tableId: mergedTableId,
              date: String(mergedDate),
              time: String(mergedTime),
              party: mergedParty,
              excludeId: id,
            })
          : findBookingConflict({
              reservations: sameDayActive as unknown as Reservation[],
              tables: allTables as unknown as FloorTable[],
              candidate: {
                name: String(mergedName),
                phone: String(mergedPhone ?? ""),
                party: mergedParty,
                date: String(mergedDate),
                time: String(mergedTime),
                tableId: mergedTableId,
              },
              excludeId: id,
            });

        if (conflict) {
          throw new BookingConflictError(conflict.message, conflict.kind);
        }
      }

      const [reservation] = await tx
        .update(reservations)
        .set(updateData)
        .where(eq(reservations.id, id))
        .returning();

      return reservation;
    });

    // Revalidate only AFTER the transaction has committed
    revalidateTag(RESERVATIONS_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true, reservation: updated });
  } catch (error: any) {
    if (error instanceof ReservationNotFoundError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 404 },
      );
    }
    if (error instanceof BookingConflictError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id)
      return NextResponse.json(
        { success: false, error: "ID required" },
        { status: 400 },
      );

    await db.delete(reservations).where(eq(reservations.id, id));

    // Revalidate only AFTER the delete
    revalidateTag(RESERVATIONS_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}
