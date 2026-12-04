# DineFlow

DineFlow is a restaurant operations dashboard built with **Next.js 16** and **TypeScript**.
It centralizes core restaurant workflows:

- order entry and kitchen queue
- floor plan and table status
- reservations
- billing and payment tracking
- inventory and supplier management
- staff scheduling and attendance
- role-based user management
- notifications and analytics

This repository is intended for local development.

## Tech stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Database:** PostgreSQL
- **ORM:** Drizzle ORM
- **Auth:** JWT via HTTP-only cookie
- **UI:** React 19 + Tailwind CSS 4
- **Tests:** Jest + targeted Node integration suites

## Requirements

Install before setup:

1. Node.js 20.9+
2. npm
3. PostgreSQL
4. Git (if cloning)

```bash
node --version
npm --version
```

## Local setup tutorial

### 1) Clone and install dependencies

```bash
git clone <repository-url>
cd dineflow
npm install
```

### 2) Configure environment variables

```bash
cp .env.example .env
```

Edit `.env`:

```env
DATABASE_URL="postgresql://username:password@localhost:5432/dineflow"
JWT_SECRET="replace-with-a-long-random-secret"
CORS_ALLOWED_ORIGINS="http://localhost:3000"
CSRF_SECRET="replace-with-another-long-random-secret"
RATE_LIMITING_ENABLED="false"
NODE_ENV="development"
BILL_TAX_BPS="500"
```

### 3) Create database and apply migrations

Create a PostgreSQL database (example: `dineflow`), then run:

```bash
npx drizzle-kit migrate
```

### 4) Seed sample data

```bash
npm run db:seed
```

### 5) Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Demo accounts

After seeding:

| Role | Email | Password |
| --- | --- | --- |
| Staff | `staff@dineflow.test` | `staff123` |
| Manager | `manager@dineflow.test` | `manager123` |
| Owner | `owner@dineflow.test` | `owner123` |

## Environment variables

### Required

- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - JWT signing secret
- `CSRF_SECRET` - CSRF token secret

### Recommended

- `CORS_ALLOWED_ORIGINS` - comma-separated allowed origins
- `RATE_LIMITING_ENABLED` - `true` or `false`
- `BILL_TAX_BPS` - tax basis points for bills (`500` = 5%)
- `NODE_ENV` - `development`, `test`, `production`

### Optional (integration test databases)

- `FEATURES_TEST_DATABASE_URL`
- `BILLING_TEST_DATABASE_URL`
- `CANCELLATION_TEST_DATABASE_URL`
- `SCHEDULING_TEST_DATABASE_URL`
- `ANALYTICS_TEST_DATABASE_URL`

## Application routes (pages)

- `/login`
- `/`
- `/analytics`
- `/billing`
- `/floor-plan`
- `/inventory`
- `/kitchen`
- `/notifications`
- `/order`
- `/reservations`
- `/scheduling`
- `/user-management`

Route protection is enforced in `proxy.ts`.

## API routes

### Auth

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Analytics

- `GET /api/analytics`

### Bills

- `GET /api/bills`
- `POST /api/bills/payments`

### Floor plans

- `GET /api/floor-plans`
- `POST /api/floor-plans`
- `PUT /api/floor-plans`
- `DELETE /api/floor-plans?id=...`
- `PUT /api/floor-plans/bulk-update`

### Inventory items

- `GET /api/inventory-items`
- `POST /api/inventory-items`
- `PUT /api/inventory-items`
- `DELETE /api/inventory-items`

### Menu items

- `GET /api/menu-items`
- `POST /api/menu-items`
- `PUT /api/menu-items`
- `DELETE /api/menu-items`

### Notifications

- `GET /api/notifications`
- `POST /api/notifications`
- `PATCH /api/notifications` (mark all read)
- `PATCH /api/notifications/[id]` (mark one read)

### Orders

- `GET /api/orders`
- `POST /api/orders`
- `PATCH /api/orders/[id]`

### Reservations

- `GET /api/reservations`
- `POST /api/reservations`
- `PUT /api/reservations`
- `DELETE /api/reservations?id=...`

### Roles

- `GET /api/roles`

### Scheduling

- `GET /api/scheduling`
- `POST /api/scheduling/attendance`
- `POST /api/scheduling/shifts`
- `PATCH /api/scheduling/shifts/[id]`
- `DELETE /api/scheduling/shifts/[id]`

### Users

- `GET /api/users`
- `POST /api/users`
- `GET /api/users/[id]`
- `PATCH /api/users/[id]`
- `DELETE /api/users/[id]`

## Architecture

```text
dineflow/
├─ app/
│  ├─ (auth)/login/                Auth page
│  ├─ (main)/                      Main protected pages
│  ├─ api/                         Next.js route handlers
│  ├─ layout.tsx                   Root layout
│  └─ not-found.tsx                404 page
├─ components/                     Shared UI components
├─ views/                          Feature-level UI modules
├─ stores/                         Client state stores
├─ hooks/                          Reusable hooks
├─ lib/
│  ├─ api/                         Client API wrappers
│  ├─ auth/                        JWT/session/access helpers
│  ├─ db/                          Drizzle schema, data access, seeders
│  ├─ validation/                  Zod validation schemas
│  └─ *.ts                         Domain services/utilities
├─ drizzle/                        SQL migrations
├─ tests/                          Unit and integration tests
├─ scripts/                        Project scripts
├─ proxy.ts                        Auth/CORS/CSRF/route guard logic
└─ server/                         Example server scaffolding
```

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run lint
npm test
npm run db:seed
npm run test:features
npm run test:billing-db
npm run test:cancellation-db
npx drizzle-kit migrate
```

Recommended check before PR:

```bash
npm run lint
npm test
npm run build
```

## Troubleshooting

### Database connection errors

- Confirm PostgreSQL is running.
- Verify `DATABASE_URL`.
- Re-run:

```bash
npx drizzle-kit migrate
npm run db:seed
```

### Login issues

- Ensure `JWT_SECRET` is set.
- Ensure seed data was inserted.
- Restart dev server after editing `.env`.

### Port 3000 already in use

```bash
npm run dev -- --port 3001
```

## Security notes

- Never commit `.env` or real secrets.
- Seed credentials are for local development only.
- Use strong unique secrets in production.
- Enforce HTTPS and secure DB credentials outside local development.
