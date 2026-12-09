-- Included in the disposable identity fixture transaction.
alter table public.enrollment_requests add column if not exists submitted_by uuid, add column if not exists tournament_details jsonb;
alter table public.payments add column if not exists updated_at timestamptz;
alter table public.campus_enrollments add column tshirt_size text, add column allergies text;
alter table public.event_campaign_settings add column bank_holder text default 'Club QA';
create table public.tournaments_internal(id uuid primary key default gen_random_uuid(),status text,end_date date,capacity int,title text);
create table public.tournament_players(id uuid primary key default gen_random_uuid(),tournament_id uuid,child_id uuid,status text,notes text);
create table public.event_registrations(id uuid primary key default gen_random_uuid(),user_id uuid,child_id uuid,details jsonb,tournaments text[],status text,quoted_amount numeric,approved_amount numeric,approved_tournaments text[],due_date date,admin_note text,updated_at timestamptz);
create table public.event_registration_history(registration_id uuid,actor_id uuid,action text,note text);
create table public.notifications(user_id uuid,title text,message text,type text,link_url text);
\ir ../supabase/migrations/20261118163511_recovery_notification_outbox.sql
\ir ../supabase/migrations/20261202205902_section_manager_final_acceptance.sql
\ir ../supabase/migrations/20261209211526_section_activity_contacts.sql

do $$
declare manager uuid:=gen_random_uuid(); sport uuid:=gen_random_uuid(); family uuid:=gen_random_uuid();
  request_id uuid; camp uuid; tournament uuid; player uuid; accepted uuid; registration uuid;
  ctx jsonb; review jsonb; contact jsonb; versions text:=repeat('a',64);
begin
  insert into profiles values(manager,'section_manager'),(sport,'section_manager');
  insert into workers values(manager,true,array['campus']),(sport,true,array['tournaments']);
  insert into auth.users(id,email,email_confirmed_at) values(family,'original@example.invalid',now());
  insert into guardians(user_id,full_name,email,phone) values(family,'Familia QA','original@example.invalid','610222111');
  insert into campuses(name,status) values('Campus QA','published') returning id into camp;
  insert into enrollment_requests(service,activity_id,guardian_name,email,phone,child_name,birth_date,campus_details)
    values('campus',camp,'Familia QA','original@example.invalid','611222111','Participante QA','2018-03-01','{"quoted_amount":188}') returning id into request_id;
  begin
    perform section_contact_context(sport,'campus',request_id); raise exception 'Wrong section was allowed';
  exception when others then assert sqlerrm like 'Sin permiso%'; end;
  ctx:=section_contact_context(manager,'campus',request_id);
  assert ctx->'differences'='["teléfono"]'::jsonb;
  contact:=jsonb_build_object('name','Tutor operativo','email','contacto@example.invalid','email2','reserva@example.invalid',
    'phone','611222111','phone2','610222111','confirmed',true,'revision',ctx->>'revision','otherFamily',false);
  review:=jsonb_build_object('amount',188,'expected_amount',188,'campus_id',camp,'reviewed',true,'contacts',contact);
  begin
    perform accept_section_with_contacts(manager,'campus',request_id,jsonb_set(review,'{contacts,revision}','"stale"'));
    raise exception 'Stale acceptance'; exception when others then assert sqlerrm like 'Los datos han cambiado%'; end;
  player:=(accept_section_with_contacts(manager,'campus',request_id,review)->>'child')::uuid;
  assert player is not null;
  assert (accept_section_with_contacts(manager,'campus',request_id,review)->>'already_accepted')::boolean;
  ctx:=section_contact_context(manager,'campus',request_id);
  assert ctx->'saved'->>'email2'='reserva@example.invalid';
  assert ctx->'submitted'->>'phone'='611222111' and ctx->'official'->>'phone'='610222111';
  assert not exists(select 1 from claim_registration_email((select id from registration_email_outbox where source_id=request_id and event_kind='received')));
  assert (select emergency_phone='611222111' from campus_enrollments where child_id=player);
  assert (select count(*)=1 from registration_email_outbox where source_id=request_id and event_kind='reviewed' and recipient='contacto@example.invalid');
  assert (select phone='610222111' and full_name='Familia QA' from guardians where user_id=family);
  assert (select count(*)=1 from child_guardians cg join guardians g on cg.guardian_id=g.id where cg.child_id=player and g.user_id=family);

  insert into tournaments_internal(status,end_date,capacity,title) values('open',current_date+90,5,'Copa QA') returning id into tournament;
  insert into guardians(full_name,email,phone) values('Otra familia','tecleo@example.invalid','612000000');
  insert into enrollment_requests(service,activity_id,guardian_name,email,phone,child_name,birth_date,tournament_details)
    values('tournament',tournament,'Familia QA','tecleo@example.invalid','610222111','Participante QA','2018-03-01',
    jsonb_build_object('offer_version',versions,'total_cents',20000,'installments_cents',array[10000,10000],'plan_choice','two','payment_choice','transfer')) returning id into request_id;
  ctx:=section_contact_context(sport,'travel',request_id);
  assert ctx->'differences'='["correo"]'::jsonb and ctx->'official'->>'email'='original@example.invalid';
  review:=jsonb_build_object('reviewed',true,'amount',200,'total_cents',20000,'version',versions,'plan','two',
    'contacts',contact||jsonb_build_object('revision',ctx->>'revision'));
  accepted:=(accept_section_with_contacts(sport,'travel',request_id,review)->>'child')::uuid;
  assert accepted=player and (select count(*)=1 from tournament_players where child_id=player and tournament_id=tournament);
  assert (select count(*)=1 from registration_email_outbox where source_id=request_id and event_kind='reviewed' and recipient='contacto@example.invalid');
  insert into event_registrations(user_id,child_id,details,tournaments,status,quoted_amount)
    values(family,player,'{"guardian_name":"Nombre equivocado","email":"error@example.invalid","phone":"600333111"}',array['copa'],'requested',100) returning id into registration;
  ctx:=section_contact_context(sport,'event',registration); assert jsonb_array_length(ctx->'differences')=3;
  review:=jsonb_build_object('reviewed',true,'amount',100,'expected_amount',100,'deadline',current_date+20,'selections',array['copa'],
    'contacts',contact||jsonb_build_object('revision',ctx->>'revision'));
  assert (accept_section_with_contacts(sport,'event',registration,review)->>'child')::uuid=player;
  assert (select count(*)=1 from registration_email_outbox where source_id=registration and event_kind='awaiting_payment' and recipient='contacto@example.invalid');
  assert (select user_id=family from event_registrations where id=registration);
  assert not has_function_privilege('authenticated','public.section_contact_context(uuid,text,uuid)','execute');
  assert not has_table_privilege('anon','private.section_activity_contacts','select');
  raise notice 'PASS section contacts: Campus + both tournament types, recipients, alternate contacts, original snapshots, unchanged guardian, stale retry and section permissions';
end $$;
