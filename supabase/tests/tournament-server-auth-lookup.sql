begin;
-- Transactional preview of the migration; all fixtures, notifications, outbox
-- rows and this grant are rolled back. No HTTP/email/payment provider calls.
grant select (id,email,email_confirmed_at) on auth.users to service_role;
do $$
declare verified_actor uuid:=gen_random_uuid(); unverified_actor uuid:=gen_random_uuid(); other_actor uuid:=gen_random_uuid();
begin
 perform set_config('qa.tournament_verified_actor',verified_actor::text,true);
 perform set_config('qa.tournament_unverified_actor',unverified_actor::text,true);
 perform set_config('qa.tournament_other_actor',other_actor::text,true);
 perform set_config('qa.tournament_payment_digest',(select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p),true);
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 (verified_actor,'qa-tournament-verified@example.invalid',now(),'{}'),
 (unverified_actor,'qa-tournament-unverified@example.invalid',null,'{}'),
 (other_actor,'qa-tournament-other@example.invalid',now(),'{}');
end $$;
set local role service_role;
do $$
declare actor_id uuid:=current_setting('qa.tournament_verified_actor')::uuid; unverified_id uuid:=current_setting('qa.tournament_unverified_actor')::uuid; other_id uuid:=current_setting('qa.tournament_other_actor')::uuid;
 payload jsonb; registration_id uuid; repeated_id uuid; player_id uuid; rejected boolean;
begin
 if has_column_privilege('service_role','auth.users','encrypted_password','SELECT') then raise exception 'Password hashes exposed';end if;
 if has_column_privilege('authenticated','auth.users','email','SELECT') or has_column_privilege('anon','auth.users','email','SELECT') then raise exception 'Auth email exposed to browsers';end if;
 if has_function_privilege('authenticated','public.submit_event_registration(uuid,jsonb,numeric)','EXECUTE') or has_function_privilege('anon','public.submit_event_registration(uuid,jsonb,numeric)','EXECUTE') then raise exception 'Tournament RPC exposed';end if;
 payload:=jsonb_build_object('request_id',gen_random_uuid(),'child_id',null,'child_name','QA Jugador Torneo','birth_date','2016-01-15','guardian_name','QA Tutor','phone','000000000','email','forged@example.invalid','tournaments',jsonb_build_array('champions'),'category','S10','club','QA Club','coach','','level','primera','owns_kit',true,'shirt_size','','shorts_size','','socks_size','','champions_clothing',false,'image_consent',false,'privacy_consent',true,'terms_consent',true,'participation_consent',true,'notes','QA fixture');
 rejected:=false;
 begin perform public.submit_event_registration(unverified_id,payload,65);exception when others then if sqlerrm not like '%Verifica tu correo%' then raise;end if;rejected:=true;end;
 if not rejected then raise exception 'Unverified actor accepted';end if;
 registration_id:=public.submit_event_registration(actor_id,payload,65);
 repeated_id:=public.submit_event_registration(actor_id,payload,65);
 if registration_id is distinct from repeated_id then raise exception 'Idempotency failed';end if;
 select child_id into player_id from public.event_registrations where id=registration_id and user_id=actor_id and status='requested' and details->>'email'='qa-tournament-verified@example.invalid';
 if player_id is null then raise exception 'Verified identity / registration missing';end if;
 if exists(select 1 from public.academy_memberships where child_id=player_id) or exists(select 1 from public.payments where child_id=player_id) then raise exception 'Unexpected financial enrollment';end if;
 rejected:=false;
 begin perform public.submit_event_registration(other_id,payload||jsonb_build_object('request_id',gen_random_uuid(),'child_id',player_id),65);exception when others then if sqlerrm not like '%El jugador no pertenece%' then raise;end if;rejected:=true;end;
 if not rejected then raise exception 'Foreign child accepted';end if;
end $$;
reset role;
do $$ begin
 if current_setting('qa.tournament_payment_digest') is distinct from (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p) then raise exception 'Payments changed';end if;
end $$;
rollback;
