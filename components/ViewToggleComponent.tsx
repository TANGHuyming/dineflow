"use client";

import { LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Toggle between list and card layouts.
 */
export default function ViewToggleComponent({
  view,
  onChange,
}: {
  view: "list" | "card";
  onChange: (next: "list" | "card") => void;
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="flex items-center rounded-lg border bg-muted p-0.5"
    >
      {(
        [
          { key: "list", label: "List view", icon: List },
          { key: "card", label: "Card view", icon: LayoutGrid },
        ] as const
      ).map(({ key, label, icon: Icon }) => (
        <Button
          key={key}
          variant={view === key ? "default" : "ghost"}
          size="icon"
          className="size-7"
          aria-label={label}
          aria-pressed={view === key}
          onClick={() => onChange(key)}
        >
          <Icon className="size-4" />
        </Button>
      ))}
    </div>
  );
}
