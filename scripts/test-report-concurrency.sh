#!/bin/bash
# Ephemeral local PostgreSQL only. No configured database or external provider.
set -euo pipefail
if [[ -x /opt/homebrew/opt/postgresql@17/bin/postgres ]]; then export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH; fi
cd "$(dirname "$0")/.."
tmp=$(mktemp -d /tmp/academy-report-lock.XXXXXX)
unset PGHOSTADDR PGSERVICE PGSERVICEFILE
export PGHOST="$tmp" PGUSER=qa PGDATABASE=postgres PGPORT=54932
initdb -U qa -D "$tmp/pg" -A trust --locale=C --encoding=UTF8 >/dev/null
pg_ctl -D "$tmp/pg" -o "-h '' -k $tmp -p $PGPORT" -l "$tmp/log" start >/dev/null
trap 'pg_ctl -D "$tmp/pg" -m fast stop >/dev/null; rm -rf "$tmp"' EXIT
sql() { psql -X -v ON_ERROR_STOP=1 -Atq "$@"; }
sql <<'PG'
create role anon;
create role authenticated;
create schema private;
create schema auth;
create schema storage;
create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
create table profiles(id uuid primary key, role text);
create table children(id uuid primary key, archived_at timestamptz);
create table guardians(id uuid primary key,user_id uuid);
create table child_guardians(child_id uuid,guardian_id uuid);
create table academy_settings(key text,value text);
create table payments(id uuid primary key, child_id uuid,type text,ref_id uuid,amount numeric,status text,paid_at timestamptz,method text,stripe_invoice_id text,stripe_payment_intent_id text,updated_at timestamptz,due_date date);
create table manual_collection_batches(id uuid primary key,created_by uuid,paid_date date,method text,total numeric,note text,request_payload jsonb);
create table manual_receipt_allocations(payment_id uuid,batch_id uuid,amount numeric,method text,paid_date date,voided_at timestamptz);
create table receipt_checkout_attempts(payment_id uuid,mode text,state text);
create table academy_checkout_contracts(membership_id uuid,mode text,state text);
create table billing_requests(id uuid,mode text,state text);
create table billing_request_items(request_id uuid,payment_id uuid);
create table billing_request_attempts(request_id uuid,state text);
create table payment_reminder_deliveries(payment_id uuid,status text,created_at timestamptz);
create function auth.uid() returns uuid language sql as $$select current_setting('qa.actor')::uuid$$;
create function public.has_role(text[]) returns boolean language sql as $$select exists(select 1 from public.profiles where id=auth.uid() and role=any($1))$$;
create function public.is_guardian_of(uuid) returns boolean language sql as $$select exists(select 1 from public.guardians g join public.child_guardians cg on cg.guardian_id=g.id where cg.child_id=$1 and g.user_id=auth.uid())$$;
grant usage on schema private to authenticated;
PG
sed -n '/^create or replace function private.collect_manual_batch/,$p' supabase/migrations/*_karen_manual_methods.sql | sql
sql <<'PG'
create function public.collect_manual_batch(uuid,jsonb,numeric,date,text,text) returns uuid language sql as $$select private.collect_manual_batch($1,$2,$3,$4,$5,$6)$$;
insert into profiles values ('10000000-0000-4000-8000-000000000001','guardian'),('10000000-0000-4000-8000-000000000002','guardian'),('10000000-0000-4000-8000-000000000003','admin'),('10000000-0000-4000-8000-000000000004','finance');
insert into children values ('20000000-0000-4000-8000-000000000000',null);
insert into guardians select id,id from profiles where role='guardian';
insert into child_guardians select children.id,guardians.id from children cross join guardians;
insert into payments(id,child_id,type,amount,status,updated_at,due_date) select '30000000-0000-4000-8000-000000000000',id,'academy',75,'pending','2026-01-01T00:00:00Z',current_date from children;
PG
sql -f supabase/migrations/*_family_payment_reports.sql
race() {
  local winner=$1 competitor=$2 command=$3 expected=$4
  sql -c "begin;set local role authenticated;set local qa.actor='10000000-0000-4000-8000-00000000000$winner';$command;select pg_sleep(0.6);commit;" >"$tmp/first" &
  local first=$!
  sleep 0.15
  if sql -c "set role authenticated;set qa.actor='10000000-0000-4000-8000-00000000000$competitor';$command" >"$tmp/second" 2>&1; then echo 'FAIL concurrent duplicate'; exit 1; fi
  wait "$first"
  grep -q "$expected" "$tmp/second" || { cat "$tmp/second"; exit 1; }
}
race 1 2 "select public.submit_family_payment_report('30000000-0000-4000-8000-000000000000','2026-01-01T00:00:00Z',30,'cash',current_date,'',null)" 'Ya hay un aviso'
id=$(sql -c 'select id from family_payment_reports')
race 3 4 "select public.review_family_payment_report('$id',true,30,'cash',current_date,'')" 'Este aviso ya no'
test "$(sql -c 'select count(*)=1 and sum(amount)=30 from manual_receipt_allocations')" = t
test "$(sql -c "select count(*)=1 from family_payment_reports where state='approved'")" = t
echo 'PASS two competing guardians and two competing reviewers, one partial allocation'
