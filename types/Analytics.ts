export type AnalyticsPresetRange = "Today" | "This week" | "This month";

export type AnalyticsDateRange = AnalyticsPresetRange | "Custom";

export type AnalyticsDateSelection = {
  startDate: string;
  endDate: string;
};

export type AnalyticsPeriod = {
  startAt: string;
  endAt: string;
  timezone: string;
};

export type AnalyticsExportSection =
  | "summary"
  | "sales-breakdown"
  | "menu-performance"
  | "attendance";

export type AnalyticsSummary = {
  netSales: number;
  averageTicket: number;
  totalOrders: number;
  covers: number;
};

export type SalesDataPoint = {
  label: string;
  sales: number;
};

export type MenuItemPerformance = {
  menuItemId?: string;
  name: string;
  sales: number;
  quantitySold: number;
};

export type AnalyticsDailyRecord = {
  date: string;
  netSales?: number;
  totalOrders: number;
  covers: number;
  menuItems: MenuItemPerformance[];
  hourlySales: SalesDataPoint[];
};

export type AttendanceSummary = {
  staffId: string;
  name: string;
  entries: number;
  openEntries: number;
  workedSeconds: number;
};

export type AnalyticsData = {
  attendance: AttendanceSummary[];
  source: "payments" | "demo";
  range: AnalyticsDateRange;
  period: AnalyticsPeriod;
  comparisonPeriod: AnalyticsPeriod | null;
  summary: AnalyticsSummary;
  previousSummary: AnalyticsSummary | null;
  salesData: (SalesDataPoint & AnalyticsDateSelection & { localHour?: string })[];
  menuPerformance: {
    bestPerforming: MenuItemPerformance[];
    needAttention: MenuItemPerformance[];
  };
};

export type AnalyticsReceipt = {
  paidAt: string;
  totalCents: number;
  guestCount: number;
  orderCount: number;
  items: {
    menuItemId?: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
  }[];
};
