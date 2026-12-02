export type BillItem = {
  id: string;
  menuItemId?: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  guestNumber: number | null;
};

export type GuestCheck = {
  guestNumber: number;
  amountCents: number;
  paidAt: string | null;
};

export type Bill = {
  taxCents?: number;
  balanceCents?: number;
  guestChecks?: GuestCheck[] | null;
  splitMode?: "even" | "guest";
  id: string;
  orderIds: string[];
  tableNumber: number;
  guestCount: number;
  status: "unpaid" | "paid";
  totalCents: number;
  createdAt: string;
  paidAt: string | null;
  items: BillItem[];
};

export type RecordBillPaymentInput = {
  billId?: string;
  guestNumber?: number;
  splitMode?: "even" | "guest";
  tableNumber: number;
  orderIds: string[];
  expectedTotalCents: number;
  guestCount: number;
  guestAssignments: Record<string, number | null>;
};
