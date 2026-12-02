export type BillItem = {
  id: string;
  menuItemId?: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  guestNumber: number | null;
};

export type SplitMode = "even" | "guest" | "amount";

export type GuestCheck = {
  guestNumber: number;
  amountCents: number;
  paidAt: string | null;
};

export type Bill = {
  taxCents?: number;
  balanceCents?: number;
  guestChecks?: GuestCheck[] | null;
  splitMode?: SplitMode;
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
  guestAmountsCents?: number[];
  billId?: string;
  guestNumber?: number;
  splitMode?: SplitMode;
  tableNumber: number;
  orderIds: string[];
  expectedTotalCents: number;
  guestCount: number;
  guestAssignments: Record<string, number | null>;
};
