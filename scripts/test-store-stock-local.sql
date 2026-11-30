-- Only a disposable, empty LOCAL PostgreSQL database. Creates fixture roles.
begin;
create role anon;create role authenticated;create schema auth;create schema private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.profiles(id uuid primary key,role text);
insert into profiles values('00000000-0000-4000-8000-000000000001','admin');
create function public.is_admin() returns boolean language sql as $$select auth.uid()='00000000-0000-4000-8000-000000000001'::uuid$$;
create table public.store_products(id uuid primary key default gen_random_uuid(),name text,description text,price numeric,stock integer default 0,sizes text[],image_url text,is_active boolean,updated_at timestamptz default now(),created_at timestamptz default now());
create table public.orders(id uuid primary key default gen_random_uuid(),customer_name text,customer_email text,customer_phone text,total_amount numeric,status text,payment_method text,created_at timestamptz default now(),stock_released_at timestamptz);
create table public.order_items(id uuid primary key default gen_random_uuid(),order_id uuid references public.orders(id),product_id uuid references public.store_products(id),product_name text,quantity integer,price numeric,size text);
create table public.payments(id uuid primary key default gen_random_uuid(),type text,ref_id uuid,amount numeric,status text);
create table public.manual_receipt_allocations(payment_id uuid,voided_at timestamptz);
create table public.receipt_checkout_attempts(payment_id uuid,state text);
create function public.place_store_order(text,text,text,jsonb) returns uuid language sql as $$select null::uuid$$;
create function public.restore_cancelled_order_stock() returns trigger language plpgsql as $$begin return new;end$$;
create trigger restore_cancelled_order_stock before update of status on public.orders for each row execute function public.restore_cancelled_order_stock();
create function public.test_order_payment() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op='INSERT' then insert into public.payments(type,ref_id,amount,status) values('shop',new.id,new.total_amount,'pending');
 elsif new.status='cancelled' then update public.payments set status='cancelled' where ref_id=new.id;end if;return new;end$$;
create trigger order_finance_sync after insert or update of status on public.orders for each row execute function public.test_order_payment();
grant usage on schema public,auth,private to anon,authenticated;
grant select on public.store_products to anon;
grant all on all tables in schema public to authenticated;
alter table public.store_products enable row level security;
create policy public_read on public.store_products for select to anon,authenticated using(is_active);
create policy admin_all on public.store_products for all to authenticated using(public.is_admin()) with check(public.is_admin());

create table public.billing_requests(id uuid,state text,expires_at timestamptz);
create table public.billing_request_items(request_id uuid,payment_id uuid);

\ir ../supabase/migrations/20261130175041_store_size_inventory.sql
commit;
\ir test-store-stock-rollback.sql
