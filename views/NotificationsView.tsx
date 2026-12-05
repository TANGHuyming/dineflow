"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
} from "lucide-react";

import { useNotifications } from "@/hooks/useNotifications";
import { useAuth } from "@/stores/AuthStore";
import type { Notification } from "@/types/Notification";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PAGE_SIZE = 10;

const TYPE_BADGE: Record<string, string> = {
  system: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  security: "bg-red-500/15 text-red-700 dark:text-red-400",
  billing: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  order: "bg-purple-500/15 text-purple-700 dark:text-purple-400",
};

function formatDateTime(value?: string | Date | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getNotificationTitle(notification: Notification) {
  return (
    (notification as Notification & { title?: string }).title ?? "Notification"
  );
}

function getNotificationMessage(notification: Notification) {
  return (
    (notification as Notification & { message?: string; body?: string })
      .message ??
    (notification as Notification & { body?: string }).body ??
    ""
  );
}

function getNotificationType(notification: Notification) {
  return (
    (notification as Notification & { type?: string; category?: string })
      .type ??
    (notification as Notification & { category?: string }).category ??
    "General"
  );
}

function getNotificationTimestamp(notification: Notification) {
  return (
    (
      notification as Notification & {
        createdAt?: string | Date;
        timestamp?: string | Date;
      }
    ).createdAt ??
    (notification as Notification & { timestamp?: string | Date }).timestamp ??
    null
  );
}

function formatTypeText(type: string) {
  return type
    .split(/[_-]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default function NotificationsView() {
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    isPolling,
    secondsUntilPoll,
    markRead,
    markAllRead,
    refresh,
    loadMoreNotifications,
  } = useNotifications({
    enabled: !!user && user.role?.toLowerCase() !== "guest",
    userId: user?.id,
  });

  const [tab, setTab] = useState<"all" | "unread" | "read">("all");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [view, setView] = useState<"list" | "card">("list");
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  const readCount = Math.max(0, notifications.length - unreadCount);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const item of notifications) {
      set.add(getNotificationType(item).toLowerCase());
    }
    return Array.from(set);
  }, [notifications]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();

    return notifications.filter((item) => {
      const isUnread = item.status !== "read";
      if (tab === "unread" && !isUnread) return false;
      if (tab === "read" && isUnread) return false;

      const type = getNotificationType(item).toLowerCase();
      if (typeFilter !== "all" && type !== typeFilter) return false;

      if (!q) return true;
      const title = getNotificationTitle(item).toLowerCase();
      const message = getNotificationMessage(item).toLowerCase();
      return title.includes(q) || message.includes(q) || type.includes(q);
    });
  }, [notifications, tab, typeFilter, query]);

  const filtersActive = query.trim().length > 0 || typeFilter !== "all";

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);
  const pageButtons = Array.from({ length: pageCount }, (_, idx) => idx + 1);

  const clearFilters = () => {
    setQuery("");
    setTypeFilter("all");
    setPage(1);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="bg-[radial-gradient(circle,var(--color-border)_1px,transparent_1px)] bg-size-[24px_24px] min-h-screen">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as "all" | "unread" | "read");
          setPage(1);
        }}
        className="space-y-6"
      >
        <div className="flex flex-col items-end justify-between gap-3 lg:flex-row lg:items-center">
          <TabsList className="w-full lg:w-3/4">
            <TabsTrigger
              value="all"
              className="w-full cursor-pointer gap-2 px-3"
            >
              All
              <span className="text-xs tabular-nums text-muted-foreground">
                {notifications.length}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="unread"
              className="w-full cursor-pointer gap-2 px-3"
            >
              Unread
              <span className="text-xs tabular-nums text-muted-foreground">
                {unreadCount}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="read"
              className="w-full cursor-pointer gap-2 px-3"
            >
              Read
              <span className="text-xs tabular-nums text-muted-foreground">
                {readCount}
              </span>
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2">
            <span
              className="hidden items-center gap-1.5 text-xs tabular-nums text-muted-foreground sm:inline-flex"
              aria-live="polite"
            >
              {isPolling || refreshing
                ? "Syncing..."
                : `Next sync in ${secondsUntilPoll}s`}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              disabled={refreshing || isPolling}
              onClick={handleRefresh}
            >
              <RefreshCw
                className={cn(
                  "size-4",
                  (refreshing || isPolling) && "animate-spin",
                )}
              />
              Refresh
            </Button>

            {unreadCount > 0 && (
              <Button
                size="sm"
                className="cursor-pointer"
                onClick={markAllRead}
              >
                <CheckCheck className="size-4" />
                Mark all read
              </Button>
            )}
          </div>
        </div>

        <TabsContent value={tab} className="mt-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search notifications..."
                className="pl-9"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
              />
            </div>

            {availableTypes.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={typeFilter === "all" ? "default" : "outline"}
                  className="h-8 rounded-lg text-xs"
                  onClick={() => {
                    setTypeFilter("all");
                    setPage(1);
                  }}
                >
                  All types
                </Button>
                {availableTypes.map((type) => (
                  <Button
                    key={type}
                    size="sm"
                    variant={typeFilter === type ? "default" : "outline"}
                    className="h-8 rounded-lg text-xs capitalize"
                    onClick={() => {
                      setTypeFilter(type);
                      setPage(1);
                    }}
                  >
                    {formatTypeText(type)}
                  </Button>
                ))}
              </div>
            )}

            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear all
              </Button>
            )}

            <div className="ml-auto flex items-center gap-2">
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400"
                  onClick={() => {
                    setTab("unread");
                    setPage(1);
                  }}
                >
                  {unreadCount} unread
                </Button>
              )}

              <div
                role="group"
                aria-label="View"
                className="flex items-center rounded-lg border bg-muted p-0.5"
              >
                {(
                  [
                    { key: "list", label: "List view", icon: List },
                    { key: "card", label: "Card view", icon: LayoutGrid },
                  ] as const
                ).map(({ key, label, icon: Icon }) => (
                  <Button
                    key={key}
                    variant={view === key ? "default" : "ghost"}
                    size="icon"
                    className="size-7"
                    aria-label={label}
                    aria-pressed={view === key}
                    onClick={() => setView(key)}
                  >
                    <Icon className="size-4" />
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {filtersActive
                    ? "No notifications match your filters"
                    : tab === "unread"
                      ? "All caught up"
                      : "No notifications yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtersActive
                    ? "Try a different search or clear the filters."
                    : "New activity and system alerts will show up here."}
                </p>
              </div>
              {filtersActive && (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          ) : view === "list" ? (
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Notification</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Received</TableHead>
                    <TableHead className="w-28 text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((notification) => {
                    const isUnread = notification.status !== "read";
                    const type = getNotificationType(notification);

                    return (
                      <TableRow
                        key={notification.id}
                        className={cn(isUnread && "bg-primary/5")}
                      >
                        <TableCell>
                          <div className="flex items-start gap-3">
                            <div
                              className={cn(
                                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full",
                                isUnread
                                  ? "bg-primary/15 text-primary"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              <Bell className="size-4" />
                            </div>
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "font-medium",
                                    !isUnread && "text-muted-foreground",
                                  )}
                                >
                                  {getNotificationTitle(notification)}
                                </span>
                                {isUnread && (
                                  <span
                                    className="size-2 rounded-full bg-primary"
                                    aria-label="Unread"
                                  />
                                )}
                              </div>
                              <p className="line-clamp-2 text-xs text-muted-foreground">
                                {getNotificationMessage(notification)}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={cn(
                              "rounded-full font-normal capitalize",
                              TYPE_BADGE[type.toLowerCase()] ??
                                "bg-muted text-foreground",
                            )}
                          >
                            {formatTypeText(type)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              "rounded-full font-normal",
                              isUnread
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "text-muted-foreground",
                            )}
                          >
                            {isUnread ? "Unread" : "Read"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {formatDateTime(
                            getNotificationTimestamp(notification),
                          ) ?? "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {isUnread && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => markRead(notification.id)}
                            >
                              <Check className="size-4" />
                              Mark read
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {pageRows.map((notification) => {
                const isUnread = notification.status !== "read";
                const type = getNotificationType(notification);

                return (
                  <article
                    key={notification.id}
                    className={cn(
                      "flex flex-col gap-4 rounded-xl border bg-card p-4",
                      isUnread && "border-primary/40 bg-primary/5",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={cn(
                          "flex size-10 items-center justify-center rounded-full",
                          isUnread
                            ? "bg-primary/15 text-primary"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Bell className="size-4" />
                      </div>

                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-full font-normal",
                          isUnread
                            ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "text-muted-foreground",
                        )}
                      >
                        {isUnread ? "Unread" : "Read"}
                      </Badge>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-sm font-medium">
                        {getNotificationTitle(notification)}
                      </h3>
                      <p className="line-clamp-3 text-xs text-muted-foreground">
                        {getNotificationMessage(notification)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between">
                      <Badge
                        className={cn(
                          "rounded-full font-normal capitalize",
                          TYPE_BADGE[type.toLowerCase()] ??
                            "bg-muted text-foreground",
                        )}
                      >
                        {type}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(
                          getNotificationTimestamp(notification),
                        ) ?? "N/A"}
                      </span>
                    </div>

                    {isUnread && (
                      <div className="mt-auto border-t pt-3">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => markRead(notification.id)}
                        >
                          <Check className="size-4" />
                          Mark read
                        </Button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
              <span className="tabular-nums">
                Showing {start + 1}–{start + pageRows.length} of {rows.length}
              </span>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadMoreNotifications}
                >
                  Load more
                </Button>

                {pageCount > 1 && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-8"
                      disabled={currentPage === 1}
                      onClick={() => setPage(currentPage - 1)}
                      aria-label="Previous page"
                    >
                      ‹
                    </Button>
                    {pageButtons.map((pageNumber) => (
                      <Button
                        key={pageNumber}
                        variant={
                          pageNumber === currentPage ? "default" : "outline"
                        }
                        size="icon"
                        className="size-8"
                        onClick={() => setPage(pageNumber)}
                        aria-label={`Page ${pageNumber}`}
                        aria-current={
                          pageNumber === currentPage ? "page" : undefined
                        }
                      >
                        {pageNumber}
                      </Button>
                    ))}
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-8"
                      disabled={currentPage === pageCount}
                      onClick={() => setPage(currentPage + 1)}
                      aria-label="Next page"
                    >
                      ›
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
