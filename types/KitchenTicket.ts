import type { OrderStatus } from "@/types/Order";

export const KITCHEN_STATIONS = ["Kitchen", "Bar", "Dessert", "Unassigned"] as const;

export type KitchenTicketItem = {
  id: string;
  name: string;
  quantity: number;
  station: (typeof KITCHEN_STATIONS)[number];
};

export type KitchenTicket = {
  id: string;
  tableNumber: number;
  createdAt: string;
  status: OrderStatus;
  canCancel: boolean;
  cancellationBlockReason: string | null;
  items: KitchenTicketItem[];
  notes?: string;
};
