alter table private.guardian_contact_changes add column merge_duplicate boolean not null default false;

create or replace function private.apply_guardian_contact_change() returns trigger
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

    if request.merge_duplicate then
        -- Both rows are locked. Preserve any contact details added since review.
        if exists (
            select 1 from public.guardians spare join public.guardians keeper on keeper.id=request.guardian_id
            where spare.id=request.spare_guardian_id and (
                (nullif(btrim(spare.phone),'') is not null and spare.phone is distinct from keeper.phone)
                or (nullif(btrim(spare.notes),'') is not null and spare.notes is distinct from keeper.notes)
            )
        ) then raise exception 'Revisa los datos de contacto antes de unificar las fichas'; end if;
        delete from private.guardian_contact_changes where user_id=new.id;
        delete from public.guardians where id=request.spare_guardian_id;
    else
        update public.guardians set email=null where id=request.spare_guardian_id;
        delete from private.guardian_contact_changes where user_id=new.id;
    end if;
    update public.guardians set email=request.new_email where id=request.guardian_id;
    return new;
end $$;
