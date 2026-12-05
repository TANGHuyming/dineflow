import { useMemo, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import {
  Reservation,
  FormState,
  FormErrors,
  ReservationInput,
} from "@/types/Reservation";
import { useReservations } from "@/stores/ReservationStore";
import { formatTime } from "@/lib/utils";

import FieldComponent from "@/components/FieldComponent";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { DialogFooter, DialogClose } from "@/components/ui/dialog";

export default function ReservationFormComponent({
  errors,
  reservation,
  defaultDate,
  onSubmit,
}: {
  errors: FormErrors;
  reservation: Reservation | null;
  defaultDate: string;
  onSubmit: (input: ReservationInput) => void | boolean | Promise<void | boolean>;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<FormState>(() => ({
    name: reservation?.name ?? "",
    phone: reservation?.phone ?? "",
    party: String(reservation?.party ?? 2),
    date: reservation?.date ?? defaultDate,
    time: reservation?.time.slice(0, 5) ?? "19:00",
    notes: reservation?.notes ?? "",
  }));
  const { checkBookingConflict, getSlotAvailability } = useReservations();

  const liveConflict = useMemo(() => {
    if (isSubmitting) return null;
    const party = parseInt(form.party, 10);
    if (!form.date || !form.time || !Number.isFinite(party) || party <= 0) {
      return null;
    }
    return checkBookingConflict(
      {
        name: form.name,
        phone: form.phone,
        party,
        date: form.date,
        time: form.time,
        tableId: reservation?.tableId ?? null,
      },
      reservation?.id,
    );
  }, [
    isSubmitting,
    checkBookingConflict,
    form.date,
    form.name,
    form.party,
    form.phone,
    form.time,
    reservation?.id,
    reservation?.tableId,
  ]);

  const slotAvailability = useMemo(() => {
    if (isSubmitting || liveConflict) return null;
    const party = parseInt(form.party, 10);
    if (!form.date || !form.time || !Number.isFinite(party) || party <= 0) {
      return null;
    }
    return getSlotAvailability(form.date, form.time, party, reservation?.id);
  }, [
    isSubmitting,
    liveConflict,
    getSlotAvailability,
    form.date,
    form.time,
    form.party,
    reservation?.id,
  ]);

  const set = (key: keyof FormState, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const party = Number(form.party);
      const ok = await onSubmit({
        name: form.name.trim(),
        phone: form.phone.trim(),
        party,
        date: form.date,
        time: form.time,
        notes: form.notes.trim(),
      });
      if (ok !== true) {
        setIsSubmitting(false);
      }
    } catch {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <FieldComponent id="name" label="Guest name" error={errors.name}>
          <Input
            id="name"
            placeholder="e.g. Dara Chhun"
            value={form.name}
            aria-invalid={!!errors.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </FieldComponent>
        <FieldComponent id="party" label="Party size" error={errors.party}>
          <Input
            id="party"
            type="number"
            min="1"
            max="20"
            value={form.party}
            aria-invalid={!!errors.party}
            onChange={(e) => set("party", e.target.value)}
          />
        </FieldComponent>
        <FieldComponent id="phone" label="Phone (optional)">
          <Input
            id="phone"
            type="tel"
            value={form.phone}
            onChange={(e) => set("phone", e.target.value)}
            placeholder="e.g. 555-123-4567"
          />
        </FieldComponent>
        <FieldComponent id="date" label="Date" error={errors.date}>
          <DatePicker
            id="date"
            value={form.date}
            aria-invalid={!!errors.date}
            onChange={(value) => set("date", value)}
          />
        </FieldComponent>
        <FieldComponent id="time" label="Time" error={errors.time}>
          <Input
            id="time"
            type="time"
            value={form.time}
            aria-invalid={!!errors.time}
            onChange={(e) => set("time", e.target.value)}
          />
        </FieldComponent>
        <FieldComponent id="notes" label="Notes (optional)">
          <Input
            id="notes"
            placeholder="Allergies, occasion, seating request"
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </FieldComponent>

        {liveConflict && (
          <div
            role="alert"
            className="col-span-full flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{liveConflict.message}</span>
          </div>
        )}

        {!liveConflict && slotAvailability && (
          <div
            role="status"
            className="col-span-full flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-300"
          >
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              {slotAvailability.overlappingCount}{" "}
              {slotAvailability.overlappingCount === 1
                ? "booking already overlaps"
                : "bookings already overlap"}{" "}
              {formatTime(form.time)}
              {slotAvailability.remainingTablesForParty !== null
                ? ` · ${slotAvailability.remainingTablesForParty} ${
                    slotAvailability.remainingTablesForParty === 1
                      ? "table"
                      : "tables"
                  } available for a party of ${form.party}`
                : ""}
              .
            </span>
          </div>
        )}
      </div>

      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          Cancel
        </DialogClose>
        <Button type="submit" disabled={!!liveConflict || isSubmitting}>
          {reservation ? "Save changes" : "Add reservation"}
        </Button>
      </DialogFooter>
    </form>
  );
}
