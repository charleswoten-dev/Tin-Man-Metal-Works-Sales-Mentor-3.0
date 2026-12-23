-- ============================================================================
-- Group pass: a shared code posted in the CNC Plasma Shop Owners Facebook group
-- lets a member sign up with just their email + the code, for a set number of
-- days (Charlie, Dec 22 2026: "2 weeks", code TINMAN2WEEKS).
--
-- * access_codes            — the codes members can type. Service role only.
-- * approved_buyers.access_expires_at — when a pass member's access ends.
--   NULL = no end date (every real buyer). A real purchase or an admin
--   Reactivate clears it, so a pass member who buys keeps their access.
-- ============================================================================

alter table public.approved_buyers
  add column if not exists access_expires_at timestamptz;

create table if not exists public.access_codes (
  code        text primary key,                 -- stored upper case
  days        integer not null default 14 check (days > 0 and days <= 365),
  active      boolean not null default true,    -- switch a code off without deleting it
  redeem_by   timestamptz,                      -- optional last day to sign up with it
  note        text,
  created_at  timestamptz not null default now()
);

alter table public.access_codes enable row level security;
-- No policies: only the server (service role) can read or change codes.

insert into public.access_codes (code, days, note)
values ('TINMAN2WEEKS', 14, 'CNC Plasma Shop Owners Facebook group — 2-week pass')
on conflict (code) do nothing;
