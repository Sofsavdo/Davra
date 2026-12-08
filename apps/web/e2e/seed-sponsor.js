// Seeds one approved sponsor with a manager login, an ad_slot price and a super admin for the e2e specs.
// Runs from apps/api so it can reuse the compiled password hasher.
/* eslint-disable @typescript-eslint/no-require-imports */
const { createRequire } = require('node:module');
// Resolve modules from the API app (the working directory), not from this folder.
const fromApi = createRequire(`${process.cwd()}/`);
const { Client } = fromApi('pg');
const { hashPassword } = fromApi('./dist/modules/admin/password');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL.replace(/\?schema=.*$/, '') });
  await c.connect();
  const email = process.env.E2E_SPONSOR_EMAIL;
  await c.query(
    "DELETE FROM campaigns WHERE sponsor_id IN (SELECT id FROM sponsors WHERE email = 'e2e-sponsor@davra.test')",
  );
  await c.query("DELETE FROM sponsors WHERE email = 'e2e-sponsor@davra.test'");
  const sponsor = await c.query(
    "INSERT INTO sponsors (id, name, contact_name, phone, email, status, created_at, updated_at) VALUES (gen_random_uuid(), 'E2E Sellzen', 'Aziz', '+998901234567', 'e2e-sponsor@davra.test', 'approved', now(), now()) RETURNING id",
  );
  await c.query(
    "INSERT INTO price_items (id, format, unit, unit_price_uzs, min_quantity, active, updated_at) VALUES (gen_random_uuid(), 'ad_slot', 'per_1000', 20000, 1000, true, now()) ON CONFLICT (format) DO UPDATE SET unit = 'per_1000', unit_price_uzs = 20000, min_quantity = 1000, active = true",
  );
  const hash = await hashPassword(process.env.E2E_SPONSOR_PASSWORD);
  const admin = await c.query(
    "INSERT INTO admin_users (id, email, display_name, password_hash, must_change_password, sponsor_id, status, created_at, updated_at) VALUES (gen_random_uuid(), $1, 'E2E Sponsor', $2, false, $3, 'active', now(), now()) RETURNING id",
    [email, hash, sponsor.rows[0].id],
  );
  await c.query(
    "INSERT INTO admin_user_roles (admin_id, role_id, created_at) SELECT $1, id, now() FROM roles WHERE code = 'sponsor_manager'",
    [admin.rows[0].id],
  );
  // A second, ready-to-use super admin so specs do not depend on the bootstrap admin's password flow.
  const staffHash = await hashPassword(process.env.E2E_STAFF_PASSWORD);
  const staff = await c.query(
    "INSERT INTO admin_users (id, email, display_name, password_hash, must_change_password, status, created_at, updated_at) VALUES (gen_random_uuid(), $1, 'E2E Staff', $2, false, 'active', now(), now()) RETURNING id",
    [process.env.E2E_STAFF_EMAIL, staffHash],
  );
  await c.query(
    "INSERT INTO admin_user_roles (admin_id, role_id, created_at) SELECT $1, id, now() FROM roles WHERE code = 'super_admin'",
    [staff.rows[0].id],
  );
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
