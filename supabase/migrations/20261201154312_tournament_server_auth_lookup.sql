-- The service-only Christmas registration RPC is SECURITY INVOKER. It verifies the
-- caller's Auth identity, but service_role had no SELECT on these columns.
-- Keep RPC execution server-only and grant only the fields used for identity
-- verification. No password hashes, tokens or Auth writes are granted.
grant select (id, email, email_confirmed_at) on auth.users to service_role;
