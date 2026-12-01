"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  getMenuAndOrders,
  createOrder as apiCreateOrder,
  updateOrderStatusApi,
  cancelOrderApi,
} from "@/lib/api/orders";
import type { MenuItem } from "@/types/Menu";
import type { Tickets } from "@/types/Tickets";
import type { KitchenTicket, KitchenTicketItem } from "@/types/KitchenTicket";
import type { OrderStatus, SavedOrder } from "@/types/Order";
import { toast } from "sonner";

const stationsByCategory: Record<MenuItem["category"], KitchenTicketItem["station"]> = {
  Starters: "Kitchen",
  Mains: "Kitchen",
  Sides: "Kitchen",
  Desserts: "Dessert",
  Beverages: "Bar",
};

type LoadOptions = { background?: boolean; signal?: AbortSignal };

type OrderContextValue = {
  menu: Record<string, MenuItem[]>;
  itemsById: Record<string, MenuItem>;
  categories: string[];
  kitchenTickets: KitchenTicket[];
  updateKitchenStatus: (id: string, status: OrderStatus) => Promise<void>;
  cancelKitchenOrder: (id: string, reason: string) => Promise<void>;
  tickets: Tickets;
  draftNotes: Record<number, string>;
  setDraftNote: (tableNumber: number, note: string) => void;
  loading: boolean;
  error: string | null;
  setTickets: React.Dispatch<React.SetStateAction<Tickets>>;
  sendOrderToKitchen: (tableNumber: number) => Promise<void>;
  loadData: (options?: LoadOptions) => Promise<void>;
};

const OrderContext = createContext<OrderContextValue | null>(null);

export function OrderProvider({ children }: { children: ReactNode }) {
  const [menuList, setMenuList] = useState<MenuItem[]>([]);
  const [tickets, setTickets] = useState<Tickets>({});
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
  const setDraftNote = useCallback((tableNumber: number, note: string) => {
    setDraftNotes((current) => ({ ...current, [tableNumber]: note }));
  }, []);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  const [error, setError] = useState<string | null>(null);

  const latestRequest = useRef(0);
  const orderRevision = useRef(0);

  const loadData = useCallback(async ({ background = false, signal }: LoadOptions = {}) => {
    // A completed status change takes precedence over an older server snapshot.
    const request = ++latestRequest.current;
    const revision = orderRevision.current;
    const isCurrent = () => request === latestRequest.current && !signal?.aborted;
    if (!background) setLoading(true);
    try {
      const data = await getMenuAndOrders(signal);
      if (!isCurrent() || revision !== orderRevision.current) return;
      setMenuList(data.menu);
      setOrders(data.orders);
      setError(null);
    } catch (err) {
      if (isCurrent() && revision === orderRevision.current) {
        setError(err instanceof Error ? err.message : "Failed to load orders");
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  // Group flat menu items by category
  const menu = useMemo(() => {
    return menuList.reduce(
      (acc, item) => {
        const cat = item.category ?? "Starters";
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
      },
      {} as Record<string, MenuItem[]>,
    );
  }, [menuList]);

  const categories = useMemo(() => Object.keys(menu), [menu]);

  const itemsById = useMemo(() => {
    return Object.fromEntries(menuList.map((item) => [item.id, item]));
  }, [menuList]);

  const kitchenTickets = useMemo<KitchenTicket[]>(() => {
    return orders
      .filter((order) =>
        ["pending", "preparing", "ready"].includes(order.status),
      )
      .map((order) => ({
        id: order.id,
        tableNumber: order.tableNumber,
        status: order.status,
        canCancel: order.canCancel,
        cancellationBlockReason: order.cancellationBlockReason,
        createdAt: order.createdAt,
        notes: order.notes,
        items: order.items.map((item) => ({
          id: item.id,
          name: itemsById[item.menuItemId]?.name ?? "Unknown menu item",
          quantity: item.quantity,
          station: stationsByCategory[itemsById[item.menuItemId]?.category] ?? "Unassigned",
        })),
      }));
  }, [orders, itemsById]);

  const updateKitchenStatus = useCallback(
    async (id: string, status: OrderStatus) => {
      try {
        const updated = await updateOrderStatusApi(id, status);
        orderRevision.current++;
        setOrders((current) =>
          current.map((order) =>
            order.id === updated.id
              ? { ...order, status: updated.status }
              : order,
          ),
        );
        toast.success(`Order ${id} status updated to ${status}`);
      } catch (error) {
        toast.error(
          `Failed to update order status: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
      }
    },
    [],
  );

  const cancelKitchenOrder = useCallback(async (id: string, reason: string) => {
    try {
      const updated = await cancelOrderApi(id, reason);
      orderRevision.current++;
      setOrders((current) =>
        current.map((order) =>
          order.id === updated.id
            ? { ...order, status: updated.status, canCancel: false }
            : order,
        ),
      );
      toast.success(`Order ${id} has been canceled`);
    } catch (error) {
      toast.error(
        `Failed to cancel order: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
      throw error;
    }
  }, []);

  const sendOrderToKitchen = useCallback(
    async (tableNumber: number) => {
      try {
        const tableTicket = tickets[tableNumber];
        if (!tableTicket || Object.keys(tableTicket).length === 0) return;

        const items = Object.entries(tableTicket).map(
          ([menuItemId, quantity]) => ({
            menuItemId,
            quantity,
            price: itemsById[menuItemId]?.price ?? 0,
          }),
        );

        const notes = draftNotes[tableNumber]?.trim() || undefined;
        await apiCreateOrder({ tableNumber, items, notes });
        setDraftNote(tableNumber, "");

        setTickets((prev) => ({ ...prev, [tableNumber]: {} }));
        await loadData(); // Refresh orders after sending to kitchen
        toast.success(
          `Order for table ${tableNumber} sent to kitchen successfully`,
        );
      } catch (error) {
        toast.error(
          `Failed to send order to kitchen: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
        throw error;
      }
    },
    [tickets, draftNotes, setDraftNote, itemsById, loadData],
  );

  const value = useMemo(
    () => ({
      menu,
      itemsById,
      categories,
      tickets,
      draftNotes,
      setDraftNote,
      loading,
      error,
      kitchenTickets,
      updateKitchenStatus,
      cancelKitchenOrder,
      setTickets,
      sendOrderToKitchen,
      loadData,
    }),
    [
      menu,
      itemsById,
      categories,
      tickets,
      draftNotes,
      setDraftNote,
      loading,
      error,
      kitchenTickets,
      updateKitchenStatus,
      cancelKitchenOrder,
      sendOrderToKitchen,
      setTickets,
      loadData,
    ],
  );

  return (
    <OrderContext.Provider value={value}>{children}</OrderContext.Provider>
  );
}

export function useOrder() {
  const ctx = useContext(OrderContext);
  if (!ctx) {
    throw new Error("useOrder must be used inside <OrderProvider>");
  }
  return ctx;
}
