/**
 * @jest-environment node
 */
import { describe, test, expect, jest, beforeEach } from "@jest/globals";
import { POST, PUT } from "@/app/api/menu-items/route"; // adjust path to your route
import { isAuthenticated } from "@/lib/auth/jwt";
import { saveImage } from "@/lib/save-image";
import { db } from "@/lib/db/index";

jest.mock("@/lib/auth/jwt", () => ({
  isAuthenticated: jest.fn(),
}));

jest.mock("@/lib/save-image", () => ({
  saveImage: jest.fn(),
}));

jest.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: jest.fn(),
}));

jest.mock("@/lib/db/index", () => ({
  db: {
    transaction: jest.fn(),
    select: jest.fn(),
  },
}));

const mockedAuth = isAuthenticated as jest.MockedFunction<
  typeof isAuthenticated
>;
const mockedSaveImage = saveImage as jest.MockedFunction<typeof saveImage>;

describe("Menu API Route - Image Uploads", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAuth.mockResolvedValue(true);

    // Mock db.select().from().where() for savedIngredients
    (db.select as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        where: jest.fn<any>().mockResolvedValue([]),
      }),
    });
  });

  test("POST saves uploaded image via saveImage and stores returned URL", async () => {
    mockedSaveImage.mockResolvedValueOnce("/uploads/burger.png");

    const insertValuesMock = jest.fn().mockReturnValue({
      returning: jest.fn<any>().mockResolvedValue([
        {
          id: "m1",
          name: "Burger",
          price: 12,
          image: "/uploads/burger.png",
          category: "Mains",
        },
      ]),
    });

    (db.transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        insert: jest.fn().mockReturnValue({ values: insertValuesMock }),
      }),
    );

    const formData = new FormData();
    const file = new File(["binary-content"], "burger.png", {
      type: "image/png",
    });
    formData.append("name", "Burger");
    formData.append("price", "12");
    formData.append("category", "Mains");
    formData.append("image", file);

    const req = new Request("http://localhost/api/menu", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockedSaveImage).toHaveBeenCalledTimes(1);
    expect(mockedSaveImage).toHaveBeenCalledWith(expect.any(File));
    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({ image: "/uploads/burger.png" }),
    );
    expect(json.item.image).toBe("/uploads/burger.png");
  });

  test("POST skips saveImage when no image file is provided", async () => {
    const insertValuesMock = jest.fn().mockReturnValue({
      returning: jest
        .fn<any>()
        .mockResolvedValue([
          { id: "m2", name: "Fries", price: 5, image: null },
        ]),
    });

    (db.transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        insert: jest.fn().mockReturnValue({ values: insertValuesMock }),
      }),
    );

    const formData = new FormData();
    formData.append("name", "Fries");
    formData.append("price", "5");

    const req = new Request("http://localhost/api/menu", {
      method: "POST",
      body: formData,
    });

    await POST(req);

    expect(mockedSaveImage).not.toHaveBeenCalled();
    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({ image: null }),
    );
  });

  test("PUT replaces image when a new File is uploaded and keeps existing image when omitted", async () => {
    mockedSaveImage.mockResolvedValueOnce("/uploads/updated.png");

    const setMock = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({
        returning: jest
          .fn<any>()
          .mockResolvedValue([
            { id: "m1", name: "Burger", image: "/uploads/updated.png" },
          ]),
      }),
    });

    (db.transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        update: jest.fn().mockReturnValue({ set: setMock }),
        delete: jest.fn().mockReturnValue({ where: jest.fn() }),
      }),
    );

    // 1. With new image file
    const formWithFile = new FormData();
    formWithFile.append("id", "m1");
    formWithFile.append("name", "Burger");
    formWithFile.append(
      "image",
      new File(["new-bytes"], "updated.png", { type: "image/png" }),
    );

    await PUT(
      new Request("http://localhost/api/menu", {
        method: "PUT",
        body: formWithFile,
      }),
    );

    expect(mockedSaveImage).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({ image: "/uploads/updated.png" }),
    );

    // 2. Without image file (should not overwrite `image` column)
    setMock.mockClear();
    const formWithoutFile = new FormData();
    formWithoutFile.append("id", "m1");
    formWithoutFile.append("name", "Burger Renamed");

    await PUT(
      new Request("http://localhost/api/menu", {
        method: "PUT",
        body: formWithoutFile,
      }),
    );

    expect(mockedSaveImage).toHaveBeenCalledTimes(1); // still 1
    const updatePayload = setMock.mock.calls[0][0];
    expect(updatePayload).not.toHaveProperty("image");
  });
});
