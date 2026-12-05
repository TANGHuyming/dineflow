/** @jest-environment node */
import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import {
  findBookingConflict,
  findGuestBookingConflict,
  findTableConflict,
  getTimeSlotAvailability,
  timesOverlap,
} from "@/lib/reservations/conflicts";
import type { FloorTable } from "@/types/Floor";
import type { Reservation } from "@/types/Reservation";

const mockSelectWhere = jest.fn<() => Promise<unknown[]>>();
const mockSelectFrom = jest.fn<() => unknown>();
const mockInsertReturning = jest.fn<() => Promise<unknown[]>>();
const mockUpdateReturning = jest.fn<() => Promise<unknown[]>>();

const mockTx = {
  select: jest.fn(() => ({
    from: mockSelectFrom,
  })),
  insert: jest.fn(() => ({
    values: jest.fn(() => ({
      returning: mockInsertReturning,
    })),
  })),
  update: jest.fn(() => ({
    set: jest.fn(() => ({
      where: jest.fn(() => ({
        returning: mockUpdateReturning,
      })),
    })),
  })),
};

jest.mock("@/lib/db/index", () => ({
  db: {
    transaction: jest.fn(async (cb: (tx: typeof mockTx) => unknown) =>
      cb(mockTx),
    ),
  },
}));

jest.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: jest.fn(),
}));

const mockIsAuthenticated = jest.fn<() => Promise<boolean>>();
jest.mock("@/lib/auth/jwt", () => ({
  isAuthenticated: () => mockIsAuthenticated(),
}));

import { POST, PUT } from "@/app/api/reservations/route";

const tables: FloorTable[] = [
  {
    id: "t1",
    number: 1,
    seats: 2,
    zone: "Main Hall",
    status: "free",
    guests: 0,
    shape: "round",
    x: 10,
    y: 10,
  },
  {
    id: "t2",
    number: 2,
    seats: 4,
    zone: "Main Hall",
    status: "free",
    guests: 0,
    shape: "rect",
    x: 20,
    y: 20,
  },
];

const existing: Reservation[] = [
  {
    id: "r1",
    name: "Alice Smith",
    phone: "555-123-4567",
    party: 2,
    date: "2026-12-10",
    time: "18:00",
    notes: "",
    status: "booked",
    tableId: "t1",
  },
  {
    id: "r2",
    name: "Bob Jones",
    phone: "555-999-0000",
    party: 4,
    date: "2026-12-10",
    time: "19:00",
    notes: "",
    status: "cancelled",
    tableId: "t2",
  },
];

describe("Booking conflict checker", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthenticated.mockResolvedValue(true);
  });

  test("timesOverlap enforces the 90-minute hold window", () => {
    expect(timesOverlap("18:00", "19:29")).toBe(true);
    expect(timesOverlap("18:00", "19:30")).toBe(false);
    expect(timesOverlap("18:00", "16:31")).toBe(true);
    expect(timesOverlap("18:00", "16:30")).toBe(false);
  });

  test("findTableConflict detects active clashes and ignores cancelled or excluded reservations", () => {
    expect(findTableConflict(existing, "t1", "2026-12-10", "18:30")?.id).toBe(
      "r1",
    );
    expect(
      findTableConflict(existing, "t1", "2026-12-10", "18:30", "r1"),
    ).toBeUndefined();
    expect(
      findTableConflict(existing, "t2", "2026-12-10", "19:00"),
    ).toBeUndefined();
  });

  test("findGuestBookingConflict detects overlapping bookings by phone or name", () => {
    expect(
      findGuestBookingConflict(existing, {
        name: "Someone Else",
        phone: "(555) 123-4567",
        date: "2026-12-10",
        time: "18:45",
      })?.id,
    ).toBe("r1");

    expect(
      findGuestBookingConflict(existing, {
        name: "  alice smith ",
        date: "2026-12-10",
        time: "18:45",
      })?.id,
    ).toBe("r1");

    expect(
      findGuestBookingConflict(existing, {
        name: "Alice Smith",
        date: "2026-12-10",
        time: "19:30",
      }),
    ).toBeUndefined();
  });

  test("findBookingConflict checks table capacity, table clash, guest overlap, and available tables", () => {
    expect(
      findBookingConflict({
        reservations: existing,
        tables,
        candidate: {
          name: "Charlie",
          party: 4,
          date: "2026-12-10",
          time: "20:00",
          tableId: "t1",
        },
      })?.kind,
    ).toBe("table_capacity");

    expect(
      findBookingConflict({
        reservations: existing,
        tables,
        candidate: {
          name: "Charlie",
          party: 6,
          date: "2026-12-10",
          time: "18:00",
        },
      })?.kind,
    ).toBe("no_eligible_table");

    // t1 is booked at 18:00 and t2 is booked at 18:15 -> no table left for party of 2
    const fullReservations: Reservation[] = [
      ...existing,
      {
        id: "r3",
        name: "Dana",
        phone: "555-222-3333",
        party: 4,
        date: "2026-12-10",
        time: "18:15",
        notes: "",
        status: "booked",
        tableId: "t2",
      },
    ];
    expect(
      findBookingConflict({
        reservations: fullReservations,
        tables,
        candidate: {
          name: "Eve",
          party: 2,
          date: "2026-12-10",
          time: "18:30",
        },
      })?.kind,
    ).toBe("no_table_available");
  });

  test("POST /api/reservations returns 409 when booking conflicts", async () => {
    mockSelectFrom
      .mockReturnValueOnce({
        where: mockSelectWhere.mockResolvedValueOnce([existing[0]]),
      })
      .mockResolvedValueOnce(tables as never);

    const res = await POST(
      new Request("http://localhost/api/reservations", {
        method: "POST",
        body: JSON.stringify({
          name: "Alice Smith",
          phone: "555-123-4567",
          party: 2,
          date: "2026-12-10",
          time: "18:30",
        }),
      }),
    );

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe("guest_overlap");
  });

  test("PUT /api/reservations returns 409 when assigning a conflicting table", async () => {
    mockSelectFrom
      .mockReturnValueOnce({
        where: jest.fn(() => ({
          limit: jest.fn<() => Promise<unknown[]>>().mockResolvedValueOnce([
            {
              id: "r3",
              name: "Charlie",
              phone: "555-888-7777",
              party: 2,
              date: "2026-12-10",
              time: "18:30",
              status: "booked",
              tableId: null,
            },
          ]),
        })),
      })
      .mockReturnValueOnce({
        where: mockSelectWhere.mockResolvedValueOnce([existing[0]]),
      })
      .mockResolvedValueOnce(tables as never);

    const res = await PUT(
      new Request("http://localhost/api/reservations", {
        method: "PUT",
        body: JSON.stringify({
          id: "r3",
          tableId: "t1",
        }),
      }),
    );

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe("table_conflict");
  });

  test("PUT /api/reservations allows unassigning a table (tableId: null)", async () => {
    mockSelectFrom
      .mockReturnValueOnce({
        where: jest.fn(() => ({
          limit: jest.fn<() => Promise<unknown[]>>().mockResolvedValueOnce([
            {
              id: "r3",
              name: "Charlie",
              phone: "555-888-7777",
              party: 8,
              date: "2026-12-10",
              time: "18:30",
              status: "booked",
              tableId: "t1",
            },
          ]),
        })),
      })
      .mockReturnValueOnce({
        where: mockSelectWhere.mockResolvedValueOnce([existing[0]]),
      })
      .mockResolvedValueOnce(tables as never);

    mockUpdateReturning.mockResolvedValueOnce([
      {
        id: "r3",
        name: "Charlie",
        party: 8,
        date: "2026-12-10",
        time: "18:30",
        status: "booked",
        tableId: null,
      },
    ]);

    const res = await PUT(
      new Request("http://localhost/api/reservations", {
        method: "PUT",
        body: JSON.stringify({
          id: "r3",
          tableId: null,
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.reservation.tableId).toBeNull();
  });

  test("findBookingConflict accounts for unassigned overlapping reservations exhausting capacity", () => {
    const withUnassigned: Reservation[] = [
      ...existing,
      {
        id: "r4",
        name: "Frank",
        phone: "555-333-4444",
        party: 4,
        date: "2026-12-10",
        time: "18:15",
        notes: "",
        status: "booked",
        tableId: null,
      },
    ];

    expect(
      findBookingConflict({
        reservations: withUnassigned,
        tables,
        candidate: {
          name: "Grace",
          phone: "555-444-5555",
          party: 4,
          date: "2026-12-10",
          time: "18:30",
        },
      })?.kind,
    ).toBe("no_table_available");
  });

  test("getTimeSlotAvailability reports overlapping bookings and remaining tables", () => {
    expect(
      getTimeSlotAvailability({
        reservations: existing,
        tables,
        date: "2026-12-10",
        time: "19:00",
        party: 2,
      }),
    ).toEqual({
      overlappingCount: 1,
      remainingTablesForParty: 1,
    });

    expect(
      getTimeSlotAvailability({
        reservations: existing,
        tables,
        date: "2026-12-10",
        time: "21:00",
        party: 2,
      }),
    ).toBeNull();
  });

  test("ignores past unseated booked reservations while keeping seated ones active", () => {
    const pastNow = new Date(2026, 11, 10, 20, 0, 0); // 2026-12-10 20:00 local
    // r1 is booked at 18:00 (hold ended at 19:30 <= 20:00) -> ignored
    expect(
      getTimeSlotAvailability({
        reservations: existing,
        tables,
        date: "2026-12-10",
        time: "19:00",
        party: 2,
        now: pastNow,
      }),
    ).toBeNull();

    // Seated reservation at 18:00 is still active
    const seatedList: Reservation[] = [
      { ...existing[0], status: "seated" },
    ];
    expect(
      getTimeSlotAvailability({
        reservations: seatedList,
        tables,
        date: "2026-12-10",
        time: "19:00",
        party: 2,
        now: pastNow,
      }),
    ).toEqual({
      overlappingCount: 1,
      remainingTablesForParty: 1,
    });
  });
});
