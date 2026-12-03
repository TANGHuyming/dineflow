import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { SCHEDULING_CACHE_TAG } from "@/app/api/scheduling/route";
import { requireSchedulingManager, SchedulingAccessError } from "@/lib/auth/scheduling";
import { deleteStaffShift, saveStaffShift, SchedulingError } from "@/lib/db/scheduling";

type Context = { params: Promise<{ id: string }> };

async function changeShift(request: Request, { params }: Context) {
  try {
    await requireSchedulingManager();
    const { id } = await params;
    const shift = request.method === "DELETE"
      ? await deleteStaffShift(id)
      : await saveStaffShift(await request.json().catch(() => null), id);
    revalidateTag(SCHEDULING_CACHE_TAG, { expire: 0 });
    return NextResponse.json({ shift });
  } catch (error) {
    if (error instanceof SchedulingAccessError || error instanceof SchedulingError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error("Failed to change shift", error);
    return NextResponse.json({ message: "Could not change shift." }, { status: 500 });
  }
}

export { changeShift as PATCH, changeShift as DELETE };
