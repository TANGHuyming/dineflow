import React from "react";
import { renderHook, act } from "@testing-library/react";
import { describe, test, expect, jest, beforeEach } from "@jest/globals";
import {
  InventoryProvider,
  useInventory,
  getStatus,
} from "@/stores/InventoryStore";
import {
  getInventoryItemsApi,
  saveInventoryItemApi,
  updateInventoryItemApi,
  deleteInventoryItemApi,
} from "@/lib/api/inventory";
import {
  getMenuItemsApi,
  saveMenuItemApi,
  updateMenuItemApi,
  deleteMenuItemApi,
} from "@/lib/api/menu";
import {
  getSuppliersApi,
  saveSupplierApi,
  deleteSupplierApi,
} from "@/lib/api/suppliers";
import { createNotificationApi } from "@/lib/api/notifications";
import { InventoryItem, ItemInput } from "@/types/Inventory";
import { Supplier } from "@/types/Supplier";
import { MenuItem } from "@/types/Menu";

jest.mock("@/lib/api/inventory", () => ({
  getInventoryItemsApi: jest.fn(),
  saveInventoryItemApi: jest.fn(),
  updateInventoryItemApi: jest.fn(),
  deleteInventoryItemApi: jest.fn(),
}));

jest.mock("@/lib/api/menu", () => ({
  getMenuItemsApi: jest.fn(),
  saveMenuItemApi: jest.fn(),
  updateMenuItemApi: jest.fn(),
  deleteMenuItemApi: jest.fn(),
}));

jest.mock("@/lib/api/suppliers", () => ({
  getSuppliersApi: jest.fn(),
  saveSupplierApi: jest.fn(),
  deleteSupplierApi: jest.fn(),
}));

jest.mock("@/lib/api/notifications", () => ({
  createNotificationApi: jest.fn(),
}));

const mockedGetInventory = getInventoryItemsApi as jest.MockedFunction<
  typeof getInventoryItemsApi
>;
const mockedSaveInventory = saveInventoryItemApi as jest.MockedFunction<
  typeof saveInventoryItemApi
>;
const mockedUpdateInventory = updateInventoryItemApi as jest.MockedFunction<
  typeof updateInventoryItemApi
>;
const mockedDeleteInventory = deleteInventoryItemApi as jest.MockedFunction<
  typeof deleteInventoryItemApi
>;

const mockedGetMenu = getMenuItemsApi as jest.MockedFunction<
  typeof getMenuItemsApi
>;
const mockedSaveMenu = saveMenuItemApi as jest.MockedFunction<
  typeof saveMenuItemApi
>;
const mockedUpdateMenu = updateMenuItemApi as jest.MockedFunction<
  typeof updateMenuItemApi
>;
const mockedDeleteMenu = deleteMenuItemApi as jest.MockedFunction<
  typeof deleteMenuItemApi
>;

const mockedGetSuppliers = getSuppliersApi as jest.MockedFunction<
  typeof getSuppliersApi
>;
const mockedSaveSupplier = saveSupplierApi as jest.MockedFunction<
  typeof saveSupplierApi
>;
const mockedDeleteSupplier = deleteSupplierApi as jest.MockedFunction<
  typeof deleteSupplierApi
>;

const mockedCreateNotification = createNotificationApi as jest.MockedFunction<
  typeof createNotificationApi
>;

// Helpers to build paginated API responses
const mockInvResponse = (items: InventoryItem[] = []) => ({
  items,
  total: items.length,
  totalAll: items.length,
  statusCounts: { "at-par": items.length, low: 0, out: 0 },
  supplierCounts: {},
});

const mockSupResponse = (suppliers: Supplier[] = []) => ({
  suppliers,
  total: suppliers.length,
  totalAll: suppliers.length,
});

const mockMenuResponse = (menu: MenuItem[] = []) => ({
  menu,
  total: menu.length,
  totalAll: menu.length,
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <InventoryProvider>{children}</InventoryProvider>
);

describe("getStatus helper", () => {
  test("returns correct stock status based on onHand and lowAt", () => {
    expect(getStatus({ onHand: 0, lowAt: 5 } as InventoryItem)).toBe("out");
    expect(getStatus({ onHand: -2, lowAt: 5 } as InventoryItem)).toBe("out");
    expect(getStatus({ onHand: 5, lowAt: 5 } as InventoryItem)).toBe("low");
    expect(getStatus({ onHand: 3, lowAt: 5 } as InventoryItem)).toBe("low");
    expect(getStatus({ onHand: 6, lowAt: 5 } as InventoryItem)).toBe("at-par");
  });
});

describe("InventoryContext & Provider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetInventory.mockResolvedValue(mockInvResponse());
    mockedGetSuppliers.mockResolvedValue(mockSupResponse());
    mockedGetMenu.mockResolvedValue(mockMenuResponse());
  });

  test("throws error when useInventory is used outside InventoryProvider", () => {
    const consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    expect(() => renderHook(() => useInventory())).toThrow(
      "useInventory must be used inside <InventoryProvider>",
    );
    consoleSpy.mockRestore();
  });

  test("loads all inventory, menu, and supplier data successfully", async () => {
    const mockItems = [
      { id: "i1", name: "Flour", onHand: 10, lowAt: 2 },
    ] as InventoryItem[];
    const mockMenu = [{ id: "m1", name: "Burger" }] as MenuItem[];
    const mockSuppliers = [{ id: "s1", name: "Sysco" }] as Supplier[];

    mockedGetInventory.mockResolvedValueOnce(mockInvResponse(mockItems));
    mockedGetMenu.mockResolvedValueOnce(mockMenuResponse(mockMenu));
    mockedGetSuppliers.mockResolvedValueOnce(mockSupResponse(mockSuppliers));

    const { result } = renderHook(() => useInventory(), { wrapper });

    await act(async () => {
      await result.current.loadData();
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.items).toEqual(mockItems);
    expect(result.current.allItems).toEqual(mockItems);
    expect(result.current.menuItems).toEqual(mockMenu);
    expect(result.current.suppliers).toEqual(mockSuppliers);
    expect(result.current.allSuppliers).toEqual(mockSuppliers);
  });

  test("loads paginated slices via loadItemsPage, loadSuppliersPage, and loadMenuPage", async () => {
    const mockItems = [
      { id: "i1", name: "Flour", onHand: 10, lowAt: 2 },
    ] as InventoryItem[];
    const mockSuppliers = [{ id: "s1", name: "Sysco" }] as Supplier[];
    const mockMenu = [{ id: "m1", name: "Burger" }] as MenuItem[];

    mockedGetInventory.mockResolvedValueOnce(mockInvResponse(mockItems));
    mockedGetSuppliers.mockResolvedValueOnce(mockSupResponse(mockSuppliers));
    mockedGetMenu.mockResolvedValueOnce(mockMenuResponse(mockMenu));

    const { result } = renderHook(() => useInventory(), { wrapper });

    await act(async () => {
      await result.current.loadItemsPage({ page: 2, pageSize: 5 });
      await result.current.loadSuppliersPage({ page: 1, pageSize: 20 });
      await result.current.loadMenuPage({ page: 3, pageSize: 10 });
    });

    expect(mockedGetInventory).toHaveBeenCalledWith({ page: 2, pageSize: 5 });
    expect(result.current.items).toEqual(mockItems);

    expect(mockedGetSuppliers).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
    expect(result.current.suppliers).toEqual(mockSuppliers);

    expect(mockedGetMenu).toHaveBeenCalledWith({ page: 3, pageSize: 10 });
    expect(result.current.menuItems).toEqual(mockMenu);
  });

  describe("Inventory Item CRUD", () => {
    test("adds, updates, and removes an inventory item and triggers notifications", async () => {
      const input = { name: "Tomatoes", onHand: 20, lowAt: 5 } as ItemInput;
      const savedItem = { id: "i1", ...input } as InventoryItem;
      const updatedItem = { ...savedItem, onHand: 3 } as InventoryItem; // "low" status

      mockedSaveInventory.mockResolvedValueOnce(savedItem);
      mockedUpdateInventory.mockResolvedValueOnce(updatedItem);
      mockedDeleteInventory.mockResolvedValueOnce(undefined as any);

      const { result } = renderHook(() => useInventory(), { wrapper });

      // Add (at-par)
      mockedGetInventory.mockResolvedValue(mockInvResponse([savedItem]));
      await act(async () => {
        await result.current.addItem(input);
      });
      expect(mockedSaveInventory).toHaveBeenCalledWith(input);
      expect(result.current.items).toEqual([savedItem]);
      expect(result.current.allItems).toEqual([savedItem]);
      expect(mockedGetInventory).toHaveBeenCalledTimes(1);
      expect(mockedGetSuppliers).not.toHaveBeenCalled();
      expect(mockedCreateNotification).toHaveBeenCalledWith({
        type: "inventory_alert",
        message: "New inventory item added: Tomatoes",
        title: "Inventory Update",
      });

      // Update (low stock)
      mockedGetInventory.mockResolvedValue(mockInvResponse([updatedItem]));
      await act(async () => {
        await result.current.updateItem("i1", { ...input, onHand: 3 });
      });
      expect(mockedUpdateInventory).toHaveBeenCalledWith({
        ...input,
        onHand: 3,
        id: "i1",
      });
      expect(result.current.items).toEqual([updatedItem]);
      expect(result.current.allItems).toEqual([updatedItem]);
      expect(mockedGetInventory).toHaveBeenCalledTimes(2);
      expect(mockedGetSuppliers).not.toHaveBeenCalled();
      expect(mockedCreateNotification).toHaveBeenCalledWith({
        type: "inventory_alert",
        message: "Inventory item updated: Tomatoes is now Low",
        title: "Inventory Alert",
      });

      // Remove
      mockedGetInventory.mockResolvedValue(mockInvResponse([]));
      await act(async () => {
        await result.current.removeItem("i1");
      });
      expect(mockedDeleteInventory).toHaveBeenCalledWith("i1");
      expect(result.current.items).toEqual([]);
      expect(result.current.allItems).toEqual([]);
      expect(mockedGetInventory).toHaveBeenCalledTimes(3);
      expect(mockedGetSuppliers).not.toHaveBeenCalled();
    });
  });

  describe("Supplier CRUD", () => {
    test("adds, updates, and removes a supplier", async () => {
      const input = { name: "Fresh Farms" } as Omit<Supplier, "id">;
      const savedSupplier = { id: "s1", ...input } as Supplier;
      const updatedSupplier = { id: "s1", name: "Organic Farms" } as Supplier;

      mockedSaveSupplier
        .mockResolvedValueOnce(savedSupplier)
        .mockResolvedValueOnce(updatedSupplier);
      mockedDeleteSupplier.mockResolvedValueOnce(undefined as any);

      const { result } = renderHook(() => useInventory(), { wrapper });

      // Add
      mockedGetSuppliers.mockResolvedValue(mockSupResponse([savedSupplier]));
      await act(async () => {
        await result.current.addSupplier(input);
      });
      expect(result.current.suppliers).toEqual([savedSupplier]);
      expect(result.current.allSuppliers).toEqual([savedSupplier]);
      expect(mockedGetSuppliers).toHaveBeenCalledTimes(1);
      expect(mockedGetInventory).not.toHaveBeenCalled();

      // Update
      mockedGetSuppliers.mockResolvedValue(mockSupResponse([updatedSupplier]));
      await act(async () => {
        await result.current.updateSupplier("s1", { name: "Organic Farms" });
      });
      expect(mockedSaveSupplier).toHaveBeenCalledWith({
        name: "Organic Farms",
        id: "s1",
      });
      expect(result.current.suppliers).toEqual([updatedSupplier]);
      expect(result.current.allSuppliers).toEqual([updatedSupplier]);
      expect(mockedGetSuppliers).toHaveBeenCalledTimes(2);
      expect(mockedGetInventory).not.toHaveBeenCalled();

      // Remove
      mockedGetSuppliers.mockResolvedValue(mockSupResponse([]));
      await act(async () => {
        await result.current.removeSupplier("s1");
      });
      expect(mockedDeleteSupplier).toHaveBeenCalledWith("s1");
      expect(result.current.suppliers).toEqual([]);
      expect(result.current.allSuppliers).toEqual([]);
      expect(mockedGetSuppliers).toHaveBeenCalledTimes(3);
      expect(mockedGetInventory).not.toHaveBeenCalled();
    });
  });

  describe("Menu Item CRUD", () => {
    test("adds, updates, and removes a menu item including image uploads", async () => {
      const mockFile = new File(["dummy-image-bytes"], "pasta.png", {
        type: "image/png",
      });
      const updatedFile = new File(["new-image-bytes"], "truffle-pasta.png", {
        type: "image/png",
      });

      const menuInput = {
        id: "m1",
        name: "Pasta",
        image: mockFile,
      } as unknown as MenuItem;
      const savedMenu = {
        id: "m1",
        name: "Pasta",
        image: "/uploads/pasta.png",
      } as MenuItem;

      const updatedInput = {
        id: "m1",
        name: "Truffle Pasta",
        image: updatedFile,
      } as unknown as MenuItem;
      const updatedMenu = {
        id: "m1",
        name: "Truffle Pasta",
        image: "/uploads/truffle-pasta.png",
      } as MenuItem;

      mockedSaveMenu.mockResolvedValueOnce(savedMenu);
      mockedUpdateMenu.mockResolvedValueOnce(updatedMenu);
      mockedDeleteMenu.mockResolvedValueOnce(undefined as any);

      const { result } = renderHook(() => useInventory(), { wrapper });

      // Add with image file
      mockedGetMenu.mockResolvedValue(mockMenuResponse([savedMenu]));
      await act(async () => {
        await result.current.addMenuItem(menuInput);
      });
      expect(mockedSaveMenu).toHaveBeenCalledWith(menuInput);
      expect(result.current.menuItems).toEqual([savedMenu]);
      expect(result.current.menuItems[0].image).toBe("/uploads/pasta.png");

      // Update with new image file
      mockedGetMenu.mockResolvedValue(mockMenuResponse([updatedMenu]));
      await act(async () => {
        await result.current.updateMenuItem("m1", updatedInput);
      });
      expect(mockedUpdateMenu).toHaveBeenCalledWith(updatedInput);
      expect(result.current.menuItems).toEqual([updatedMenu]);
      expect(result.current.menuItems[0].image).toBe(
        "/uploads/truffle-pasta.png",
      );

      // Remove
      mockedGetMenu.mockResolvedValue(mockMenuResponse([]));
      await act(async () => {
        await result.current.removeMenuItem("m1");
      });
      expect(mockedDeleteMenu).toHaveBeenCalledWith("m1");
      expect(result.current.menuItems).toEqual([]);
    });
  });
});
