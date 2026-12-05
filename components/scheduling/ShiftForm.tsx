"use client";

import { useRef, useState, type FormEvent } from "react";
import FieldComponent from "@/components/FieldComponent";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  getRestaurantDate,
  getRestaurantTimeInput,
  getShiftError,
  toRestaurantTimestamp,
} from "@/lib/scheduling";
import { uid } from "@/lib/utils";
import type { Shift, StaffMember } from "@/types/Scheduling";

export default function ShiftForm({
  shift,
  defaultStaffId,
  defaultDate,
  staff,
  shifts,
  onSave,
  onDelete,
  onCancel,
}: {
  shift: Shift | null;
  defaultStaffId: string;
  defaultDate: string;
  staff: StaffMember[];
  shifts: Shift[];
  onSave: (shift: Shift) => void | Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(() => ({
    staffId: shift?.staffId ?? defaultStaffId,
    startDate: shift ? getRestaurantDate(shift.startsAt) : defaultDate,
    startTime: shift ? getRestaurantTimeInput(shift.startsAt) : "11:00",
    endDate: shift ? getRestaurantDate(shift.endsAt) : defaultDate,
    endTime: shift ? getRestaurantTimeInput(shift.endsAt) : "19:00",
    notes: shift?.notes ?? "",
  }));
  const [errors, setErrors] = useState<
    Partial<Record<keyof typeof form, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      // End-before-start errors span the start/end range; clear paired errors on edit.
      if (
        field === "startDate" ||
        field === "startTime" ||
        field === "endDate" ||
        field === "endTime"
      ) {
        delete next.endDate;
        delete next.endTime;
      }
      return next;
    });
    setFormError(null);
  }

  async function remove() {
    if (!shift || !onDelete || submitting.current || !window.confirm("Delete this shift?")) return;
    submitting.current = true;
    setPending(true);
    setFormError(null);
    try {
      await onDelete(shift.id);
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "Could not delete shift.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function parseEndpoint(
    date: string,
    time: string,
    dateField: "startDate" | "endDate",
    timeField: "startTime" | "endTime",
    nextErrors: Partial<Record<keyof typeof form, string>>,
  ): string | null {
    try {
      return toRestaurantTimestamp(date, time);
    } catch (cause) {
      if (!(cause instanceof RangeError)) throw cause;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        nextErrors[dateField] = cause.message;
      } else if (!/^\d{2}:\d{2}$/.test(time)) {
        nextErrors[timeField] = cause.message;
      } else {
        nextErrors[dateField] = cause.message;
      }
      return null;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const nextErrors: Partial<Record<keyof typeof form, string>> = {};

    if (
      !staff.some(
        (person) => person.id === form.staffId && person.isActive !== false,
      )
    ) {
      nextErrors.staffId = "Choose an active employee.";
    }

    const startsAt = parseEndpoint(
      form.startDate,
      form.startTime,
      "startDate",
      "startTime",
      nextErrors,
    );
    const endsAt = parseEndpoint(
      form.endDate,
      form.endTime,
      "endDate",
      "endTime",
      nextErrors,
    );

    if (Object.keys(nextErrors).length > 0 || !startsAt || !endsAt) {
      setErrors(nextErrors);
      setFormError(null);
      return;
    }

    const nextShift: Shift = {
      id: shift?.id ?? uid(),
      staffId: form.staffId,
      startsAt,
      endsAt,
      notes: form.notes.trim(),
    };

    const validationError = getShiftError(nextShift, shifts, staff);
    if (validationError) {
      if (Date.parse(endsAt) <= Date.parse(startsAt)) {
        const target = form.endDate < form.startDate ? "endDate" : "endTime";
        setErrors({ [target]: validationError });
        setFormError(null);
      } else {
        setErrors({});
        setFormError(validationError);
      }
      return;
    }

    submitting.current = true;
    setPending(true);
    setErrors({});
    setFormError(null);
    try {
      await onSave(nextShift);
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "Could not save shift.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-busy={pending}
      className="space-y-5"
    >
      <fieldset disabled={pending} className="space-y-5">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {formError}
          </div>
        )}

        <FieldComponent
          id="shift-employee"
          label="Employee"
          error={errors.staffId}
        >
          <select
            id="shift-employee"
            name="staffId"
            required
            aria-invalid={!!errors.staffId}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"
            value={form.staffId}
            onChange={(event) => update("staffId", event.target.value)}
          >
            <option value="">Choose an employee</option>
            {staff.map((person) => (
              <option
                key={person.id}
                value={person.id}
                disabled={person.isActive === false}
              >
                {person.name}
              </option>
            ))}
          </select>
        </FieldComponent>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(
            [
              ["startDate", "Start date", "date"],
              ["startTime", "Start time", "time"],
              ["endDate", "End date", "date"],
              ["endTime", "End time", "time"],
            ] as const
          ).map(([field, label, type]) => (
            <div key={field} className="min-w-0">
              <FieldComponent
                id={`shift-${field}`}
                label={label}
                error={errors[field]}
              >
                {type === "date" ? (
                  <DatePicker
                    id={`shift-${field}`}
                    value={form[field]}
                    aria-invalid={!!errors[field]}
                    onChange={(value) => update(field, value)}
                  />
                ) : (
                  <Input
                    id={`shift-${field}`}
                    name={field}
                    type={type}
                    required
                    className="h-10"
                    value={form[field]}
                    aria-invalid={!!errors[field]}
                    onChange={(event) => update(field, event.target.value)}
                  />
                )}
              </FieldComponent>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          For overnight shifts, set the end date to the next day.
        </p>

        <FieldComponent
          id="shift-notes"
          label="Notes (optional)"
          error={errors.notes}
        >
          <Textarea
            id="shift-notes"
            name="notes"
            value={form.notes}
            aria-invalid={!!errors.notes}
            onChange={(event) => update("notes", event.target.value)}
            placeholder="Station, handover, or other shift details"
            rows={3}
            maxLength={2000}
          />
        </FieldComponent>

        <DialogFooter className="m-0 flex-wrap rounded-lg border p-3">
          {shift && onDelete && (
            <Button
              type="button"
              variant="destructive"
              className="sm:mr-auto"
              onClick={remove}
            >
              Delete shift
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">
            {pending ? "Saving…" : shift ? "Save changes" : "Add shift"}
          </Button>
        </DialogFooter>
      </fieldset>
    </form>
  );
}
