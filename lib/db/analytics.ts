import "server-only";

import { and, asc, count, eq, gte, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { billPaymentOrders, billPayments, menuItems, orderItems, staffTimeEntries, users } from "@/lib/db/schema";
import { addAnalyticsDays, createPaidAnalyticsReport } from "@/lib/analytics";
import type { AnalyticsDateRange, AnalyticsDateSelection } from "@/types/Analytics";

export async function getSavedAnalytics(
  range: AnalyticsDateRange,
  selection: AnalyticsDateSelection,
  comparison: AnalyticsDateSelection,
) {
  function paidDuring(dates: AnalyticsDateSelection) {
    return and(
      gte(billPayments.paidAt, new Date(`${dates.startDate}T00:00:00+07:00`)),
      lt(billPayments.paidAt, new Date(`${addAnalyticsDays(dates.endDate, 1)}T00:00:00+07:00`)),
    );
  }
  // Group each receipt once so combined bills do not multiply revenue or covers.
  const receipts = await db.select({
    id: billPayments.id,
    paidAt: billPayments.paidAt,
    totalCents: sql<number>`${billPayments.totalCents} - ${billPayments.taxCents}`,
    guestCount: billPayments.guestCount,
    items: billPayments.items,
    orderCount: count(billPaymentOrders.orderId),
  }).from(billPayments)
    .leftJoin(billPaymentOrders, eq(billPaymentOrders.paymentId, billPayments.id))
    .where(and(eq(billPayments.balanceCents, 0), or(paidDuring(selection), paidDuring(comparison))))
    .groupBy(billPayments.id)
    .orderBy(asc(billPayments.paidAt), asc(billPayments.id));
  const from = `${selection.startDate}T00:00:00+07:00`;
  const until = `${addAnalyticsDays(selection.endDate, 1)}T00:00:00+07:00`;
  // Older receipts saved the order line ID before menuItemId was snapshotted.
  const legacyIds = receipts.flatMap(receipt => receipt.items.filter(item => !item.menuItemId).map(item => item.id));
  // Run sequentially to avoid holding multiple pool connections concurrently on cold cache loads.
  const catalog = await db.select({ id: menuItems.id, name: menuItems.name }).from(menuItems);
  const legacyLines = legacyIds.length
    ? await db.select({ id: orderItems.id, menuItemId: orderItems.menuItemId })
        .from(orderItems)
        .where(inArray(orderItems.id, legacyIds))
    : [];
  const attendance = await db.select({
    staffId: users.id, name: users.name, entries: count(staffTimeEntries.id),
    openEntries: sql`count(${staffTimeEntries.id}) filter (where ${staffTimeEntries.clockedOutAt} is null)`.mapWith(Number),
    workedSeconds: sql`coalesce(sum(extract(epoch from (
      least(${staffTimeEntries.clockedOutAt}, ${until}::timestamptz) -
      greatest(${staffTimeEntries.clockedInAt}, ${from}::timestamptz)
    ))) filter (where ${staffTimeEntries.clockedOutAt} is not null), 0)`.mapWith(Number),
  }).from(users).leftJoin(staffTimeEntries, and(
    eq(users.id, staffTimeEntries.staffId), lt(staffTimeEntries.clockedInAt, new Date(until)),
    or(isNull(staffTimeEntries.clockedOutAt), gt(staffTimeEntries.clockedOutAt, new Date(from))),
  )).where(or(eq(users.isActive, true), sql`${staffTimeEntries.id} is not null`))
    .groupBy(users.id).orderBy(asc(users.name), asc(users.id));
  const menuIdByLine = new Map(legacyLines.map(line => [line.id, line.menuItemId]));
  const report = createPaidAnalyticsReport(
    receipts.map(receipt => ({
      ...receipt, paidAt: receipt.paidAt.toISOString(),
      items: receipt.items.map(item => ({ ...item, menuItemId: item.menuItemId ?? menuIdByLine.get(item.id) })),
    })),
    range, selection, comparison, catalog,
  );
  return { ...report, attendance };
}
