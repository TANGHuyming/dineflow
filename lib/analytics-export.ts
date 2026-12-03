import type { AnalyticsData, AnalyticsExportSection } from "@/types/Analytics";
import { getMenuPerformanceSections } from "@/lib/menu-performance";
import { getAnalyticsPeriodDates } from "@/lib/analytics";

type CsvCell = string | number;

function escapeCsvCell(cell: CsvCell) {
  let text = String(cell);

  // Keep spreadsheet programs from interpreting text fields as formulas.
  if (typeof cell === "string" && /^[\s\uFEFF]*[=+\-@]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function createAnalyticsCsv(
  data: AnalyticsData,
  section: AnalyticsExportSection,
) {
  const {
    range,
    period,
    comparisonPeriod,
    summary,
    previousSummary,
    salesData,
    menuPerformance,
  } = data;
  const dollars = (cents: number) => (cents / 100).toFixed(2);
  const { startDate, endDate } = getAnalyticsPeriodDates(period);
  const comparisonDates = comparisonPeriod && getAnalyticsPeriodDates(comparisonPeriod);
  const contextHeaders = [
    "Report start date", "Report end date (inclusive)", "Timezone", "Range",
    "Comparison start date", "Comparison end date (inclusive)", "Source",
  ];
  const context = [
    startDate, endDate, period.timezone, range,
    comparisonDates?.startDate ?? "", comparisonDates?.endDate ?? "",
    data.source === "payments" ? "Recorded payments" : "Demo data",
  ];
  let headers: string[];
  let rows: CsvCell[][];

  switch (section) {
    case "summary":
      headers = ["Metric", "Current value", "Unit", "Comparison value"];
      rows = [
        [
          "Net sales",
          dollars(summary.netSales),
          "USD",
          previousSummary ? dollars(previousSummary.netSales) : "",
        ],
        [
          "Average ticket",
          dollars(summary.averageTicket),
          "USD",
          previousSummary ? dollars(previousSummary.averageTicket) : "",
        ],
        [
          "Total orders",
          summary.totalOrders,
          "orders",
          previousSummary?.totalOrders ?? "",
        ],
        ["Covers", summary.covers, "guests", previousSummary?.covers ?? ""],
      ];
      break;
    case "sales-breakdown":
      headers = ["Bucket start date", "Bucket end date (inclusive)", "Local hour", "Net sales (USD)"];
      rows = salesData.map((point) => [point.startDate, point.endDate, point.localHour ?? "", dollars(point.sales)]);
      break;
    case "attendance":
      headers = ["Employee ID", "Employee", "Attendance entries", "Open entries", "Worked hours"];
      rows = data.attendance.map(person => [
        person.staffId, person.name, person.entries, person.openEntries,
        (person.workedSeconds / 3600).toFixed(2),
      ]);
      break;
    case "menu-performance": {
      headers = ["Ranking", "Rank", "Menu item", "Units sold", "Revenue (USD)"];
      rows = [];
      const menuSections = getMenuPerformanceSections(menuPerformance);

      for (const menuSection of menuSections) {
        for (const [index, item] of menuSection.items.entries()) {
          rows.push([
            menuSection.title,
            index + 1,
            item.name,
            item.quantitySold,
            dollars(item.sales),
          ]);
        }
      }
      break;
    }
  }

  const csv = [
    [...contextHeaders, ...headers],
    ...rows.map((row) => [...context, ...row]),
  ]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
  const rangeName = range.toLowerCase().replaceAll(" ", "-");

  return {
    content: "\uFEFF" + csv + "\r\n",
    filename: `dineflow-${section}-${rangeName}-${startDate}-to-${endDate}.csv`,
  };
}
