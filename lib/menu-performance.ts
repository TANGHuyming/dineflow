import type { AnalyticsData } from "@/types/Analytics";

export function getMenuPerformanceSections(
  menuPerformance: AnalyticsData["menuPerformance"],
) {
  return [
    {
      id: "best-selling",
      title: "Best selling",
      items: menuPerformance.bestPerforming,
    },
    {
      id: "worst-selling",
      title: "Worst selling",
      items: menuPerformance.needAttention,
    },
  ];
}
