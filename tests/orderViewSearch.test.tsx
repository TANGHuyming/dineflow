import { describe, test, expect, jest, beforeEach } from "@jest/globals";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import { FloorProvider } from "@/stores/FloorStore";
import { OrderProvider } from "@/stores/OrderStore";
import OrderView from "@/views/OrderView";
import * as apiOrders from "@/lib/api/orders";
import * as apiFloors from "@/lib/api/floors";

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("table=1"),
}));

jest.mock("@/lib/api/orders", () => ({
  getMenuAndOrders: jest.fn(),
  searchOrderMenu: jest.fn(),
  createOrder: jest.fn(),
  updateOrderStatusApi: jest.fn(),
  cancelOrderApi: jest.fn(),
}));

jest.mock("@/lib/api/floors", () => ({
  getFloorTablesApi: jest.fn(),
}));

const mockedGetMenuAndOrders = apiOrders.getMenuAndOrders as jest.MockedFunction<
  typeof apiOrders.getMenuAndOrders
>;
const mockedSearchOrderMenu = apiOrders.searchOrderMenu as jest.MockedFunction<
  typeof apiOrders.searchOrderMenu
>;
const mockedGetTables = apiFloors.getFloorTablesApi as jest.MockedFunction<
  typeof apiFloors.getFloorTablesApi
>;

const sampleTables = [
  {
    id: "t1",
    number: 1,
    seats: 4,
    shape: "square",
    zone: "Main Hall",
    status: "free",
    guests: 0,
    x: 0,
    y: 0,
  },
];

const sampleMenu = [
  {
    id: "item-1",
    name: "Spring Rolls",
    price: 550,
    category: "Starters",
    desc: "Crispy vegetable rolls",
    image: null,
  },
  {
    id: "item-2",
    name: "Grilled Steak",
    price: 2200,
    category: "Mains",
    desc: "Chargrilled ribeye",
    image: null,
  },
];

function renderOrderView() {
  return render(
    <FloorProvider>
      <OrderProvider>
        <OrderView />
      </OrderProvider>
    </FloorProvider>,
  );
}

describe("OrderView search feature", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetTables.mockResolvedValue(sampleTables as any);
    mockedGetMenuAndOrders.mockResolvedValue({
      menu: sampleMenu as any,
      orders: [],
    });
  });

  test("searches backend menu via debounced query while preserving cart items", async () => {
    mockedSearchOrderMenu.mockResolvedValue([sampleMenu[1] as any]);

    renderOrderView();

    await screen.findByText("Spring Rolls");
    expect(screen.getByText("Grilled Steak")).toBeInTheDocument();

    // Add Spring Rolls to Table 1's cart before searching for Steak
    fireEvent.click(screen.getByRole("button", { name: "Add Spring Rolls" }));
    const cartButton = screen.getByRole("button", { name: /Table 1/ });
    expect(cartButton).toHaveTextContent("1");
    expect(cartButton).toHaveTextContent("$5.50");

    const searchInput = screen.getByPlaceholderText(
      "Search dishes, descriptions, or categories",
    );
    fireEvent.change(searchInput, { target: { value: "Steak" } });

    await waitFor(() => {
      expect(mockedSearchOrderMenu).toHaveBeenCalledWith(
        "Steak",
        expect.any(AbortSignal),
      );
    });

    await waitFor(() => {
      expect(screen.queryByText("Spring Rolls")).not.toBeInTheDocument();
      expect(screen.getByText("Grilled Steak")).toBeInTheDocument();
    });

    // Cart total and badge still retain Spring Rolls even though it is filtered out
    expect(cartButton).toHaveTextContent("1");
    expect(cartButton).toHaveTextContent("$5.50");
  });

  test("shows empty state when no dishes match and restores full menu on clear", async () => {
    mockedSearchOrderMenu.mockResolvedValue([]);

    renderOrderView();

    await screen.findByText("Spring Rolls");

    const searchInput = screen.getByPlaceholderText(
      "Search dishes, descriptions, or categories",
    );
    fireEvent.change(searchInput, { target: { value: "Sushi" } });

    await waitFor(() => {
      expect(mockedSearchOrderMenu).toHaveBeenCalledWith(
        "Sushi",
        expect.any(AbortSignal),
      );
    });

    expect(
      await screen.findByText("No dishes match your search"),
    ).toBeInTheDocument();

    const clearButtons = screen.getAllByRole("button", {
      name: "Clear search",
    });
    await act(async () => {
      fireEvent.click(clearButtons[0]);
    });

    await waitFor(() => {
      expect(screen.getByText("Spring Rolls")).toBeInTheDocument();
      expect(screen.getByText("Grilled Steak")).toBeInTheDocument();
    });
  });
});
