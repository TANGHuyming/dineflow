import type { FloorTable } from "@/types/Floor";
import type { Reservation } from "@/types/Reservation";

export const RESERVATION_HOLD_MINUTES = 90;

export type BookingConflictKind =
  | "table_conflict"
  | "table_capacity"
  | "guest_overlap"
  | "no_eligible_table"
  | "no_table_available";

export type BookingConflict = {
  kind: BookingConflictKind;
  message: string;
  conflictingReservation?: Reservation;
};

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isActiveReservation(
  r: Pick<Reservation, "status"> & Partial<Pick<Reservation, "date" | "time">>,
  now: Date = new Date(),
): boolean {
  if (r.status === "seated") return true;
  if (r.status !== "booked") return false;

  if (r.date && r.time) {
    const today = toLocalISODate(now);
    if (r.date < today) return false;
    if (r.date === today) {
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (toMinutes(r.time) + RESERVATION_HOLD_MINUTES <= nowMinutes) {
        return false;
      }
    }
  }

  return true;
}

export function timesOverlap(
  timeA: string,
  timeB: string,
  holdMinutes = RESERVATION_HOLD_MINUTES,
): boolean {
  return Math.abs(toMinutes(timeA) - toMinutes(timeB)) < holdMinutes;
}

function normalizePhone(phone?: string): string {
  return (phone ?? "").replace(/\D/g, "");
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function findTableConflict(
  reservations: Reservation[],
  tableId: string,
  date: string,
  time: string,
  excludeId?: string,
  now: Date = new Date(),
): Reservation | undefined {
  return reservations.find(
    (r) =>
      r.id !== excludeId &&
      isActiveReservation(r, now) &&
      r.tableId === tableId &&
      r.date === date &&
      timesOverlap(r.time, time),
  );
}

export function findGuestBookingConflict(
  reservations: Reservation[],
  candidate: {
    name: string;
    phone?: string;
    date: string;
    time: string;
  },
  excludeId?: string,
  now: Date = new Date(),
): Reservation | undefined {
  const candidatePhone = normalizePhone(candidate.phone);
  const candidateName = normalizeName(candidate.name);

  return reservations.find((r) => {
    if (
      r.id === excludeId ||
      !isActiveReservation(r, now) ||
      r.date !== candidate.date
    ) {
      return false;
    }
    if (!timesOverlap(r.time, candidate.time)) {
      return false;
    }

    const existingPhone = normalizePhone(r.phone);
    if (candidatePhone && existingPhone) {
      return candidatePhone === existingPhone;
    }

    return candidateName !== "" && normalizeName(r.name) === candidateName;
  });
}

export function findTableAssignmentConflict({
  reservations,
  tables,
  tableId,
  date,
  time,
  party,
  excludeId,
}: {
  reservations: Reservation[];
  tables?: FloorTable[];
  tableId: string | null | undefined;
  date: string;
  time: string;
  party: number;
  excludeId?: string;
}): BookingConflict | null {
  if (!tableId) return null;

  const tableClash = findTableConflict(
    reservations,
    tableId,
    date,
    time,
    excludeId,
  );
  if (tableClash) {
    return {
      kind: "table_conflict",
      message: `Table is already reserved for ${tableClash.name} at ${tableClash.time.slice(0, 5)}.`,
      conflictingReservation: tableClash,
    };
  }

  if (tables && tables.length > 0) {
    const table = tables.find((t) => t.id === tableId);
    if (table && table.seats < party) {
      return {
        kind: "table_capacity",
        message: `Table ${table.number} only seats ${table.seats}, which is too small for a party of ${party}.`,
      };
    }
  }

  return null;
}

export type TimeSlotAvailability = {
  overlappingCount: number;
  remainingTablesForParty: number | null;
};

export function getTimeSlotAvailability({
  reservations,
  tables,
  date,
  time,
  party,
  excludeId,
  now = new Date(),
}: {
  reservations: Reservation[];
  tables?: FloorTable[];
  date: string;
  time: string;
  party: number;
  excludeId?: string;
  now?: Date;
}): TimeSlotAvailability | null {
  const overlappingActive = reservations.filter(
    (r) =>
      r.id !== excludeId &&
      isActiveReservation(r, now) &&
      r.date === date &&
      timesOverlap(r.time, time),
  );

  if (overlappingActive.length === 0) return null;

  if (!tables || tables.length === 0) {
    return {
      overlappingCount: overlappingActive.length,
      remainingTablesForParty: null,
    };
  }

  const assignedTableIds = new Set(
    overlappingActive
      .map((r) => r.tableId)
      .filter((tid): tid is string => Boolean(tid)),
  );

  const availableSeats = tables
    .filter((t) => !t.id || !assignedTableIds.has(t.id))
    .map((t) => t.seats)
    .sort((a, b) => a - b);

  const unassignedParties = overlappingActive
    .filter((r) => !r.tableId)
    .map((r) => r.party)
    .sort((a, b) => b - a);

  for (const partySize of unassignedParties) {
    const idx = availableSeats.findIndex((seats) => seats >= partySize);
    if (idx !== -1) availableSeats.splice(idx, 1);
  }

  return {
    overlappingCount: overlappingActive.length,
    remainingTablesForParty: availableSeats.filter((s) => s >= party).length,
  };
}

export function findBookingConflict({
  reservations,
  tables,
  candidate,
  excludeId,
  now = new Date(),
}: {
  reservations: Reservation[];
  tables?: FloorTable[];
  candidate: {
    name: string;
    phone?: string;
    party: number;
    date: string;
    time: string;
    tableId?: string | null;
  };
  excludeId?: string;
  now?: Date;
}): BookingConflict | null {
  if (candidate.tableId) {
    const tableClash = findTableConflict(
      reservations,
      candidate.tableId,
      candidate.date,
      candidate.time,
      excludeId,
      now,
    );
    if (tableClash) {
      return {
        kind: "table_conflict",
        message: `Table is already reserved for ${tableClash.name} at ${tableClash.time.slice(0, 5)}.`,
        conflictingReservation: tableClash,
      };
    }

    if (tables && tables.length > 0) {
      const table = tables.find((t) => t.id === candidate.tableId);
      if (table && table.seats < candidate.party) {
        return {
          kind: "table_capacity",
          message: `Table ${table.number} only seats ${table.seats}, which is too small for a party of ${candidate.party}.`,
        };
      }
    }
  }

  const guestClash = findGuestBookingConflict(
    reservations,
    candidate,
    excludeId,
    now,
  );
  if (guestClash) {
    return {
      kind: "guest_overlap",
      message: `${guestClash.name} already has a reservation at ${guestClash.time.slice(0, 5)} on ${guestClash.date}.`,
      conflictingReservation: guestClash,
    };
  }

  if (tables && tables.length > 0 && !candidate.tableId) {
    const eligibleTables = tables.filter((t) => t.seats >= candidate.party);
    if (eligibleTables.length === 0) {
      return {
        kind: "no_eligible_table",
        message: `No table can accommodate a party of ${candidate.party}.`,
      };
    }

    const overlappingActive = reservations.filter(
      (r) =>
        r.id !== excludeId &&
        isActiveReservation(r, now) &&
        r.date === candidate.date &&
        timesOverlap(r.time, candidate.time),
    );

    const assignedTableIds = new Set(
      overlappingActive
        .map((r) => r.tableId)
        .filter((tid): tid is string => Boolean(tid)),
    );

    const freeTables = tables
      .filter((t) => !t.id || !assignedTableIds.has(t.id))
      .map((t) => t.seats)
      .sort((a, b) => a - b);

    const unassignedParties = [
      ...overlappingActive.filter((r) => !r.tableId).map((r) => r.party),
      candidate.party,
    ].sort((a, b) => b - a);

    // Greedily assign largest parties to smallest fitting free tables
    const availableSeats = [...freeTables];
    for (const partySize of unassignedParties) {
      const idx = availableSeats.findIndex((seats) => seats >= partySize);
      if (idx === -1) {
        return {
          kind: "no_table_available",
          message: `All tables for a party of ${candidate.party} are already booked around ${candidate.time.slice(0, 5)}.`,
        };
      }
      availableSeats.splice(idx, 1);
    }
  }

  return null;
}
