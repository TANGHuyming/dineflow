/**
 * @jest-environment node
 */
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

const cacheStore = new Map<string, unknown>();
const cacheRegistrations: Array<{
  keyParts?: string[];
  options?: { tags?: string[]; revalidate?: number | false };
}> = [];
const mockRevalidateTag = jest.fn();

jest.mock("next/cache", () => ({
  unstable_cache: (
    fn: (...args: unknown[]) => Promise<unknown>,
    keyParts?: string[],
    options?: { tags?: string[]; revalidate?: number | false },
  ) => {
    cacheRegistrations.push({ keyParts, options });
    return async (...args: unknown[]) => {
      const cacheKey = JSON.stringify({ keyParts, args });
      if (cacheStore.has(cacheKey)) {
        return cacheStore.get(cacheKey);
      }
      const value = await fn(...args);
      cacheStore.set(cacheKey, value);
      return value;
    };
  },
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
}));

jest.mock("@/lib/db/index", () => ({
  db: {
    select: jest.fn(),
  },
}));

jest.mock("@/lib/auth/orders", () => ({
  canReadKitchenNotes: jest.fn(),
}));

import { GET, MENU_CACHE_TAG } from "@/app/api/orders/route";
import { db } from "@/lib/db/index";
import { canReadKitchenNotes } from "@/lib/auth/orders";

const mockedCanReadNotes = canReadKitchenNotes as jest.MockedFunction<
  typeof canReadKitchenNotes
>;

const createSelectChain = (resolvedValue: unknown) => {
  const chain: {
    from: jest.Mock;
    leftJoin: jest.Mock;
    where: jest.Mock;
    orderBy: jest.Mock;
    then: (resolve: (val: unknown) => void) => void;
  } = {
    from: jest.fn(() => chain),
    leftJoin: jest.fn(() => chain),
    where: jest.fn(() => chain),
    orderBy: jest.fn(() => chain),
    then: (resolve: (val: unknown) => void) => resolve(resolvedValue),
  };
  return chain;
};

describe("Order Menu Search API (/api/orders)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    cacheStore.clear();
    mockedCanReadNotes.mockResolvedValue(true);
  });

  test("registers menu search cache with MENU_CACHE_TAG", () => {
    const menuCache = cacheRegistrations.find((entry) =>
      entry.keyParts?.includes("orders-route-menu"),
    );
    expect(menuCache).toBeDefined();
    expect(menuCache?.options?.tags).toContain(MENU_CACHE_TAG);
    expect(MENU_CACHE_TAG).toBe("menu");
  });

  test("caches normalized search queries on menuOnly requests and skips orders query", async () => {
    const matchingItems = [
      {
        id: "item-1",
        name: "Spring Rolls",
        price: 550,
        category: "Starters",
        desc: "Crispy vegetable rolls",
        image: null,
      },
    ];

    const menuChain = createSelectChain(matchingItems);
    (db.select as jest.Mock).mockReturnValueOnce(menuChain);

    const firstRes = await GET(
      new Request("http://localhost/api/orders?menuOnly=1&q=Spring"),
    );
    const firstBody = await firstRes.json();

    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(firstBody).toEqual({
      success: true,
      menu: matchingItems,
    });
    expect(db.select).toHaveBeenCalledTimes(1);
    expect(mockedCanReadNotes).not.toHaveBeenCalled();

    // Second request with different case and surrounding whitespace hits the exact same cache key
    const secondRes = await GET(
      new Request("http://localhost/api/orders?menuOnly=1&q=%20%20SPRING%20%20"),
    );
    const secondBody = await secondRes.json();

    expect(secondRes.status).toBe(200);
    expect(secondBody).toEqual({
      success: true,
      menu: matchingItems,
    });
    expect(db.select).toHaveBeenCalledTimes(1);
  });

  test("returns both menu and orders when menuOnly is not set", async () => {
    const allMenu = [
      {
        id: "item-1",
        name: "Spring Rolls",
        price: 550,
        category: "Starters",
        desc: "Crispy vegetable rolls",
        image: null,
      },
    ];

    (db.select as jest.Mock)
      .mockReturnValueOnce(createSelectChain(allMenu))
      .mockReturnValueOnce(createSelectChain([]));

    const res = await GET(new Request("http://localhost/api/orders"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      menu: allMenu,
      orders: [],
    });
    expect(db.select).toHaveBeenCalledTimes(2);
    expect(mockedCanReadNotes).toHaveBeenCalledTimes(1);
  });
});
