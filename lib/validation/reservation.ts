import { z } from "zod";

export const reservationBaseSchema = z.object({
  name: z.string().trim().min(1, "Enter the guest's name."),
  phone: z.string().trim().min(1, "Enter a phone number."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."),
  party: z
    .number({ message: "Enter the party size." })
    .int("Party size must be a whole number.")
    .min(1, "Party must be at least 1.")
    .max(20, "Party can't be larger than 20."),
  notes: z.string().max(500, "Keep notes under 500 characters.").optional(),
});

export function createReservationSchema(today: string) {
  return reservationBaseSchema
    .refine((v) => v.date >= today, {
      message: "Date can't be in the past.",
      path: ["date"],
    })
    .refine((v) => v.time >= "09:00" && v.time <= "22:00", {
      message: "Time must be between 9:00 and 22:00.",
      path: ["time"],
    });
}

export type ReservationSchemaInput = z.infer<typeof reservationBaseSchema>;
