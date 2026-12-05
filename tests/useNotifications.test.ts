import {
  describe,
  test,
  expect,
  jest,
  beforeEach,
  afterEach,
} from "@jest/globals";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useNotifications } from "@/hooks/useNotifications";
import {
  getNotificationsApi,
  markNotificationAsReadApi,
  markAllNotificationsAsReadApi,
} from "@/lib/api/notifications";
import type { Notification } from "@/types/Notification";

jest.mock("@/lib/api/notifications", () => ({
  getNotificationsApi: jest.fn(),
  markNotificationAsReadApi: jest.fn(),
  markAllNotificationsAsReadApi: jest.fn(),
}));

const mockedGetNotifications = getNotificationsApi as jest.MockedFunction<
  typeof getNotificationsApi
>;
const mockedMarkRead = markNotificationAsReadApi as jest.MockedFunction<
  typeof markNotificationAsReadApi
>;
const mockedMarkAllRead = markAllNotificationsAsReadApi as jest.MockedFunction<
  typeof markAllNotificationsAsReadApi
>;

const makeNotifications = (unread = 2): Notification[] =>
  [
    {
      id: "1",
      title: "New Order",
      message: "Table 4 placed an order",
      status: unread >= 1 ? "unread" : "read",
    },
    {
      id: "2",
      title: "Low Stock",
      message: "Salmon is below par",
      status: unread >= 2 ? "unread" : "read",
    },
  ] as unknown as Notification[];

describe("useNotifications Hook", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("fetches notifications on mount when enabled", async () => {
    const items = makeNotifications(2);
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: items,
      unreadCount: 2,
    });

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => {
      expect(result.current.notifications).toEqual(items);
    });

    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
    expect(mockedGetNotifications).toHaveBeenCalledWith({ limit: 10 });
    expect(result.current.unreadCount).toBe(2);
  });

  test("does not fetch automatically when enabled is false", () => {
    renderHook(() => useNotifications({ enabled: false }));

    expect(mockedGetNotifications).not.toHaveBeenCalled();
  });

  test("polls at intervalMs while tab is visible and pauses when hidden", async () => {
    mockedGetNotifications.mockResolvedValue({
      notifications: makeNotifications(1),
      unreadCount: 1,
    });

    renderHook(() => useNotifications({ intervalMs: 5000 }));

    await waitFor(() =>
      expect(mockedGetNotifications).toHaveBeenCalledTimes(1),
    );

    // Advance interval while visible -> triggers poll
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(mockedGetNotifications).toHaveBeenCalledTimes(2);

    // Hide tab -> interval tick should skip
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(mockedGetNotifications).toHaveBeenCalledTimes(2);

    // Return to visible -> visibilitychange immediately catches up
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(mockedGetNotifications).toHaveBeenCalledTimes(3);
  });

  test("skips overlapping refresh calls while a request is in flight", async () => {
    let resolveFirst!: (value: {
      notifications: Notification[];
      unreadCount: number;
    }) => void;

    mockedGetNotifications.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );

    const { result } = renderHook(() => useNotifications());

    // Initial mount call is in-flight; manual refresh should be ignored
    await act(async () => {
      await result.current.refresh();
    });

    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst({ notifications: makeNotifications(1), unreadCount: 1 });
    });

    expect(result.current.unreadCount).toBe(1);
  });

  test("markRead optimistically updates status and count, calls API, and resyncs", async () => {
    const initial = makeNotifications(2);
    const synced = makeNotifications(1).map((n) =>
      n.id === "1" ? { ...n, status: "read" } : n,
    ) as unknown as Notification[];

    mockedGetNotifications
      .mockResolvedValueOnce({ notifications: initial, unreadCount: 2 })
      .mockResolvedValueOnce({ notifications: synced, unreadCount: 1 });
    mockedMarkRead.mockResolvedValueOnce({ success: true } as any);

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => expect(result.current.unreadCount).toBe(2));

    await act(async () => {
      await result.current.markRead("1");
    });

    expect(mockedMarkRead).toHaveBeenCalledWith("1");
    expect(mockedGetNotifications).toHaveBeenCalledTimes(2);
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.notifications[0].status).toBe("read");
  });

  test("markAllRead marks all notifications read and resyncs with server", async () => {
    const initial = makeNotifications(2);
    const allRead = makeNotifications(0);

    mockedGetNotifications
      .mockResolvedValueOnce({ notifications: initial, unreadCount: 2 })
      .mockResolvedValueOnce({ notifications: allRead, unreadCount: 0 });
    mockedMarkAllRead.mockResolvedValueOnce({ success: true } as any);

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => expect(result.current.unreadCount).toBe(2));

    await act(async () => {
      await result.current.markAllRead();
    });

    expect(mockedMarkAllRead).toHaveBeenCalledTimes(1);
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.notifications.every((n) => n.status === "read")).toBe(
      true,
    );
  });

  test("loadMoreNotifications increments limit by 10 and preserves limit on subsequent refreshes", async () => {
    mockedGetNotifications.mockResolvedValue({
      notifications: makeNotifications(1),
      unreadCount: 1,
    });

    const { result } = renderHook(() => useNotifications());

    await waitFor(() =>
      expect(mockedGetNotifications).toHaveBeenCalledWith({ limit: 10 }),
    );

    await act(async () => {
      await result.current.loadMoreNotifications();
    });

    expect(mockedGetNotifications).toHaveBeenLastCalledWith({ limit: 20 });

    // Subsequent refresh should keep the expanded limit of 20
    await act(async () => {
      await result.current.refresh();
    });

    expect(mockedGetNotifications).toHaveBeenLastCalledWith({ limit: 20 });
  });

  test("tracks secondsUntilPoll countdown and resets after polling", async () => {
    mockedGetNotifications.mockResolvedValue({
      notifications: makeNotifications(1),
      unreadCount: 1,
    });

    const { result } = renderHook(() => useNotifications({ intervalMs: 5000 }));

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
      expect(result.current.isPolling).toBe(false);
    });
    expect(result.current.secondsUntilPoll).toBe(5);

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(result.current.secondsUntilPoll).toBe(3);

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    await waitFor(() =>
      expect(mockedGetNotifications).toHaveBeenCalledTimes(2),
    );
    expect(result.current.secondsUntilPoll).toBe(5);
  });
});
