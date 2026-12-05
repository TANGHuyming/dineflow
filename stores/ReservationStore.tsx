"use client";
import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { useFloor } from "@/stores/FloorStore";
import {
  Reservation,
  ReservationInput,
  ReservationStatus,
} from "@/types/Reservation";
import {
  getReservationsApi,
  addReservationApi,
  updateReservationApi,
} from "@/lib/api/reservations";
import { createNotificationApi } from "@/lib/api/notifications";
import {
  findBookingConflict,
  findTableAssignmentConflict,
  findTableConflict,
  getTimeSlotAvailability,
  type BookingConflict,
  type TimeSlotAvailability,
} from "@/lib/reservations/conflicts";
import { formatDate, formatTime } from "@/lib/utils";
import { toast } from "sonner";

/* ------------------------------------------------------------------ */
/* Types & Helpers                                                     */
/* ------------------------------------------------------------------ */
export const STATUS_LABEL: Record<ReservationStatus, string> = {
  booked: "Booked",
  seated: "Seated",
  completed: "Completed",
  cancelled: "Cancelled",
  "no-show": "No-show",
};

function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const todayISO = () => toISO(new Date());

export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return toISO(new Date(y, m - 1, d + n));
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */
type ReservationContextValue = {
  reservations: Reservation[];
  loading: boolean;
  addReservation: (input: ReservationInput) => Promise<Reservation | void>;
  updateReservation: (id: string, input: ReservationInput) => Promise<boolean>;
  assignTable: (id: string, tableId: string | null) => Promise<void>;
  seatReservation: (id: string) => Promise<void>;
  completeReservation: (id: string) => Promise<void>;
  cancelReservation: (
    id: string,
    reason: "cancelled" | "no-show",
  ) => Promise<void>;
  tableConflict: (
    tableId: string,
    date: string,
    time: string,
    excludeId?: string,
  ) => Reservation | undefined;
  checkBookingConflict: (
    candidate: {
      name: string;
      phone?: string;
      party: number;
      date: string;
      time: string;
      tableId?: string | null;
    },
    excludeId?: string,
  ) => BookingConflict | null;
  getSlotAvailability: (
    date: string,
    time: string,
    party: number,
    excludeId?: string,
  ) => TimeSlotAvailability | null;
  loadData: () => Promise<void>;
};

const ReservationContext = createContext<ReservationContextValue | null>(null);

export function ReservationProvider({ children }: { children: ReactNode }) {
  const { tables, setStatus, updateTable } = useFloor();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getReservationsApi();
      setReservations(data);
    } catch (error) {
      console.error("Failed to fetch reservations:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const checkBookingConflict: ReservationContextValue["checkBookingConflict"] = (
    candidate,
    excludeId,
  ) =>
    findBookingConflict({
      reservations,
      tables,
      candidate,
      excludeId,
    });

  const getSlotAvailability: ReservationContextValue["getSlotAvailability"] = (
    date,
    time,
    party,
    excludeId,
  ) =>
    getTimeSlotAvailability({
      reservations,
      tables,
      date,
      time,
      party,
      excludeId,
    });

  function releaseIfUnheld(tableId: string, list: Reservation[]) {
    const table = tables.find((t) => t.id === tableId);
    if (!table || table.status !== "reserved") return;
    const today = todayISO();
    const stillHeld = list.some(
      (r) => r.tableId === tableId && r.status === "booked" && r.date === today,
    );
    if (!stillHeld) setStatus(tableId, "free");
  }

  const addReservation = async (input: ReservationInput) => {
    const conflict = checkBookingConflict(input);
    if (conflict) {
      toast.error(conflict.message);
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const optimistic: Reservation = {
      ...input,
      id: tempId,
      status: "booked",
      tableId: null,
    };
    setReservations((prev) => [...prev, optimistic]);

    try {
      const saved = await addReservationApi(input);
      setReservations((prev) => prev.map((r) => (r.id === tempId ? saved : r)));

      // Notify users when a new reservation is added
      // This could be useful for staff to be aware of new bookings
      await createNotificationApi({
        title: "New Reservation",
        message: `New reservation for ${input.name} on ${formatDate(
          input.date,
        )} at ${formatTime(input.time)}.`,
        type: "reservation_update",
      });

      toast.success(`Reservation for ${input.name} added successfully.`);
      return saved;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to add reservation.",
      );
      loadData();
    }
  };

  const updateReservation = async (id: string, input: ReservationInput) => {
    const current = reservations.find((r) => r.id === id);
    if (!current) return false;

    const tableId = current.tableId;
    const conflict = checkBookingConflict({ ...input, tableId }, id);
    if (conflict) {
      toast.error(conflict.message);
      return false;
    }

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...input, tableId } : r)),
    );

    try {
      await updateReservationApi({ id, ...input, tableId });
      if (current.tableId && current.tableId !== tableId) {
        releaseIfUnheld(current.tableId, reservations);
      }

      // notify users when reservation is updated
      await createNotificationApi({
        title: "Reservation Updated",
        message: `Reservation for ${input.name} on ${formatDate(
          input.date,
        )} at ${formatTime(input.time)} has been updated.`,
        type: "reservation_update",
      });

      toast.success(`Reservation for ${input.name} updated successfully.`);
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to update reservation.",
      );
      loadData();
      return false;
    }
  };

  const assignTable = async (id: string, tableId: string | null) => {
    const current = reservations.find((r) => r.id === id);
    if (!current) return;

    if (tableId) {
      const conflict = findTableAssignmentConflict({
        reservations,
        tables,
        tableId,
        date: current.date,
        time: current.time,
        party: current.party,
        excludeId: id,
      });
      if (conflict) {
        toast.error(conflict.message);
        return;
      }
    }

    const previous = current.tableId;

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, tableId } : r)),
    );

    try {
      await updateReservationApi({ id, tableId });
      if (previous && previous !== tableId)
        releaseIfUnheld(previous, reservations);

      if (
        tableId &&
        current.status === "booked" &&
        current.date === todayISO()
      ) {
        const table = tables.find((t) => t.id === tableId);
        if (table?.status === "free") setStatus(tableId, "reserved");
      }

      toast.success(
        `Table assignment for ${current.name} updated successfully.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to assign table to reservation.",
      );
      loadData();
    }
  };

  const seatReservation = async (id: string) => {
    const current = reservations.find((r) => r.id === id);
    if (!current || current.status !== "booked" || !current.tableId) return;

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "seated" } : r)),
    );

    try {
      await updateReservationApi({ id, status: "seated" });
      setStatus(current.tableId, "occupied");
      updateTable(current.tableId, { guests: current.party });

      // notify users when reservation is seated
      await createNotificationApi({
        title: "Reservation Seated",
        message: `Reservation for ${current.name} on ${formatDate(
          current.date,
        )} at ${formatTime(current.time)} has been seated.`,
        type: "reservation_update",
      });

      toast.success(`Reservation for ${current.name} is now seated.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to seat reservation.",
      );
      loadData();
    }
  };

  const completeReservation = async (id: string) => {
    const current = reservations.find((r) => r.id === id);
    if (!current || current.status !== "seated") return;

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "completed" } : r)),
    );

    try {
      await updateReservationApi({ id, status: "completed" });
      if (current.tableId) setStatus(current.tableId, "cleaning");

      // notify users when reservation is completed
      await createNotificationApi({
        title: "Reservation Completed",
        message: `Reservation for ${current.name} on ${formatDate(
          current.date,
        )} at ${formatTime(current.time)} has been completed.`,
        type: "reservation_update",
      });

      toast.success(`Reservation for ${current.name} is now completed.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to complete reservation.",
      );
      loadData();
    }
  };

  const cancelReservation = async (
    id: string,
    reason: "cancelled" | "no-show",
  ) => {
    const current = reservations.find((r) => r.id === id);
    if (!current) return;

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: reason } : r)),
    );

    try {
      await updateReservationApi({ id, status: reason });
      if (current.tableId) releaseIfUnheld(current.tableId, reservations);

      // notify users when reservation is cancelled or marked as no-show
      // This could be useful for staff to be aware of cancellations or no-shows
      await createNotificationApi({
        title: `Reservation ${reason === "cancelled" ? "Cancelled" : "No-show"}`,
        message: `Reservation for ${current.name} on ${formatDate(
          current.date,
        )} at ${formatTime(current.time)} has been ${
          reason === "cancelled" ? "cancelled" : "marked as no-show"
        }.`,
        type: "reservation_cancelled",
      });

      toast.success(`Reservation for ${current.name} has been ${reason}.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to cancel reservation.",
      );
      loadData();
    }
  };

  const value: ReservationContextValue = {
    reservations,
    loading,
    addReservation,
    updateReservation,
    assignTable,
    seatReservation,
    completeReservation,
    cancelReservation,
    tableConflict: (tableId, date, time, excludeId) =>
      findTableConflict(reservations, tableId, date, time, excludeId),
    checkBookingConflict,
    getSlotAvailability,
    loadData,
  };

  return (
    <ReservationContext.Provider value={value}>
      {children}
    </ReservationContext.Provider>
  );
}

export function useReservations() {
  const ctx = useContext(ReservationContext);
  if (!ctx) {
    throw new Error(
      "useReservations must be used inside <ReservationProvider>",
    );
  }
  return ctx;
}
