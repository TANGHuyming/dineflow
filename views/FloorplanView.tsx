"use client";
import {
  useRef,
  useState,
  useEffect,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { STATUSES, STATUS_LABEL, useFloor } from "@/stores/FloorStore";
import { FloorTable, TableInput, TableStatus, Zone } from "@/types/Floor";

import FloorplanSkeleton from "@/components/floor/FloorplanSkeleton";
import TableFormComponent from "@/components/floor/TableFormComponent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, Minus, Pencil, Plus, Users } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Floor plan view                                                     */
/* ------------------------------------------------------------------ */
export default function FloorPlanView() {
  const {
    tables,
    zones,
    loading,
    addTable,
    updateTableLocal,
    updateTable,
    setStatus,
    removeTable,
    saveAllTables,
    loadData,
  } = useFloor();

  const [zone, setZone] = useState<Zone>(zones[0]);
  const [editMode, setEditMode] = useState(false);

  // Status sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = tables.find((t) => t.id === selectedId) ?? null;

  // Add / edit dialog (editing is kept after close to avoid content flicker)
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<FloorTable | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: string;
    sx: number;
    sy: number;
    moved: boolean;
  } | null>(null);

  // Same visual language as the Home page: free = outline, occupied = filled,
  // reserved = dashed. Cleaning adds an amber tint.
  const tableStyle: Record<TableStatus, string> = {
    free: "border bg-card text-foreground hover:bg-muted",
    occupied: "border border-primary bg-primary text-primary-foreground",
    reserved: "border-2 border-dashed border-primary bg-card text-foreground",
    cleaning: "border border-amber-500/60 bg-amber-500/15 text-foreground",
  };

  const swatchStyle: Record<TableStatus, string> = {
    free: "border bg-card",
    occupied: "border border-primary bg-primary",
    reserved: "border border-dashed border-primary bg-card",
    cleaning: "border border-amber-500/60 bg-amber-500/15",
  };

  const statusBadge: Record<TableStatus, string> = {
    free: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    occupied: "bg-primary text-primary-foreground",
    reserved:
      "border border-dashed border-primary bg-transparent text-foreground",
    cleaning: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  };

  const zoneTables = tables.filter((t) => t.zone === zone);
  const countBy = (s: TableStatus) =>
    tables.filter((t) => t.status === s).length;
  const seatedGuests = tables.reduce((sum, t) => sum + t.guests, 0);
  const nextNumber = tables.reduce((max, t) => Math.max(max, t.number), 0) + 1;

  /* ------------------------------------------------------------------ */
  /* Constants + helpers                                                 */
  /* ------------------------------------------------------------------ */
  const clamp = (n: number, min: number, max: number) =>
    Math.min(max, Math.max(min, n));

  const round1 = (n: number) => Math.round(n * 10) / 10;

  const tableBox = (t: FloorTable) => {
    const base = t.seats <= 2 ? 64 : t.seats <= 4 ? 80 : 96;
    return t.shape === "rect"
      ? { width: Math.round(base * 1.6), height: base }
      : { width: base, height: base };
  };

  /* Open things */
  function openDetails(t: FloorTable) {
    setSelectedId(t.id || null);
    setSheetOpen(true);
  }

  function openAdd() {
    setEditing(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEdit(t: FloorTable) {
    setEditing(t);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  async function handleSave(input: TableInput) {
    try {
      if (editing && editing.id) {
        await updateTable(editing.id, input);
      } else {
        await addTable(input);
      }
      setFormOpen(false);
    } catch {
      // Error toast is already displayed by FloorStore; keep dialog open.
    }
  }

  async function handleRemove() {
    try {
      if (editing && editing.id) {
        await removeTable(editing.id);
      }
      setFormOpen(false);
    } catch {
      // Error toast is already displayed by FloorStore; keep dialog open.
    }
  }

  /* Dragging (edit mode only) */
  function onPointerDown(e: PointerEvent<HTMLButtonElement>, t: FloorTable) {
    if (!editMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (t.id) {
      drag.current = { id: t.id, sx: e.clientX, sy: e.clientY, moved: false };
    }
  }

  function onPointerMove(e: PointerEvent<HTMLButtonElement>, t: FloorTable) {
    const d = drag.current;
    if (!d || d.id !== t.id || !canvasRef.current) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true;
    const rect = canvasRef.current.getBoundingClientRect();
    updateTableLocal(t.id, {
      x: round1(clamp(((e.clientX - rect.left) / rect.width) * 100, 8, 92)),
      y: round1(clamp(((e.clientY - rect.top) / rect.height) * 100, 12, 88)),
    });
  }

  function onPointerUp(_e: PointerEvent<HTMLButtonElement>, t: FloorTable) {
    const d = drag.current;
    drag.current = null;
    // A press with no movement counts as a click: open the edit dialog.
    if (d && d.id === t.id && !d.moved) openEdit(t);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, t: FloorTable) {
    if (!editMode) return;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-2, 0],
      ArrowRight: [2, 0],
      ArrowUp: [0, -2],
      ArrowDown: [0, 2],
    };
    const delta = moves[e.key];
    if (delta) {
      e.preventDefault();
      if (t.id) {
        updateTable(t.id, {
          x: clamp(t.x + delta[0], 8, 92),
          y: clamp(t.y + delta[1], 12, 88),
        });
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openEdit(t);
    }
  }

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return <FloorplanSkeleton />;
  }

  return (
    <div className="min-h-screen space-y-4 bg-[radial-gradient(circle,var(--color-border)_1px,transparent_1px)] bg-size-[24px_24px]">
      <h1 className="sr-only">Floor plan</h1>
      {/* Zone tabs + edit controls */}
      <div className="flex flex-col lg:flex-row items-end lg:items-center justify-between gap-3">
        <Tabs
          value={zone}
          onValueChange={(v) => setZone(v as Zone)}
          className="w-full lg:w-3/4"
        >
          <TabsList className="w-full">
            {zones.map((z) => (
              <TabsTrigger
                key={z}
                value={z}
                className="cursor-pointer gap-2 px-3 w-full"
              >
                {z}
                <span className="text-xs tabular-nums text-muted-foreground">
                  {tables.filter((t) => t.zone === z).length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          {editMode && (
            <Button size="sm" variant="outline" onClick={openAdd}>
              <Plus className="size-4" />
              Add table
            </Button>
          )}
          <Button
            size="sm"
            variant={editMode ? "default" : "outline"}
            aria-pressed={editMode}
            onClick={async () => {
              if (editMode) {
                // Exiting edit mode: persist all current positions/changes to backend database
                await saveAllTables();
              }
              setEditMode((v) => !v);
              setSheetOpen(false);
            }}
          >
            {editMode ? (
              <Check className="size-4" />
            ) : (
              <Pencil className="size-4" />
            )}
            {editMode ? "Done" : "Edit layout"}
          </Button>
        </div>
      </div>

      {/* Legend + totals */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {STATUSES.map((s) => (
          <span
            key={s}
            className="flex items-center gap-2 text-muted-foreground"
          >
            <span className={cn("size-3.5 rounded-sm", swatchStyle[s])} />
            {STATUS_LABEL[s]}
            <span className="tabular-nums text-foreground">{countBy(s)}</span>
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">
          <Users className="size-4" />
          <span className="tabular-nums text-foreground">{seatedGuests}</span>
          guests seated
        </span>
      </div>

      <p className="min-h-5 text-sm text-muted-foreground">
        {editMode
          ? "Drag tables to move them. Select one to change its seats or remove it. Arrow keys nudge a focused table."
          : "Select a table to see its status and open its order."}
      </p>

      {/* Canvas */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div
          ref={canvasRef}
          className="relative h-130"
          style={{
            backgroundImage:
              "radial-gradient(var(--border) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        >
          {zoneTables.length === 0 && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              No tables in this area yet.
            </p>
          )}

          {zoneTables.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-label={`Table ${t.number}, ${STATUS_LABEL[t.status].toLowerCase()}, ${t.seats} seats`}
              onClick={() => !editMode && openDetails(t)}
              onPointerDown={(e) => onPointerDown(e, t)}
              onPointerMove={(e) => onPointerMove(e, t)}
              onPointerUp={(e) => onPointerUp(e, t)}
              onKeyDown={(e) => onKeyDown(e, t)}
              style={{
                left: `${t.x}%`,
                top: `${t.y}%`,
                transform: "translate(-50%, -50%)",
                ...tableBox(t),
              }}
              className={cn(
                "absolute flex flex-col items-center justify-center gap-0.5 transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                t.shape === "round" ? "rounded-full" : "rounded-xl",
                tableStyle[t.status],
                editMode && "cursor-grab touch-none active:cursor-grabbing",
                sheetOpen && selectedId === t.id && "ring-2 ring-ring",
              )}
            >
              <span className="text-sm font-semibold tabular-nums">
                {t.number}
              </span>
              <span className="text-xs tabular-nums opacity-80">
                {t.status === "occupied"
                  ? `${t.guests}/${t.seats}`
                  : `${t.seats} seats`}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Status sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-sm"
        >
          {selected && (
            <>
              <SheetHeader className="border-b p-4 pr-12">
                <SheetTitle className="flex items-center gap-2">
                  Table {selected.number}
                  <Badge
                    className={cn(
                      "rounded-full font-normal",
                      statusBadge[selected.status],
                    )}
                  >
                    {STATUS_LABEL[selected.status]}
                  </Badge>
                </SheetTitle>
                <SheetDescription>
                  {selected.zone} · {selected.seats} seats
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-6 overflow-y-auto p-4">
                <div className="space-y-2">
                  <div className="text-sm font-medium">Status</div>
                  <div className="grid grid-cols-2 gap-2">
                    {STATUSES.map((s) => (
                      <Button
                        key={s}
                        variant={selected.status === s ? "default" : "outline"}
                        aria-pressed={selected.status === s}
                        onClick={() => {
                          if (selected.id) {
                            setStatus(selected.id, s);
                          }
                        }}
                      >
                        {STATUS_LABEL[s]}
                      </Button>
                    ))}
                  </div>
                </div>

                {selected.status === "occupied" && (
                  <div className="space-y-2">
                    <div className="text-sm font-medium">Guests seated</div>
                    <div className="flex items-center justify-between rounded-md border p-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={selected.guests <= 1}
                        aria-label="Remove one guest"
                        onClick={() => {
                          if (selected.id) {
                            updateTable(selected.id, {
                              guests: selected.guests - 1,
                            });
                          }
                        }}
                      >
                        <Minus className="size-4" />
                      </Button>
                      <span className="text-sm tabular-nums">
                        {selected.guests} of {selected.seats}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={selected.guests >= selected.seats}
                        aria-label="Add one guest"
                        onClick={() => {
                          if (selected.id) {
                            updateTable(selected.id, {
                              guests: selected.guests + 1,
                            });
                          }
                        }}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <SheetFooter className="border-t p-4">
                <Button
                  nativeButton={false}
                  render={<Link href={`/order?table=${selected.number}`} />}
                >
                  Open order for table {selected.number}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Add / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="border-b pb-4">
            <DialogTitle>
              {editing ? `Edit table ${editing.number}` : "Add table"}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? "Changes apply to the floor plan right away."
                : "The new table appears in the current area. Drag it into place."}
            </DialogDescription>
          </DialogHeader>
          <TableFormComponent
            key={formKey}
            table={editing}
            defaultZone={zone}
            nextNumber={nextNumber}
            onSubmit={handleSave}
            onRemove={handleRemove}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
