export type MenuItem = {
  id: string;
  name: string;
  price: number;
  category: "Starters" | "Mains" | "Desserts" | "Beverages" | "Sides";
  image?: File | string | null;
  desc?: string;
  ingredients?: MenuInventoryItem[];
};

export type MenuInventoryItem = {
  id?: string;
  menuItemId?: string;
  inventoryItemId: string;
  quantityRequired: number;
};

export type MenuErrors = Record<string, string | undefined>;
