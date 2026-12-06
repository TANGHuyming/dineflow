"use client";
import { useState, useEffect, useMemo } from "react";

import { cn, money } from "@/lib/utils";
import { searchOrderMenu } from "@/lib/api/orders";
import type { MenuItem } from "@/types/Menu";

import { useOrder } from "@/stores/OrderStore";
import { useFloor } from "@/stores/FloorStore";
import { useSearchParams } from "next/navigation";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_ORDER_NOTE_LENGTH } from "@/types/Order";
import OrderSkeleton from "@/components/OrderSkeleton";
import {
  Minus,
  Plus,
  Grid,
  CreditCard,
  ShoppingBag,
  Search,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import MenuCardComponent from "@/components/MenuCardComponent";

/* ------------------------------------------------------------------ */
/* Order view                                                          */
/* ------------------------------------------------------------------ */
export default function OrderView() {
  const searchParams = useSearchParams();
  const tableNumber = searchParams.get("table");

  const {
    menu,
    itemsById,
    categories,
    tickets,
    draftNotes,
    setDraftNote,
    setTickets,
    loadData: loadOrder,
    sendOrderToKitchen,
    loading: isOrderLoading,
  } = useOrder();
  const { tables, loading: isFloorLoading, loadData: loadFloor } = useFloor();

  const [category, setCategory] = useState<string>("all");
  const [table, setTable] = useState<number>(Number(tableNumber) || 1);
  const [viewMode, setViewMode] = useState<"table" | "card">("table");
  const [cartOpen, setCartOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [query, setQuery] = useState("");
  const [searchedItems, setSearchedItems] = useState<MenuItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loading = isOrderLoading || isFloorLoading;

  const allMenuItems = useMemo(
    () => categories.flatMap((c) => menu[c] ?? []),
    [categories, menu],
  );

  const searchActive = query.trim().length > 0;

  const displayedItems = useMemo(
    () =>
      searchedItems !== null && searchActive ? searchedItems : allMenuItems,
    [searchedItems, searchActive, allMenuItems],
  );

  const displayedMenu = useMemo(() => {
    return displayedItems.reduce(
      (acc, item) => {
        const cat = item.category ?? "Starters";
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
      },
      {} as Record<string, MenuItem[]>,
    );
  }, [displayedItems]);

  const activeCategory =
    category === "all" || categories.includes(category) ? category : "all";

  function clearSearch() {
    setQuery("");
  }

  const ticket = tickets[table] ?? {};
  const lines = Object.entries(ticket)
    .map(([id, qty]) => ({
      item: itemsById[id],
      qty,
    }))
    .filter((l) => l.item != null); // Ensure item exists in catalog

  const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);
  const total = lines.reduce((sum, l) => sum + l.item.price * l.qty, 0);

  function changeQty(id: string, delta: number) {
    setTickets((prev) => {
      const current = prev[table] ? { ...prev[table] } : {};
      const next = (current[id] ?? 0) + delta;
      if (next <= 0) delete current[id];
      else current[id] = next;
      return { ...prev, [table]: current };
    });
  }

  async function handleSendToKitchen() {
    try {
      setIsSubmitting(true);
      await sendOrderToKitchen(table);
      setCartOpen(false);
    } catch (error) {
      console.error("Failed to send order:", error);
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    const parsed = Number(tableNumber);
    if (Number.isInteger(parsed) && parsed > 0) {
      setTable(parsed);
    }
  }, [tableNumber]);

  useEffect(() => {
    loadOrder();
    loadFloor();
  }, [loadOrder, loadFloor]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchedItems(null);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const items = await searchOrderMenu(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setSearchedItems(items);
          setSearchError(null);
          setIsSearching(false);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setSearchError(
            err instanceof Error ? err.message : "Failed to search menu items",
          );
          setIsSearching(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  if (loading) {
    return <OrderSkeleton />;
  }

  return (
    <Tabs
      value={activeCategory}
      onValueChange={(v) => setCategory(String(v))}
      className="min-h-screen space-y-6 bg-[radial-gradient(circle,var(--color-border)_1px,transparent_1px)] bg-size-[24px_24px]"
    >
      <h1 className="sr-only">Order entry</h1>
      {/* Top bar: category tabs + cart trigger */}
      <div className="flex flex-col lg:flex-row items-end lg:items-center justify-between gap-3">
        <TabsList className="h-auto w-full flex-wrap sm:flex-nowrap lg:w-3/4 justify-start rounded-lg bg-muted p-1">
          <TabsTrigger
            value="all"
            className="min-w-0 max-w-full cursor-pointer gap-2 px-3 py-1.5 text-sm"
          >
            <span className="truncate">All</span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {displayedItems.length}
            </span>
          </TabsTrigger>
          {categories.map((c) => (
            <TabsTrigger
              key={c}
              value={c}
              className="min-w-0 max-w-full cursor-pointer gap-2 px-3 py-1.5 text-sm"
            >
              <span className="truncate">{c}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {displayedMenu[c]?.length ?? 0}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Cart sheet */}
        <Sheet open={cartOpen} onOpenChange={setCartOpen}>
          <SheetTrigger render={<Button variant="outline" className="gap-2" />}>
            <ShoppingBag className="size-4" />

            <span>Table {table}</span>

            <Badge variant="secondary" className="rounded-full tabular-nums">
              {itemCount}
            </Badge>

            <span className="hidden border-l pl-2 tabular-nums sm:inline">
              {money.format(total / 100)}
            </span>
          </SheetTrigger>

          <SheetContent
            side="right"
            className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
          >
            <SheetHeader className="border-b p-4 pr-12">
              <div className="flex items-center justify-between gap-3">
                <SheetTitle className="flex items-center gap-2">
                  Table {table}
                  <Badge variant="secondary" className="rounded-full">
                    {itemCount} {itemCount === 1 ? "item" : "items"}
                  </Badge>
                </SheetTitle>

                {/* View mode switch */}
                <Tabs
                  value={viewMode}
                  onValueChange={(v) => setViewMode(v as "table" | "card")}
                >
                  <TabsList className="h-8">
                    <TabsTrigger value="table" className="gap-1.5 px-2 text-xs">
                      <Grid className="size-3.5" /> List
                    </TabsTrigger>
                    <TabsTrigger value="card" className="gap-1.5 px-2 text-xs">
                      <CreditCard className="size-3.5" /> Cards
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <SheetDescription>
                Pick a table, then review its order before sending.
              </SheetDescription>
            </SheetHeader>

            {/* Table picker */}
            <div className="border-b p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium">Select table</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="size-2 rounded-full bg-primary" />
                  Has an open order
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {tables.map((tItem) => {
                  const tNum = tItem.number;
                  const hasOrder = Object.keys(tickets[tNum] ?? {}).length > 0;
                  return (
                    <Button
                      key={tItem.id}
                      size="sm"
                      variant={tNum === table ? "default" : "outline"}
                      onClick={() => setTable(tNum)}
                      aria-pressed={tNum === table}
                      aria-label={`Table ${tNum}${hasOrder ? ", has an open order" : ""}`}
                      className="relative tabular-nums"
                    >
                      {tNum}
                      {hasOrder && (
                        <span
                          className={cn(
                            "absolute right-1 top-1 size-2 rounded-full",
                            tNum === table
                              ? "bg-primary-foreground"
                              : "bg-primary",
                          )}
                        />
                      )}
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* Lines (scrolls) */}
            <div className="flex-1 overflow-y-auto p-4">
              {lines.length === 0 ? (
                <div className="flex h-full min-h-40 flex-col items-center justify-center gap-1 text-center">
                  <p className="text-sm font-medium">No items yet</p>
                  <p className="text-sm text-muted-foreground">
                    Add dishes from the menu to start this order.
                  </p>
                </div>
              ) : viewMode === "table" ? (
                <ul className="divide-y">
                  {lines.map(({ item, qty }) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-2 py-3 text-sm first:pt-0 last:pb-0"
                    >
                      <span className="flex-1 truncate">{item.name}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-6"
                        aria-label={`Remove one ${item.name}`}
                        onClick={() => changeQty(item.id, -1)}
                      >
                        <Minus className="size-3" />
                      </Button>

                      <span className="w-4 text-center tabular-nums">
                        {qty}
                      </span>

                      <Button
                        variant="outline"
                        size="icon"
                        className="size-6"
                        aria-label={`Add one ${item.name}`}
                        onClick={() => changeQty(item.id, 1)}
                      >
                        <Plus className="size-3" />
                      </Button>
                      <span className="w-16 text-right tabular-nums">
                        {money.format((item.price / 100) * qty)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="grid gap-3">
                  {lines.map(({ item, qty }) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-lg border p-3"
                    >
                      <div className="size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                        <img
                          src={item.image ?? "/images/placeholder.png"}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {item.name}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {money.format(item.price / 100)} each
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-6"
                            aria-label={`Remove one ${item.name}`}
                            onClick={() => changeQty(item.id, -1)}
                          >
                            <Minus className="size-3" />
                          </Button>

                          <span className="w-4 text-center text-sm tabular-nums">
                            {qty}
                          </span>

                          <Button
                            variant="outline"
                            size="icon"
                            className="size-6"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => changeQty(item.id, 1)}
                          >
                            <Plus className="size-3" />
                          </Button>
                        </div>
                      </div>
                      <div className="font-semibold tabular-nums">
                        {money.format((item.price / 100) * qty)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <SheetFooter className="gap-3 border-t p-4">
              <label htmlFor="kitchen-note" className="text-sm font-medium">
                Kitchen note
              </label>
              <Textarea
                id="kitchen-note"
                rows={2}
                maxLength={MAX_ORDER_NOTE_LENGTH}
                disabled={isSubmitting}
                value={draftNotes[table] ?? ""}
                onChange={(event) => setDraftNote(table, event.target.value)}
              />
              <div className="flex items-center justify-between">
                <span className="text-sm">Total</span>
                <span className="text-xl font-semibold tabular-nums">
                  {money.format(total / 100)}
                </span>
              </div>
              <Button
                disabled={itemCount === 0 || isSubmitting}
                onClick={handleSendToKitchen}
              >
                {isSubmitting ? "Sending..." : "Send to kitchen"}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </div>

      {/* Search bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search dishes, descriptions, or categories"
            aria-label="Search dishes, descriptions, or categories"
            className={cn("pl-9", isSearching && "pr-9")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {isSearching && (
            <Loader2
              aria-label="Searching menu"
              className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
            />
          )}
        </div>

        {searchActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearSearch}
            className="cursor-pointer"
          >
            Clear search
          </Button>
        )}
      </div>

      {searchError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {searchError}
        </div>
      )}

      {/* All dishes panel */}
      <TabsContent value="all" className="mt-0">
        {displayedItems.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {searchActive
                  ? "No dishes match your search"
                  : "No dishes on the menu yet"}
              </p>
              <p className="text-sm text-muted-foreground">
                {searchActive
                  ? "Try a different keyword or clear the search."
                  : "Dishes added in Inventory will appear here."}
              </p>
            </div>
            {searchActive && (
              <Button variant="outline" size="sm" onClick={clearSearch}>
                Clear search
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {displayedItems.map((item) => (
              <MenuCardComponent
                money={money}
                key={item.id}
                item={item}
                qty={ticket[item.id] ?? 0}
                onChange={(delta) => changeQty(item.id, delta)}
              />
            ))}
          </div>
        )}
      </TabsContent>

      {/* One tab panel per dynamic category */}
      {categories.map((c) => {
        const categoryItems = displayedMenu[c] ?? [];
        return (
          <TabsContent key={c} value={c} className="mt-0">
            {categoryItems.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    {searchActive
                      ? "No dishes match your search"
                      : `No ${c.toLowerCase()} on the menu yet`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {searchActive
                      ? "Try a different keyword or clear the search."
                      : "Dishes added in Inventory will appear here."}
                  </p>
                </div>
                {searchActive && (
                  <Button variant="outline" size="sm" onClick={clearSearch}>
                    Clear search
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {categoryItems.map((item) => (
                  <MenuCardComponent
                    money={money}
                    key={item.id}
                    item={item}
                    qty={ticket[item.id] ?? 0}
                    onChange={(delta) => changeQty(item.id, delta)}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        );
      })}
    </Tabs>
  );
}
