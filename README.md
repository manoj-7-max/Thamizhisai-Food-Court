# Thamizhisai Food Court Order Management System

A premium, easy-to-use web application for managing hotel dining orders.

## Features
- **Staff Interface**: Take orders, view menu, track status.
- **Kitchen Interface**: Dedicated view for chefs to track and fulfill orders.
- **Admin Interface**: Manage menu items, view sales history.
- **Backend**: Node.js + Express + SQLite (Database).
- **Design**: Modern Glassmorphism UI.

## Run locally

```sh
npm ci
npm start
```

The app serves the customer website and API on port 3000. The homepage links to dine-in, takeaway, delivery, waiter, kitchen and admin entry points.

- Dine-in requires a table number. Takeaway requires a name and phone. Delivery also requires an address and PIN code.
- Waiters review guest requests and send accepted orders to the kitchen. Kitchen staff mark them ready. Waiters handle pickup, dispatch, delivery completion and payment recording.
- Guest order tracking uses a cookie in the browser that placed the order. Payment is recorded by staff after collection.

| Preview account | Username | Password |
| --- | --- | --- |
| Waiter | staff | staff123 |
| Kitchen | kitchen | kitchen123 |
| Admin | admin | admin123 |

## Deploy the full app on Vercel with MySQL

1. Create a dedicated MySQL 8 database. Select it in your SQL client and run [mysql-schema.sql](backend/mysql-schema.sql). It creates eight tables and seeds the role accounts, categories and sample menu. The SQL file contains no login passwords.
2. Give the app's MySQL account `SELECT, INSERT, UPDATE, DELETE` on that database. Use an endpoint reachable from Vercel. Remote MySQL connections use verified TLS by default.
3. Import this repository from its root in Vercel. Select **Express** if Vercel asks for a framework. Use the default install/build settings. Vercel runs the API and HTML from `app.js` and serves assets from `public/`.
4. Add these environment variables in Vercel **Project Settings → Environment Variables**, then deploy.

| Variable | Purpose |
| --- | --- |
| `DB_HOST` | MySQL hostname. |
| `DB_PORT` | MySQL port. Defaults to `3306`. |
| `DB_NAME` | MySQL database name. |
| `DB_USER` | MySQL account name. |
| `DB_PASSWORD` | MySQL password. Enter it as-is in Vercel. |
| `MYSQL_SSL_MODE` | Optional. Set to `disabled` only for a provider that requires a plaintext MySQL connection. |
| `MYSQL_SSL_CA` | Optional PEM certificate for a provider that uses a private certificate authority. |
| `ADMIN_PASSWORD` | Password for `admin`. |
| `STAFF_PASSWORD` | Password for `staff`. |
| `KITCHEN_PASSWORD` | Password for `kitchen`. |
| `PUBLIC_SITE_URL` | Production HTTPS origin, such as `https://your-domain.example`. Set this in Production to enable canonical URLs and the sitemap. |

Existing deployments can still use `MYSQL_URL` as a fallback.

Use different strong passwords for the three roles and enter credentials in Vercel rather than source code. The default preview passwords only apply to local SQLite. For local MySQL development, copy `.env.example` to an ignored env file and start with `node --env-file=.env.local backend/server.js` on Node 22.

MySQL stores the menu, orders, payment records, sign-in sessions and uploaded menu images. Uploads accept JPEG, PNG, WebP and GIF up to 3 MB. Existing SQLite preview data stays in the preview database. The schema initializes a new MySQL database independently.

After deployment, open `/` and `/api/menu`, then place a test order and verify receipt in the waiter and kitchen dashboards. If you set `PUBLIC_SITE_URL`, check `/sitemap.xml` before submitting it to Search Console.

## Local search

The homepage includes Restaurant structured data and search metadata. Add verified address, business phone and opening hours when available, then verify the business profile and submit the public sitemap in Search Console.
