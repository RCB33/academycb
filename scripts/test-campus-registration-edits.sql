begin;
do $$
declare actor uuid; id1 uuid=gen_random_uuid(); camp uuid=gen_random_uuid(); prog jsonb; ctx jsonb; approval jsonb; e uuid; d text; v timestamptz;
begin
 select p.id into strict actor from profiles p join workers w on w.user_id=p.id where p.role='section_manager' and w.access_enabled and 'campus'=any(w.access_sections) limit 1;
 select public_program into strict prog from campuses where status='published' and jsonb_typeof(public_program->'weeks')='array' limit 1;
 insert into campuses(id,year,name,type,start_date,end_date,capacity,price,status,public_program) values(camp,2027,'QA edición Campus','invierno','2026-12-22','2027-01-07',10,89,'published',prog) returning updated_at into v;
 insert into enrollment_requests(id,service,activity_name,child_name,birth_date,guardian_name,email,phone,campus_details) values(id1,'campus','Campus QA','Jugador QA '||id1,'2016-03-01','Tutor QA','campus-'||id1||'@example.invalid','600000001','{"image_consent":"No","weeks":["1"],"payment_choice":"transfer"}');
 assert public.edit_campus_registration(gen_random_uuid(),id1,0,false,'{"size":"M"}')='denied';
 assert public.edit_campus_registration(actor,id1,0,false,'{"image_consent":"Sí"}')='invalid';
 assert public.edit_campus_registration(actor,id1,0,false,jsonb_build_object('campus_id',camp,'offer_version',v,'weeks',jsonb_build_array('1','2','3')))='size';
 assert public.edit_campus_registration(actor,id1,0,false,jsonb_build_object('campus_id',camp,'offer_version',v,'weeks',jsonb_build_array('1','2','3'),'size','M','team','Club QA','role','Portero','payment_choice','cash','phone','600000002'))='saved';
 assert public.edit_campus_registration(actor,id1,0,false,'{"size":"L"}')='stale';
 ctx:=public.section_contact_context(actor,'campus',id1);
 approval:=jsonb_build_object('week_revision',1,'amount',prog->'pack_price','expected_amount',prog->'pack_price','campus_id',camp,'reviewed',true,'contacts',(ctx->'submitted')||jsonb_build_object('confirmed',true,'revision',ctx->>'revision'));
 perform public.accept_campus_week_revision(actor,id1,approval);
 select enrollment_id into strict e from campus_request_links where request_id=id1;
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into d from payments p;
 assert public.edit_campus_registration(actor,id1,1,false,'{"size":"L"}')='stale';
 assert public.edit_campus_registration(actor,id1,1,true,'{"email":"second@example.invalid"}')='identity';
 assert public.edit_campus_registration(actor,id1,1,true,'{"weeks":["2"],"emergency_contact":"Contacto QA","emergency_phone":"600000099","size":"L","allergies":"Actualizado"}')='saved';
 perform public.set_campus_onboarding(id1,'existing');
 perform public.review_worker_campus_request(actor,id1,'declined','Porteros','Nota QA',false);
 assert exists(select 1 from campus_request_reviews where request_id=id1 and status='validated' and group_name='Porteros');
 assert exists(select 1 from enrollment_requests where id=id1 and campus_details->'weeks'='["2"]' and campus_details->>'image_consent'='No' and campus_details->'section_acceptance'->'amount'=prog->'pack_price' and campus_details->>'payment_choice'='cash');
 assert exists(select 1 from campus_enrollments where id=e and emergency_phone='600000099' and tshirt_size='L' and allergies='Actualizado');
 assert d=(select md5(string_agg(to_jsonb(p)::text,'' order by id)) from payments p);
end $$;
rollback;
