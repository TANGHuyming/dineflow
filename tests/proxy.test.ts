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
import { NextRequest } from "next/server";

// Set env vars BEFORE importing proxy so module-level constants pick them up
const ORIGINAL_ENV = process.env;
process.env = {
  ...ORIGINAL_ENV,
  JWT_SECRET: "test-jwt-secret-key-at-least-32-chars",
  CSRF_SECRET: "test-csrf-secret-key",
  CORS_ALLOWED_ORIGINS: "https://app.example.com,https://admin.example.com",
};

jest.mock("jose", () => ({
  jwtVerify: jest.fn(),
}));

import { jwtVerify } from "jose";
import { proxy } from "@/proxy";

const mockedJwtVerify = jwtVerify as jest.MockedFunction<typeof jwtVerify>;

function buildRequest(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    cookies?: Record<string, string>;
  } = {},
) {
  const { method = "GET", headers = {}, cookies = {} } = options;
  const req = new NextRequest(url, { method, headers });
  for (const [name, value] of Object.entries(cookies)) {
    req.cookies.set(name, value);
  }
  return req;
}

describe("Proxy Security Features", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  // -----------------------------------------------------
  // 1. Geo-Blocking (Cambodia KH restriction in production)
  // -----------------------------------------------------
  describe("Geo-Restriction", () => {
    test("blocks non-KH traffic in production with 403", async () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      const req = buildRequest("http://localhost:3000/dashboard", {
        headers: { "x-vercel-ip-country": "US" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(403);
      expect(await res.text()).toBe("Access restricted to Cambodia.");
    });

    test("allows KH traffic via x-vercel-ip-country or cf-ipcountry in production", async () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      const vercelReq = buildRequest("http://localhost:3000/login", {
        headers: { "x-vercel-ip-country": "KH" },
      });
      const cfReq = buildRequest("http://localhost:3000/login", {
        headers: { "cf-ipcountry": "KH" },
      });

      expect((await proxy(vercelReq)).status).toBe(200);
      expect((await proxy(cfReq)).status).toBe(200);
    });
  });

  // -----------------------------------------------------
  // 2. CORS & Preflight
  // -----------------------------------------------------
  describe("CORS & Preflight", () => {
    test("returns 204 with CORS headers for allowed origin on OPTIONS preflight", async () => {
      const req = buildRequest("http://localhost:3000/api/orders", {
        method: "OPTIONS",
        headers: { origin: "https://app.example.com" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(204);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://app.example.com",
      );
      expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      expect(res.headers.get("Access-Control-Allow-Headers")).toContain(
        "X-CSRF-Token",
      );
    });

    test("omits Access-Control-Allow-Origin for untrusted origins", async () => {
      const req = buildRequest("http://localhost:3000/api/orders", {
        method: "OPTIONS",
        headers: { origin: "https://evil.com" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(204);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });
  });

  // -----------------------------------------------------
  // 3. CSRF Protection (Double-Submit Cookie + Origin)
  // -----------------------------------------------------
  describe("CSRF Protection", () => {
    test("mints a signed csrf_token cookie on initial GET requests", async () => {
      const req = buildRequest("http://localhost:3000/login");
      const res = await proxy(req);

      const csrfCookie = res.cookies.get("csrf_token");
      expect(csrfCookie).toBeDefined();
      expect(csrfCookie?.value).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      expect(csrfCookie?.httpOnly).toBe(false);
    });

    test("rejects unsafe API requests missing CSRF token with 403", async () => {
      const req = buildRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Invalid CSRF token" });
    });

    test("rejects unsafe API requests with tampered or mismatched CSRF tokens", async () => {
      const seedRes = await proxy(buildRequest("http://localhost:3000/login"));
      const validToken = seedRes.cookies.get("csrf_token")!.value;

      // Mismatched header
      const mismatchReq = buildRequest("http://localhost:3000/api/orders", {
        method: "DELETE",
        headers: {
          origin: "http://localhost:3000",
          "x-csrf-token": "tampered.signature",
        },
        cookies: { csrf_token: validToken },
      });
      expect((await proxy(mismatchReq)).status).toBe(403);

      // Forged signature matching cookie & header
      const forged = "forgedrandomvalue.invalidsignature";
      const forgedReq = buildRequest("http://localhost:3000/api/orders", {
        method: "PATCH",
        headers: {
          origin: "http://localhost:3000",
          "x-csrf-token": forged,
        },
        cookies: { csrf_token: forged },
      });
      expect((await proxy(forgedReq)).status).toBe(403);
    });

    test("rejects unsafe API requests from untrusted Origin even with valid CSRF token", async () => {
      const seedRes = await proxy(buildRequest("http://localhost:3000/login"));
      const validToken = seedRes.cookies.get("csrf_token")!.value;

      const req = buildRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "x-csrf-token": validToken,
        },
        cookies: { csrf_token: validToken },
      });

      expect((await proxy(req)).status).toBe(403);
    });

    test("allows unsafe API requests with valid signed double-submit token and trusted origin", async () => {
      const seedRes = await proxy(buildRequest("http://localhost:3000/login"));
      const validToken = seedRes.cookies.get("csrf_token")!.value;

      const req = buildRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "x-csrf-token": validToken,
        },
        cookies: { csrf_token: validToken },
      });

      const res = await proxy(req);
      expect(res.status).toBe(200);
    });

    test("exempts /api/webhooks from CSRF checks", async () => {
      const req = buildRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { origin: "https://hooks.stripe.com" },
      });

      // Passes CSRF (hits auth check -> 401 instead of 403)
      const res = await proxy(req);
      expect(res.status).toBe(401);
    });
  });

  // -----------------------------------------------------
  // 4. Authentication & Guest Access
  // -----------------------------------------------------
  describe("JWT Authentication & Guest Routes", () => {
    test("returns 401 JSON for unauthenticated protected API routes", async () => {
      const req = buildRequest("http://localhost:3000/api/users");
      const res = await proxy(req);

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    });

    test("redirects unauthenticated protected page requests to /login with ?from=", async () => {
      const req = buildRequest("http://localhost:3000/analytics");
      const res = await proxy(req);

      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("from")).toBe("/analytics");
    });

    test("allows unauthenticated access to guest-allowed paths", async () => {
      const orderPage = buildRequest("http://localhost:3000/order/table-1");
      const floorApi = buildRequest("http://localhost:3000/api/floor-plans");

      expect((await proxy(orderPage)).status).toBe(200);
      expect((await proxy(floorApi)).status).toBe(200);
    });

    test("redirects already-authenticated users away from /login to /", async () => {
      mockedJwtVerify.mockResolvedValueOnce({
        payload: { role: "staff" },
      } as any);

      const req = buildRequest("http://localhost:3000/login", {
        cookies: { auth_token: "valid.jwt.token" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    });

    test("clears invalid/expired auth_token cookie and denies protected routes", async () => {
      mockedJwtVerify.mockRejectedValueOnce(new Error("JWTExpired"));

      const req = buildRequest("http://localhost:3000/api/users", {
        cookies: { auth_token: "expired.jwt.token" },
      });

      const res = await proxy(req);
      expect(res.status).toBe(401);
      expect(res.cookies.get("auth_token")?.value).toBe("");
    });
  });

  // -----------------------------------------------------
  // 5. Role-Based Access Control (RBAC)
  // -----------------------------------------------------
  describe("RBAC Route Enforcement", () => {
    test("denies staff access to /analytics and /user-management", async () => {
      mockedJwtVerify.mockResolvedValue({
        payload: { role: "staff" },
      } as any);

      const analyticsRes = await proxy(
        buildRequest("http://localhost:3000/analytics", {
          cookies: { auth_token: "staff.jwt" },
        }),
      );
      const usersRes = await proxy(
        buildRequest("http://localhost:3000/user-management", {
          cookies: { auth_token: "staff.jwt" },
        }),
      );

      expect(analyticsRes.status).toBe(307);
      expect(new URL(analyticsRes.headers.get("location")!).pathname).toBe(
        "/login",
      );
      expect(usersRes.status).toBe(307);
    });

    test("allows manager access to /analytics and /inventory, but denies /user-management", async () => {
      mockedJwtVerify.mockResolvedValue({
        payload: { role: "manager" },
      } as any);

      const analyticsRes = await proxy(
        buildRequest("http://localhost:3000/analytics", {
          cookies: { auth_token: "manager.jwt" },
        }),
      );
      const inventoryRes = await proxy(
        buildRequest("http://localhost:3000/inventory/items", {
          cookies: { auth_token: "manager.jwt" },
        }),
      );
      const usersRes = await proxy(
        buildRequest("http://localhost:3000/user-management", {
          cookies: { auth_token: "manager.jwt" },
        }),
      );

      expect(analyticsRes.status).toBe(200);
      expect(inventoryRes.status).toBe(200);
      expect(usersRes.status).toBe(307);
    });

    test("allows owner access to /user-management", async () => {
      mockedJwtVerify.mockResolvedValueOnce({
        payload: { role: "owner" },
      } as any);

      const res = await proxy(
        buildRequest("http://localhost:3000/user-management", {
          cookies: { auth_token: "owner.jwt" },
        }),
      );

      expect(res.status).toBe(200);
    });
  });
});
