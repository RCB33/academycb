begin;
do $$
declare cw uuid:=gen_random_uuid(); tw uuid:=gen_random_uuid(); parent_id uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid();
 camp uuid:=gen_random_uuid(); tour uuid:=gen_random_uuid(); cr uuid:=gen_random_uuid(); tr uuid:=gen_random_uuid(); er uuid:=gen_random_uuid();
 linked uuid; review jsonb; blocked boolean; original_ids uuid[]; digest_before text; n integer;
begin
 select array_agg(id),md5(string_agg(to_jsonb(p)::text,'' order by id)) into original_ids,digest_before from public.payments p;
 insert into auth.users(id,email,raw_user_meta_data) values(cw,'qa-accept-campus@example.invalid','{}'),(tw,'qa-accept-tournament@example.invalid','{}'),(parent_id,'qa-accept-parent@example.invalid','{}');
 update auth.users set email_confirmed_at=now() where id=parent_id;
 update public.profiles set role='section_manager' where id in(cw,tw);
 insert into public.workers(user_id,full_name,access_enabled,access_sections) values(cw,'QA Campus',true,array['campus']),(tw,'QA Torneos',true,array['tournaments']);
 insert into public.children(id,full_name,birth_date,birth_year) values(ch,'QA Event Section','2017-02-02',2017);
 insert into public.campuses(id,year,name,start_date,end_date,capacity,price,status) values(camp,2027,'QA isolated campus',current_date+30,current_date+35,10,89,'published');
 insert into public.tournaments_internal(id,title,start_date,end_date,capacity,price,status) values(tour,'QA isolated tournament',current_date+30,current_date+35,10,200,'open');
 insert into public.enrollment_requests(id,service,activity_id,activity_name,child_name,birth_date,guardian_name,email,phone,campus_details)
 values(cr,'campus',camp,'QA isolated campus','QA Campus Child','2017-01-15','QA Campus Tutor','qa-campus-accept-family@example.invalid','000000001','{"quoted_amount":89,"weeks":["1"],"payment_choice":"transfer"}');
 insert into public.enrollment_requests(id,service,activity_id,activity_name,child_name,birth_date,guardian_name,email,phone,tournament_details)
 values(tr,'tournament',tour,'QA isolated tournament','QA Travel Child','2017-01-16','QA Travel Tutor','qa-travel-accept-family@example.invalid','000000002',jsonb_build_object('total_cents',20000,'installments_cents',jsonb_build_array(10000,10000),'plan_choice','two','offer_version',repeat('a',64),'payment_choice','transfer'));
 insert into public.event_registrations(id,request_id,user_id,child_id,details,tournaments,quoted_amount)
 values(er,gen_random_uuid(),parent_id,ch,'{"child_name":"QA Event Section","email":"qa-accept-parent@example.invalid"}',array['231','champions','costa-brava'],220);
 execute 'set local role service_role';
 review:=jsonb_build_object('reviewed',true,'amount',195,'expected_amount',220,'deadline',current_date+10,'selections',jsonb_build_array('231','champions','costa-brava'),'note','Solo pantalón y medias, 30 euros');
 -- Fresh assignment and active flag are checked, not supplied by browser.
 blocked:=false;begin perform public.accept_section_registration(cw,'event',er,review);exception when others then blocked:=true;end;if not blocked then raise exception 'Wrong section accepted';end if;
 blocked:=false;begin perform public.accept_section_registration(parent_id,'event',er,review);exception when others then blocked:=true;end;if not blocked then raise exception 'Parent accepted';end if;
 update public.workers set access_enabled=false where user_id=tw;
 blocked:=false;begin perform public.accept_section_registration(tw,'event',er,review);exception when others then blocked:=true;end;if not blocked then raise exception 'Disabled worker accepted';end if;
 update public.workers set access_enabled=true where user_id=tw;
 blocked:=false;begin perform public.accept_section_registration(tw,'event',er,review||'{"note":""}');exception when others then blocked:=true;end;if not blocked then raise exception 'Unexplained adjustment accepted';end if;
 blocked:=false;begin perform public.accept_section_registration(tw,'event',er,review||'{"expected_amount":219}');exception when others then blocked:=true;end;if not blocked then raise exception 'Stale price accepted';end if;
 perform public.accept_section_registration(tw,'event',er,review);
 perform public.accept_section_registration(tw,'event',er,review);
 if not exists(select 1 from public.event_registrations where id=er and status='awaiting_payment' and approved_amount=195 and payment_id is null) then raise exception 'Event not accepted correctly';end if;
 if (select count(*) from public.event_registration_history where registration_id=er and action='approve')<>1 then raise exception 'Double approval';end if;
 if (select count(*) from public.registration_email_outbox where source_id=er and event_kind='awaiting_payment')<>1 then raise exception 'Missing or duplicate event acceptance email';end if;
 blocked:=false;begin perform public.review_event_registration(er,tw,'confirm',null,null,null,'QA');exception when others then blocked:=true;end;if not blocked then raise exception 'Worker may confirm money';end if;
 review:=jsonb_build_object('reviewed',true,'amount',80,'expected_amount',89,'campus_id',camp,'note','Descuento revisado para la prueba');
 linked:=public.accept_section_registration(cw,'campus',cr,review);
 perform public.accept_section_registration(cw,'campus',cr,review);
 if not exists(select 1 from public.enrollment_requests where id=cr and status='enrolled' and accepted_child_id=linked) then raise exception 'Campus child not linked';end if;
 if (select count(*) from public.payments where child_id=linked and amount=80 and status='pending')<>1 then raise exception 'Campus receipt missing/duplicated/wrong';end if;
 if (select count(*) from public.campus_request_links where request_id=cr and accepted_by=cw)<>1 then raise exception 'Campus acceptance audit missing';end if;
 review:=jsonb_build_object('reviewed',true,'amount',200,'expected_amount',200,'total_cents',20000,'version',repeat('a',64),'plan','two');
 linked:=public.accept_section_registration(tw,'travel',tr,review);
 perform public.accept_section_registration(tw,'travel',tr,review);
 if (select count(*) from public.payments where child_id=linked and amount=200 and status='pending')<>1 then raise exception 'Travel receipt missing/duplicated/wrong';end if;
 if not exists(select 1 from public.enrollment_requests where id=tr and status='enrolled' and accepted_child_id=linked and tournament_details->'accepted'->>'by'=tw::text) then raise exception 'Travel not linked/audited';end if;
 if (select count(*) from public.registration_email_outbox where source_id in(cr,tr) and event_kind='reviewed')<>2 then raise exception 'Enrollment acceptance emails missing';end if;
 if exists(select 1 from public.payments where not(id=any(original_ids)) and status='paid') then raise exception 'Acceptance marked money paid';end if;
 if (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p where id=any(original_ids)) is distinct from digest_before then raise exception 'Historical payments changed';end if;
 if has_function_privilege('authenticated','public.accept_section_registration(uuid,text,uuid,jsonb)','execute') or has_function_privilege('anon','public.accept_section_registration(uuid,text,uuid,jsonb)','execute') then raise exception 'Gateway exposed to public';end if;
 if not has_function_privilege('service_role','public.accept_section_registration(uuid,text,uuid,jsonb)','execute') then raise exception 'Service access missing';end if;
 raise notice 'PASS: section permissions, adjusted event total, acceptance/email idempotency, Campus/Travel linking and pending receipts, old payments untouched.';
end $$;
rollback;
