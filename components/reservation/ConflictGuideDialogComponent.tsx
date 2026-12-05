import { AlertTriangle, Clock, Info, ShieldAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function ConflictGuideDialogComponent({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="border-b pb-3">
          <DialogTitle>Reservation conflict guide</DialogTitle>
          <DialogDescription>
            How DineFlow checks table availability and prevents double-bookings.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs leading-relaxed">
          <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3">
            <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium text-foreground">
                90-minute dining window
              </p>
              <p className="text-muted-foreground">
                Two bookings on the same date overlap when their start times are
                less than 90 minutes apart (for example, 7:00 PM overlaps
                5:31 PM–8:29 PM, while 5:30 PM and 8:30 PM do not).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3">
            <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium text-foreground">
                Table capacity &amp; duplicate guests
              </p>
              <p className="text-muted-foreground">
                Assigned tables must fit the party size and cannot overlap
                another active booking. Unassigned bookings also count toward
                remaining table capacity. The same guest (by phone, or by name
                when phone is blank) cannot hold two overlapping bookings.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sky-800 dark:text-sky-300">
            <Info className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Blue notice (Allowed)</p>
              <p>
                Other bookings overlap this time, but tables are still
                available for your party size. You can still save the
                reservation.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Amber alert (Blocked)</p>
              <p>
                A conflict prevents saving (duplicate guest, table clash, or no
                remaining table for the party size). Adjust the date, time, or
                party size to continue.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium text-foreground">Past bookings</p>
              <p className="text-muted-foreground">
                Unseated booked reservations whose 90-minute window has already
                passed are ignored. Seated reservations remain active until
                marked completed.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button type="button">Got it</Button>} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
