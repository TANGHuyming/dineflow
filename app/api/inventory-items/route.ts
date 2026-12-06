import { NextResponse } from "next/server";
import { unstable_cache, revalidateTag } from "next/cache";
import { db } from "@/lib/db/index";
import { inventoryItems, suppliers } from "@/lib/db/schema";
import { isAuthenticated } from "@/lib/auth/jwt";
import { and, asc, count, eq, gt, ilike, inArray, lte, or } from "drizzle-orm";

export const INVENTORY_CACHE_TAG = "inventory";

const getCachedInventoryPage = unstable_cache(
  async (
    page: number | null,
    pageSize: number,
    q: string,
    statusesKey: string,
    supplierIdsKey: string,
  ) => {
    const statuses = statusesKey ? statusesKey.split(",") : [];
    const supplierIds = supplierIdsKey ? supplierIdsKey.split(",") : [];
    const conditions = [];

    if (q) {
      conditions.push(
        or(
          ilike(inventoryItems.name, `%${q}%`),
          ilike(suppliers.name, `%${q}%`),
        ),
      );
    }

    if (supplierIds.length > 0) {
      conditions.push(inArray(inventoryItems.supplierId, supplierIds));
    }

    if (statuses.length > 0) {
      const statusClauses = [];
      if (statuses.includes("out")) {
        statusClauses.push(lte(inventoryItems.onHand, 0));
      }
      if (statuses.includes("low")) {
        statusClauses.push(
          and(
            gt(inventoryItems.onHand, 0),
            lte(inventoryItems.onHand, inventoryItems.lowAt),
          ),
        );
      }
      if (statuses.includes("at-par")) {
        statusClauses.push(gt(inventoryItems.onHand, inventoryItems.lowAt));
      }
      if (statusClauses.length > 0) {
        conditions.push(or(...statusClauses));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const buildBaseQuery = () =>
      db
        .select({ item: inventoryItems })
        .from(inventoryItems)
        .leftJoin(suppliers, eq(inventoryItems.supplierId, suppliers.id))
        .where(whereClause)
        .orderBy(asc(inventoryItems.name));

    const computeFacets = (
      facetRows: Array<{
        onHand: number;
        lowAt: number;
        supplierId: string | null;
      }>,
    ) => {
      const statusCounts = { "at-par": 0, low: 0, out: 0 };
      const supplierCounts: Record<string, number> = {};
      for (const row of facetRows) {
        if (row.onHand <= 0) statusCounts.out++;
        else if (row.onHand <= row.lowAt) statusCounts.low++;
        else statusCounts["at-par"]++;

        if (row.supplierId) {
          supplierCounts[row.supplierId] =
            (supplierCounts[row.supplierId] ?? 0) + 1;
        }
      }
      return { statusCounts, supplierCounts };
    };

    // Unpaginated, unfiltered requests (e.g., HomeView / lookup initialization)
    // already fetch every row, so compute totals and facets in a single query.
    if (page === null && !whereClause) {
      const rows = await buildBaseQuery();
      const items = rows.map((r) => r.item);
      const { statusCounts, supplierCounts } = computeFacets(items);
      return {
        items,
        total: items.length,
        totalAll: items.length,
        statusCounts,
        supplierCounts,
      };
    }

    let filteredTotal: number | null = null;
    if (page !== null && whereClause) {
      const [{ total }] = await db
        .select({ total: count() })
        .from(inventoryItems)
        .leftJoin(suppliers, eq(inventoryItems.supplierId, suppliers.id))
        .where(whereClause);
      filteredTotal = total;
    }

    const allForFacets = await db
      .select({
        onHand: inventoryItems.onHand,
        lowAt: inventoryItems.lowAt,
        supplierId: inventoryItems.supplierId,
      })
      .from(inventoryItems);

    const { statusCounts, supplierCounts } = computeFacets(allForFacets);
    const baseQuery = buildBaseQuery();
    const rows =
      page !== null
        ? await baseQuery.limit(pageSize).offset((page - 1) * pageSize)
        : await baseQuery;

    const total =
      filteredTotal !== null
        ? filteredTotal
        : whereClause
          ? rows.length
          : allForFacets.length;

    return {
      items: rows.map((r) => r.item),
      total,
      totalAll: allForFacets.length,
      statusCounts,
      supplierCounts,
    };
  },
  ["inventory-items-paginated"],
  { tags: [INVENTORY_CACHE_TAG], revalidate: 60 },
);

export async function GET(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get("page");
    const page = pageParam ? Math.max(1, Number(pageParam) || 1) : null;
    const pageSize = Math.min(
      100,
      Math.max(1, Number(searchParams.get("pageSize")) || 10),
    );
    const q = searchParams.get("q")?.trim() ?? "";
    const statusesKey = [
      ...new Set(searchParams.getAll("status").filter(Boolean)),
    ]
      .sort()
      .join(",");
    const supplierIdsKey = [
      ...new Set(searchParams.getAll("supplierId").filter(Boolean)),
    ]
      .sort()
      .join(",");

    const result = await getCachedInventoryPage(
      page,
      pageSize,
      q,
      statusesKey,
      supplierIdsKey,
    );

    return NextResponse.json(
      { success: true, ...result },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Inventory GET error:", error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to fetch inventory",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    const { name, unit, onHand, par, lowAt, expires, supplierId } = body;

    const [item] = await db
      .insert(inventoryItems)
      .values({
        name,
        unit,
        onHand: Number(onHand),
        par: Number(par),
        lowAt: Number(lowAt),
        expires: expires || null,
        supplierId,
      })
      .returning();

    // Invalidate the cache for inventory items
    revalidateTag(INVENTORY_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true, item });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to save inventory item",
      },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    const { id, name, unit, onHand, par, lowAt, expires, supplierId } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Item ID is required" },
        { status: 400 },
      );
    }

    const [item] = await db
      .update(inventoryItems)
      .set({
        name,
        unit,
        onHand: Number(onHand),
        par: Number(par),
        lowAt: Number(lowAt),
        expires: expires || null,
        supplierId,
      })
      .where(eq(inventoryItems.id, id))
      .returning();

    // Invalidate the cache for inventory items
    revalidateTag(INVENTORY_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true, item });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to update inventory item",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Item ID is required" },
        { status: 400 },
      );
    }

    await db.delete(inventoryItems).where(eq(inventoryItems.id, id));

    // Invalidate the cache for inventory items
    revalidateTag(INVENTORY_CACHE_TAG, { expire: 0 });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to delete inventory item",
      },
      { status: 500 },
    );
  }
}
