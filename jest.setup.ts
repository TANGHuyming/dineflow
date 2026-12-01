jest.mock("server-only", () => ({}));

jest.mock("@/lib/auth/jwt", () => ({
  verifyToken: jest.fn(),
  signToken: jest.fn(),
}));

jest.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  revalidateTag: jest.fn(),
  revalidatePath: jest.fn(),
}));
