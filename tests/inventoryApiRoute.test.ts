/**
 * @jest-environment node
 */
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

const mockRevalidateTag = jest.fn();
jest.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
}));

jest.mock("@/lib/auth/jwt", () => ({
  isAuthenticated: jest.fn(),
}));

jest.mock("@/lib/db/index", () => ({
  db: {
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

import { GET, POST, PUT, DELETE } from "@/app/api/inventory-items/route";
import { isAuthenticated } from "@/lib/auth/jwt";
import { db } from "@/lib/db/index";

const mockedAuth = isAuthenticated as jest.MockedFunction<
  typeof isAuthenticated
>;

// Helper to build lightweight Request mocks without global Request
const createMockRequest = (
  url: string,
  options?: { body?: unknown; formData?: FormData },
) =>
  ({
    url,
    json: async () => options?.body,
    formData: async () => options?.formData,
  }) as unknown as Request;

// Helper to mock Drizzle's chained select().from().where().orderBy().limit().offset()
const createSelectChain = (resolvedValue: unknown) => {
  const chain: any = {
    from: jest.fn(() => chain),
    leftJoin: jest.fn(() => chain),
    where: jest.fn(() => chain),
    groupBy: jest.fn(() => chain),
    orderBy: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    offset: jest.fn(() => Promise.resolve(resolvedValue)),
    then: (resolve: (val: unknown) => void) => resolve(resolvedValue),
  };
  return chain;
};

describe("Inventory API Routes (/api/inventory-items)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAuth.mockResolvedValue(true);
  });

  describe("Authentication", () => {
    test("returns 401 when unauthenticated across handlers", async () => {
      mockedAuth.mockResolvedValue(false);

      const getRes = await GET(
        createMockRequest("http://localhost/api/inventory-items"),
      );
      const postRes = await POST(
        createMockRequest("http://localhost/api/inventory-items", { body: {} }),
      );
      const putRes = await PUT(
        createMockRequest("http://localhost/api/inventory-items", { body: {} }),
      );
      const delRes = await DELETE(
        createMockRequest("http://localhost/api/inventory-items?id=i1"),
      );

      expect(getRes.status).toBe(401);
      expect(postRes.status).toBe(401);
      expect(putRes.status).toBe(401);
      expect(delRes.status).toBe(401);
    });
  });

  describe("GET /api/inventory-items", () => {
    test("returns paginated items, status/supplier counts, and no-store cache headers", async () => {
      const mockItems = [
        {
          id: "i1",
          name: "Flour",
          onHand: 10,
          lowAt: 5,
          unit: "kg",
          supplierId: "s1",
        },
      ];

      const facetRows = [
        { onHand: 10, lowAt: 5, supplierId: "s1" }, // at-par
        { onHand: 3, lowAt: 5, supplierId: "s1" }, // low
        { onHand: 0, lowAt: 5, supplierId: "s1" }, // out
        { onHand: 20, lowAt: 5, supplierId: "s2" }, // at-par
      ];

      const countChain = createSelectChain([{ total: 1 }]);
      const facetChain = createSelectChain(facetRows);
      const pagedChain = createSelectChain(mockItems.map((item) => ({ item })));

      (db.select as jest.Mock)
        .mockReturnValueOnce(countChain)
        .mockReturnValueOnce(facetChain)
        .mockReturnValueOnce(pagedChain);

      const res = await GET(
        createMockRequest(
          "http://localhost/api/inventory-items?page=2&pageSize=10&q=flour",
        ),
      );

      const json = await res.json();

      expect(pagedChain.limit).toHaveBeenCalledWith(10);
      expect(pagedChain.offset).toHaveBeenCalledWith(10); // (page 2 - 1) * 10
      expect(pagedChain.where).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store, max-age=0");
      expect(json.success).toBe(true);
      expect(json.items).toEqual(mockItems);
      expect(json.total).toBe(1);
      expect(json.totalAll).toBe(4);
      expect(json.statusCounts).toEqual({ "at-par": 2, low: 1, out: 1 });
      expect(json.supplierCounts).toEqual({ s1: 3, s2: 1 });
    });

    test("uses a single DB query for unpaginated, unfiltered requests", async () => {
      const mockItems = [
        {
          id: "i1",
          name: "Flour",
          onHand: 10,
          lowAt: 5,
          unit: "kg",
          supplierId: "s1",
        },
        {
          id: "i2",
          name: "Sugar",
          onHand: 0,
          lowAt: 5,
          unit: "kg",
          supplierId: "s1",
        },
      ];

      const allChain = createSelectChain(mockItems.map((item) => ({ item })));
      (db.select as jest.Mock).mockReturnValueOnce(allChain);

      const res = await GET(
        createMockRequest("http://localhost/api/inventory-items"),
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(db.select).toHaveBeenCalledTimes(1);
      expect(json.items).toEqual(mockItems);
      expect(json.total).toBe(2);
      expect(json.totalAll).toBe(2);
      expect(json.statusCounts).toEqual({ "at-par": 1, low: 0, out: 1 });
      expect(json.supplierCounts).toEqual({ s1: 2 });
    });

    test("skips count query for unfiltered paginated requests", async () => {
      const mockItems = [
        {
          id: "i1",
          name: "Flour",
          onHand: 10,
          lowAt: 5,
          unit: "kg",
          supplierId: "s1",
        },
      ];
      const facetRows = [
        { onHand: 10, lowAt: 5, supplierId: "s1" },
        { onHand: 0, lowAt: 5, supplierId: "s2" },
      ];

      const facetChain = createSelectChain(facetRows);
      const pagedChain = createSelectChain(mockItems.map((item) => ({ item })));
      (db.select as jest.Mock)
        .mockReturnValueOnce(facetChain)
        .mockReturnValueOnce(pagedChain);

      const res = await GET(
        createMockRequest(
          "http://localhost/api/inventory-items?page=1&pageSize=10",
        ),
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(db.select).toHaveBeenCalledTimes(2);
      expect(json.items).toEqual(mockItems);
      expect(json.total).toBe(2);
      expect(json.totalAll).toBe(2);
    });
    test("returns 500 when database query throws", async () => {
      (db.select as jest.Mock).mockImplementationOnce(() => {
        throw new Error("DB connection failed");
      });

      const res = await GET(
        createMockRequest("http://localhost/api/inventory-items"),
      );
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });
  });

  describe("POST /api/inventory-items", () => {
    test("creates an inventory item and revalidates inventory cache tag", async () => {
      const newItem = {
        id: "i1",
        name: "Tomatoes",
        onHand: 20,
        lowAt: 5,
        unit: "kg",
        supplierId: "s1",
      };

      const returningMock = jest.fn<any>().mockResolvedValue([newItem]);
      const valuesMock = jest
        .fn()
        .mockReturnValue({ returning: returningMock });
      (db.insert as jest.Mock).mockReturnValue({ values: valuesMock });

      const req = createMockRequest("http://localhost/api/inventory-items", {
        body: {
          name: "Tomatoes",
          onHand: 20,
          lowAt: 5,
          unit: "kg",
          supplierId: "s1",
        },
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(db.insert).toHaveBeenCalledTimes(1);
      expect(mockRevalidateTag).toHaveBeenCalledWith(
        "inventory",
        expect.anything(),
      );
      expect(json).toEqual({ success: true, item: newItem });
    });
  });

  describe("PUT /api/inventory-items", () => {
    test("updates an inventory item and revalidates inventory cache tag", async () => {
      const updatedItem = {
        id: "i1",
        name: "Tomatoes",
        onHand: 3,
        lowAt: 5,
      };

      const returningMock = jest.fn<any>().mockResolvedValue([updatedItem]);
      const whereMock = jest.fn().mockReturnValue({ returning: returningMock });
      const setMock = jest.fn().mockReturnValue({ where: whereMock });
      (db.update as jest.Mock).mockReturnValue({ set: setMock });

      const req = createMockRequest("http://localhost/api/inventory-items", {
        body: { id: "i1", name: "Tomatoes", onHand: 3, lowAt: 5 },
      });

      const res = await PUT(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(db.update).toHaveBeenCalledTimes(1);
      expect(setMock).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Tomatoes", onHand: 3, lowAt: 5 }),
      );
      expect(mockRevalidateTag).toHaveBeenCalledWith(
        "inventory",
        expect.anything(),
      );
      expect(json).toEqual({ success: true, item: updatedItem });
    });
  });

  describe("DELETE /api/inventory-items", () => {
    test("returns 400 when id query param is missing", async () => {
      const req = createMockRequest("http://localhost/api/inventory-items");
      const res = await DELETE(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(db.delete).not.toHaveBeenCalled();
    });

    test("deletes inventory item by id and revalidates inventory cache tag", async () => {
      const whereMock = jest.fn<any>().mockResolvedValue(undefined);
      (db.delete as jest.Mock).mockReturnValue({ where: whereMock });

      const req = createMockRequest(
        "http://localhost/api/inventory-items?id=i1",
      );
      const res = await DELETE(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(db.delete).toHaveBeenCalledTimes(1);
      expect(mockRevalidateTag).toHaveBeenCalledWith(
        "inventory",
        expect.anything(),
      );
      expect(json).toEqual({ success: true });
    });
  });
});
