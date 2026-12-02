import type { Bill, BillItem, SplitMode } from "@/types/Bill";

export function getBillTotalCents(items: BillItem[]) {
  return items.reduce((total, item) => {
    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      !Number.isSafeInteger(item.unitPriceCents) ||
      item.unitPriceCents < 0
    ) {
      throw new RangeError(
        "Bill quantities and prices must be valid integers.",
      );
    }
    const nextTotal = total + item.quantity * item.unitPriceCents;
    if (!Number.isSafeInteger(nextTotal)) {
      throw new RangeError("The bill total is too large.");
    }
    return nextTotal;
  }, 0);
}

export function combineUnpaidOrders(
  orders: {
    id: string;
    tableNumber: number;
    createdAt: string;
    items: BillItem[];
  }[],
  guestCounts: Map<number, number> = new Map(),
  taxRateBps = 0,
): Bill[] {
  const bills = new Map<number, Bill>();
  for (const order of orders) {
    let bill = bills.get(order.tableNumber);
    if (!bill) {
      const guests = guestCounts.get(order.tableNumber) ?? 1;
      bill = {
        id: `table-${order.tableNumber}`,
        orderIds: [],
        tableNumber: order.tableNumber,
        guestCount: Number.isSafeInteger(guests) && guests > 0 ? guests : 1,
        status: "unpaid",
        totalCents: 0,
        createdAt: order.createdAt,
        paidAt: null,
        items: [],
      };
      bills.set(order.tableNumber, bill);
    }
    bill.orderIds.push(order.id);
    bill.items.push(...order.items);
    if (order.createdAt < bill.createdAt) bill.createdAt = order.createdAt;
  }
  return [...bills.values()]
    .map((bill) => ({ ...bill, ...billAmounts(bill.items, taxRateBps) }))
    .sort((a, b) => a.tableNumber - b.tableNumber);
}

export function splitBillEvenly(totalCents: number, guestCount: number) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
    throw new RangeError("The total must be a non-negative integer in cents.");
  }
  if (!Number.isSafeInteger(guestCount) || guestCount < 1) {
    throw new RangeError("The guest count must be a positive integer.");
  }

  const baseShare = Math.floor(totalCents / guestCount);
  const remainingCents = totalCents % guestCount;

  // Allocate leftover cents so the shares always add up to the full bill.
  return Array.from(
    { length: guestCount },
    (_, index) => baseShare + (index < remainingCents ? 1 : 0),
  );
}

export function getGuestBills(bill: Pick<Bill, "guestCount" | "items">) {
  if (!Number.isSafeInteger(bill.guestCount) || bill.guestCount < 1) {
    throw new RangeError("The guest count must be a positive integer.");
  }

  for (const item of bill.items) {
    if (
      typeof item.guestNumber !== "number" ||
      !Number.isSafeInteger(item.guestNumber) ||
      item.guestNumber < 1 ||
      item.guestNumber > bill.guestCount
    ) {
      throw new RangeError(
        `Assign "${item.name}" to a guest between 1 and ${bill.guestCount} before splitting the bill.`,
      );
    }
  }

  return Array.from({ length: bill.guestCount }, (_, index) => {
    const guestNumber = index + 1;
    const items = bill.items.filter((item) => item.guestNumber === guestNumber);

    return { guestNumber, items, totalCents: getBillTotalCents(items) };
  });
}

// Basis points keep rate and rounding arithmetic in integer cents.
export function billAmounts(items: BillItem[], taxRateBps: number) {
  const subtotal = getBillTotalCents(items);
  const taxCents = Math.round(subtotal * taxRateBps / 10_000);
  const totalCents = subtotal + taxCents;
  if (!Number.isSafeInteger(totalCents) || totalCents > 2147483647) {
    throw new RangeError("The bill total is too large.");
  }
  return { taxCents, totalCents, balanceCents: totalCents };
}

export function guestAmounts(
  bill: Pick<Bill, "items" | "guestCount" | "totalCents" | "guestChecks">,
  mode: SplitMode,
  amounts?: number[],
) {
  if (mode === "amount") {
    const shares = bill.guestChecks?.map(check => check.amountCents) ?? amounts;
    if (!shares || shares.length !== bill.guestCount ||
        shares.some(amount => !Number.isSafeInteger(amount) || amount < 0) ||
        shares.reduce((total, amount) => total + amount, 0) !== bill.totalCents) {
      throw new RangeError("Guest amounts must add up to the bill total.");
    }
    return shares;
  }
  if (mode === "even") return splitBillEvenly(bill.totalCents, bill.guestCount);
  const subtotals = getGuestBills(bill).map(guest => guest.totalCents);
  const subtotal = getBillTotalCents(bill.items);
  const tax = bill.totalCents - subtotal;
  let cumulativeSubtotal = 0;
  let allocatedTax = 0;
  return subtotals.map(amount => {
    cumulativeSubtotal += amount;
    // Allocate the rounded bill tax cumulatively so every cent is accounted for.
    const cumulativeTax = subtotal ? Math.round(cumulativeSubtotal / subtotal * tax) : 0;
    const share = amount + cumulativeTax - allocatedTax;
    allocatedTax = cumulativeTax;
    return share;
  });
}
