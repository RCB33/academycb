-- Only operator-reviewed pairs participate. Auth keeps ownership of mailbox verification.
create table private.guardian_contact_changes (
    user_id uuid primary key references auth.users(id) on delete cascade,
    guardian_id uuid not null unique references public.guardians(id) on delete cascade,
    spare_guardian_id uuid not null unique references public.guardians(id) on delete cascade,
    old_email text not null,
    new_email text not null,
    check (guardian_id <> spare_guardian_id and old_email <> new_email)
);
revoke all on private.guardian_contact_changes from public, anon, authenticated, service_role;
alter table private.guardian_contact_changes enable row level security;

-- Auth has no general write access to CRM contacts. Keep the narrowly scoped
-- handoff in the same transaction as the verified change of login address.
create function private.apply_guardian_contact_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare
    request private.guardian_contact_changes%rowtype;
begin
    select * into request from private.guardian_contact_changes where user_id=new.id for update;
    if not found then return new; end if;
    if lower(old.email) is distinct from request.old_email or lower(new.email) is distinct from request.new_email then
        delete from private.guardian_contact_changes where user_id=new.id;
        return new;
    end if;
    if new.email_confirmed_at is null then raise exception 'Confirma el nuevo correo antes de continuar'; end if;

    perform 1 from public.guardians where id in (request.guardian_id,request.spare_guardian_id) order by id for update;
    if not exists(select 1 from public.guardians where id=request.guardian_id and user_id=new.id and lower(btrim(email))=request.old_email)
       or not exists(select 1 from public.guardians where id=request.spare_guardian_id and user_id is null and lower(btrim(email))=request.new_email)
       or exists(select 1 from public.child_guardians where guardian_id=request.spare_guardian_id)
       or exists(select 1 from public.signatures where guardian_id=request.spare_guardian_id)
       or exists(select 1 from public.documents where guardian_id=request.spare_guardian_id)
       or exists(select 1 from public.messages where guardian_id=request.spare_guardian_id)
       or exists(select 1 from public.billing_requests where guardian_id=request.spare_guardian_id)
       or exists(select 1 from public.payment_reminder_deliveries where guardian_id=request.spare_guardian_id)
    then raise exception 'Las fichas del tutor han cambiado. Se requiere revisión'; end if;

    update public.guardians set email=null where id=request.spare_guardian_id;
    update public.guardians set email=request.new_email where id=request.guardian_id;
    delete from private.guardian_contact_changes where user_id=new.id;
    return new;
end $$;
revoke all on function private.apply_guardian_contact_change() from public,anon,authenticated,service_role;

create trigger sync_reviewed_guardian_contact after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute function private.apply_guardian_contact_change();
