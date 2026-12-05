import { useState } from "react";
import {
  Reservation,
  FormState,
  FormErrors,
  ReservationInput,
} from "@/types/Reservation";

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
  onSubmit: (input: ReservationInput) => void;
}) {
  const [form, setForm] = useState<FormState>(() => ({
    name: reservation?.name ?? "",
    phone: reservation?.phone ?? "",
    party: String(reservation?.party ?? 2),
    date: reservation?.date ?? defaultDate,
    time: reservation?.time.slice(0, 5) ?? "19:00",
    notes: reservation?.notes ?? "",
  }));
  const set = (key: keyof FormState, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  function handleSubmit(e: any) {
    e.preventDefault();
    const party = Number(form.party);

    onSubmit({
      name: form.name.trim(),
      phone: form.phone.trim(),
      party,
      date: form.date,
      time: form.time,
      notes: form.notes.trim(),
    });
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
      </div>

      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          Cancel
        </DialogClose>
        <Button type="submit">
          {reservation ? "Save changes" : "Add reservation"}
        </Button>
      </DialogFooter>
    </form>
  );
}
