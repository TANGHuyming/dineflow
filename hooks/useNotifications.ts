"use client";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  getNotificationsApi,
  markNotificationAsReadApi,
  markAllNotificationsAsReadApi,
} from "@/lib/api/notifications";
import type { Notification } from "@/types/Notification";

export function useNotifications({
  intervalMs = 5000,
  enabled = true,
  userId,
}: { intervalMs?: number; enabled?: boolean; userId?: string } = {}) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const totalSeconds = Math.max(1, Math.ceil(intervalMs / 1000));
  const [isPolling, setIsPolling] = useState(false);
  const [secondsUntilPoll, setSecondsUntilPoll] = useState(totalSeconds);
  const inFlight = useRef(false);
  const remainingRef = useRef(totalSeconds);
  const limit = useRef(10);

  const refresh = useCallback(async () => {
    if (inFlight.current) return; // skip if the last request is still running
    inFlight.current = true;
    setIsPolling(true);
    try {
      const data = await getNotificationsApi({
        limit: limit.current,
      });
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      console.error("Failed to fetch notifications", err);
    } finally {
      inFlight.current = false;
      setIsPolling(false);
      remainingRef.current = totalSeconds;
      setSecondsUntilPoll(totalSeconds);
    }
  }, [totalSeconds]);

  useEffect(() => {
    if (!enabled) {
      setNotifications([]);
      setUnreadCount(0);
      setIsPolling(false);
      remainingRef.current = totalSeconds;
      setSecondsUntilPoll(totalSeconds);
      return;
    }

    setNotifications([]);
    setUnreadCount(0);
    remainingRef.current = totalSeconds;
    setSecondsUntilPoll(totalSeconds);
    refresh();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };

    const countdownId = setInterval(() => {
      if (document.visibilityState !== "visible" || inFlight.current) return;
      remainingRef.current -= 1;
      if (remainingRef.current <= 0) {
        remainingRef.current = totalSeconds;
        setSecondsUntilPoll(0);
        void refresh();
      } else {
        setSecondsUntilPoll(remainingRef.current);
      }
    }, 1000);
    document.addEventListener("visibilitychange", onVisibilityChange); // catch up on tab focus

    return () => {
      clearInterval(countdownId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, refresh, totalSeconds, userId]);

  const markRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, status: "read" } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await markNotificationAsReadApi(id);
      } catch (err) {
        console.error(err);
      } finally {
        refresh(); // resync with the server either way
      }
    },
    [refresh],
  );

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, status: "read" })));
    setUnreadCount(0);
    try {
      await markAllNotificationsAsReadApi();
    } catch (err) {
      console.error(err);
    } finally {
      refresh();
    }
  }, [refresh]);

  const loadMoreNotifications = useCallback(async () => {
    limit.current += 10; // Increase the limit to fetch more notifications
    try {
      const data = await getNotificationsApi({
        limit: limit.current,
      });
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      console.error("Failed to load more notifications", err);
    }
  }, []);

  return {
    notifications,
    unreadCount,
    isPolling,
    secondsUntilPoll,
    markRead,
    markAllRead,
    refresh,
    loadMoreNotifications,
  };
}
