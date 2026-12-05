/** @jest-environment node */
import { beforeEach, describe, expect, jest, test } from "@jest/globals";

const mockInsertValues = jest.fn();
const mockInsertReturning = jest.fn<() => Promise<unknown[]>>();
const mockUpdateSet = jest.fn();
const mockUpdateWhere = jest.fn();
const mockUpdateReturning = jest.fn<() => Promise<unknown[]>>();
const mockSelectFrom = jest.fn();

const mockTx = {
  insert: jest.fn(() => ({
    values: mockInsertValues.mockImplementation(() => ({
      returning: mockInsertReturning,
    })),
  })),
  select: jest.fn(() => ({
    from: mockSelectFrom,
  })),
};

jest.mock("@/lib/db", () => ({
  db: {
    transaction: jest.fn(async (cb: (tx: typeof mockTx) => unknown) =>
      cb(mockTx),
    ),
    select: jest.fn(() => ({
      from: mockSelectFrom,
    })),
    update: jest.fn(() => ({
      set: mockUpdateSet.mockImplementation(() => ({
        where: mockUpdateWhere.mockImplementation(() => ({
          returning: mockUpdateReturning,
        })),
      })),
    })),
  },
}));

const mockGetActiveUser = jest.fn<() => Promise<unknown>>();
jest.mock("@/lib/auth/active-user", () => ({
  getActiveUser: () => mockGetActiveUser(),
}));

import {
  createNotifications,
  getRecipientRolesForNotificationType,
} from "@/lib/db/notifications";
import { GET, PATCH as PATCH_ALL } from "@/app/api/notifications/route";
import { PATCH as PATCH_ONE } from "@/app/api/notifications/[id]/route";

describe("Notifications many-to-many & role targeting", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("getRecipientRolesForNotificationType excludes staff from inventory alerts and excludes guest from all", () => {
    expect(getRecipientRolesForNotificationType("inventory_alert")).toEqual([
      "owner",
      "manager",
    ]);
    expect(getRecipientRolesForNotificationType("low_stock_alert")).toEqual([
      "owner",
      "manager",
    ]);
    expect(getRecipientRolesForNotificationType("out_of_stock_alert")).toEqual([
      "owner",
      "manager",
    ]);

    expect(getRecipientRolesForNotificationType("order_update")).toEqual([
      "owner",
      "manager",
      "staff",
    ]);
    expect(getRecipientRolesForNotificationType("order_cancelled")).toEqual([
      "owner",
      "manager",
      "staff",
    ]);
    expect(getRecipientRolesForNotificationType("reservation_update")).toEqual([
      "owner",
      "manager",
      "staff",
    ]);
    expect(
      getRecipientRolesForNotificationType("reservation_cancelled"),
    ).toEqual(["owner", "manager", "staff"]);
  });

  test("createNotifications populates notification_users only for eligible roles", async () => {
    mockInsertReturning.mockResolvedValueOnce([
      {
        id: "notif-inv",
        title: "Low stock",
        message: "Salmon is low",
        type: "low_stock_alert",
      },
      {
        id: "notif-ord",
        title: "Order cancelled",
        message: "Table 2 cancelled",
        type: "order_cancelled",
      },
    ]);

    mockSelectFrom.mockReturnValueOnce({
      innerJoin: jest.fn(() => ({
        where: jest.fn().mockResolvedValueOnce([
          { id: "u-owner", role: "Owner" },
          { id: "u-manager", role: "Manager" },
          { id: "u-staff", role: "Staff" },
        ] as never),
      })),
    });

    await createNotifications([
      { title: "Low stock", message: "Salmon is low", type: "low_stock_alert" },
      {
        title: "Order cancelled",
        message: "Table 2 cancelled",
        type: "order_cancelled",
      },
    ]);

    expect(mockTx.insert).toHaveBeenCalledTimes(2);
    expect(mockInsertValues).toHaveBeenNthCalledWith(2, [
      { notificationId: "notif-inv", userId: "u-owner", status: "unread" },
      { notificationId: "notif-inv", userId: "u-manager", status: "unread" },
      { notificationId: "notif-ord", userId: "u-owner", status: "unread" },
      { notificationId: "notif-ord", userId: "u-manager", status: "unread" },
      { notificationId: "notif-ord", userId: "u-staff", status: "unread" },
    ]);
  });

  test("GET /api/notifications returns 401 when unauthenticated and empty for guest", async () => {
    mockGetActiveUser.mockResolvedValueOnce(null);
    const unauthRes = await GET(
      new Request("http://localhost/api/notifications"),
    );
    expect(unauthRes.status).toBe(401);

    mockGetActiveUser.mockResolvedValueOnce({
      id: "u-guest",
      isActive: true,
      role: "guest",
    });
    const guestRes = await GET(
      new Request("http://localhost/api/notifications"),
    );
    expect(guestRes.status).toBe(200);
    await expect(guestRes.json()).resolves.toEqual({
      notifications: [],
      unreadCount: 0,
    });
  });

  test("PATCH /api/notifications/[id] scopes read update to active user", async () => {
    mockGetActiveUser.mockResolvedValueOnce({
      id: "u-staff",
      isActive: true,
      role: "Staff",
    });
    mockUpdateReturning.mockResolvedValueOnce([]);

    const notFoundRes = await PATCH_ONE(
      new Request("http://localhost/api/notifications/n1", { method: "PATCH" }),
      { params: Promise.resolve({ id: "n1" }) },
    );
    expect(notFoundRes.status).toBe(404);

    mockGetActiveUser.mockResolvedValueOnce({
      id: "u-staff",
      isActive: true,
      role: "Staff",
    });
    mockUpdateReturning.mockResolvedValueOnce([{ id: "n1" }]);

    const okRes = await PATCH_ONE(
      new Request("http://localhost/api/notifications/n1", { method: "PATCH" }),
      { params: Promise.resolve({ id: "n1" }) },
    );
    expect(okRes.status).toBe(200);
    await expect(okRes.json()).resolves.toEqual({ success: true });
  });

  test("PATCH /api/notifications marks all unread for active user", async () => {
    mockGetActiveUser.mockResolvedValueOnce({
      id: "u-manager",
      isActive: true,
      role: "Manager",
    });

    const res = await PATCH_ALL();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true });
    expect(mockUpdateSet).toHaveBeenCalledWith({ status: "read" });
  });
});
