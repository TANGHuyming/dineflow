"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * Shared pagination summary and page navigation controls.
 */
export default function PaginationFooterComponent({
  page,
  pageSize,
  total,
  onPageChange,
  extraActions,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (next: number) => void;
  extraActions?: ReactNode;
}) {
  if (total === 0) return null;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  const firstBtn = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const buttons = Array.from(
    { length: Math.min(5, pageCount) },
    (_, i) => firstBtn + i,
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        Showing {start + 1}–{end} of {total}
      </span>
      {(extraActions || pageCount > 1) && (
        <div className="flex items-center gap-2">
          {extraActions}
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
                aria-label="Previous page"
              >
                ‹
              </Button>
              {buttons.map((p) => (
                <Button
                  key={p}
                  variant={p === currentPage ? "default" : "outline"}
                  size="icon"
                  className="size-8"
                  onClick={() => onPageChange(p)}
                  aria-label={`Page ${p}`}
                  aria-current={p === currentPage ? "page" : undefined}
                >
                  {p}
                </Button>
              ))}
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                disabled={currentPage === pageCount}
                onClick={() => onPageChange(currentPage + 1)}
                aria-label="Next page"
              >
                ›
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
