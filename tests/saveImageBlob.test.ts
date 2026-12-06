/**
 * @jest-environment node
 */
import {
  describe,
  test,
  expect,
  jest,
  beforeEach,
  afterAll,
} from "@jest/globals";

const mockPut = jest.fn<any>();
const mockDel = jest.fn<any>();
const mockMkdir = jest.fn<any>();
const mockWriteFile = jest.fn<any>();
const mockUnlink = jest.fn<any>();

jest.mock("@vercel/blob", () => ({
  put: (...args: unknown[]) => mockPut(...args),
  del: (...args: unknown[]) => mockDel(...args),
}));

jest.mock("fs/promises", () => ({
  mkdir: (...args: unknown[]) => mockMkdir(...args),
  writeFile: (...args: unknown[]) => mockWriteFile(...args),
  unlink: (...args: unknown[]) => mockUnlink(...args),
}));

import { saveImage, deleteImage } from "@/lib/save-image";

const ORIGINAL_TOKEN = process.env.BLOB_READ_WRITE_TOKEN;

describe("saveImage and deleteImage storage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BLOB_READ_WRITE_TOKEN;
    mockMkdir.mockResolvedValue(undefined);
    mockWriteFile.mockResolvedValue(undefined);
    mockUnlink.mockResolvedValue(undefined);
    mockDel.mockResolvedValue(undefined);
  });

  afterAll(() => {
    if (ORIGINAL_TOKEN === undefined) {
      delete process.env.BLOB_READ_WRITE_TOKEN;
    } else {
      process.env.BLOB_READ_WRITE_TOKEN = ORIGINAL_TOKEN;
    }
  });

  test("uploads to Vercel Blob when BLOB_READ_WRITE_TOKEN is set", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    const blobUrl = "https://example.public.blob.vercel-storage.com/menu-items/1.png";
    mockPut.mockResolvedValueOnce({ url: blobUrl });

    const file = new File(["img"], "dish.png", { type: "image/png" });
    const result = await saveImage(file);

    expect(result).toBe(blobUrl);
    expect(mockPut).toHaveBeenCalledWith(
      expect.stringMatching(/^menu-items\/.+\.png$/),
      file,
      expect.objectContaining({
        access: "public",
        contentType: "image/png",
        addRandomSuffix: false,
      }),
    );
    expect(mockWriteFile).not.toHaveBeenCalled();

    await deleteImage(blobUrl);
    expect(mockDel).toHaveBeenCalledWith(blobUrl);
  });

  test("falls back to local public/images when BLOB_READ_WRITE_TOKEN is unset", async () => {
    const file = new File(["img"], "dish.webp", { type: "image/webp" });
    const result = await saveImage(file);

    expect(result).toMatch(/^\/images\/.+\.webp$/);
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockMkdir).toHaveBeenCalledTimes(1);
    expect(mockWriteFile).toHaveBeenCalledTimes(1);

    await deleteImage(result);
    expect(mockUnlink).toHaveBeenCalledTimes(1);
  });
});
