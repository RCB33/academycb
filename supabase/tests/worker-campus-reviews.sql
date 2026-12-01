begin;
do $$
declare campus_worker uuid:=gen_random_uuid(); tournament_worker uuid:=gen_random_uuid(); qa_request_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); before_request jsonb; before_payments text; rejected boolean;
begin
 select md5(string_agg(to_jsonb(p)::text,'' order by id)) into before_payments from public.payments p;
 insert into auth.users(id,email,raw_user_meta_data) values(campus_worker,'qa-campus-review-a@example.invalid','{}'),(tournament_worker,'qa-campus-review-b@example.invalid','{}');
 update public.profiles set role='section_manager' where id in(campus_worker,tournament_worker);
 insert into public.workers(user_id,full_name,access_enabled,access_sections) values(campus_worker,'QA Campus',true,array['campus']),(tournament_worker,'QA Torneos',true,array['tournaments']);
 insert into public.enrollment_requests(id,service,activity_name,child_name,birth_date,guardian_name,email,phone)
 values(qa_request_id,'campus','QA Campus','QA Jugador','2016-01-15','QA Tutor','qa-campus-request@example.invalid','000000000'),(other_id,'tournament','QA Torneo','QA Otro','2016-01-15','QA Tutor','qa-campus-other@example.invalid','000000000');
 select to_jsonb(r) into before_request from public.enrollment_requests r where id=qa_request_id;
 perform public.review_worker_campus_request(campus_worker,qa_request_id,'validated','S10','Datos revisados',true);
 -- A reviewer records operational approval without accepting a paid enrollment.
 if (select to_jsonb(r) from public.enrollment_requests r where id=qa_request_id) is distinct from before_request then raise exception 'Request was modified'; end if;
 if not exists(select 1 from public.campus_request_reviews r where r.request_id=qa_request_id and r.status='validated' and r.updated_by=campus_worker) then raise exception 'Review missing'; end if;
 rejected:=false;begin perform public.review_worker_campus_request(tournament_worker,qa_request_id,'validated','','',false);exception when others then rejected:=true;end;if not rejected then raise exception 'Wrong section accepted';end if;
 rejected:=false;begin perform public.review_worker_campus_request(campus_worker,other_id,'validated','','',false);exception when others then rejected:=true;end;if not rejected then raise exception 'Other service accepted';end if;
 update public.workers set access_sections='{}' where user_id=campus_worker;
 rejected:=false;begin perform public.review_worker_campus_request(campus_worker,qa_request_id,'declined','','',false);exception when others then rejected:=true;end;if not rejected then raise exception 'Revoked section accepted';end if;
 update public.workers set access_sections=array['campus'],access_enabled=false where user_id=campus_worker;
 rejected:=false;begin perform public.review_worker_campus_request(campus_worker,qa_request_id,'declined','','',false);exception when others then rejected:=true;end;if not rejected then raise exception 'Disabled worker accepted';end if;
 update public.workers set access_enabled=true where user_id=campus_worker;
 update public.enrollment_requests set status='lost' where id=qa_request_id;
 rejected:=false;begin perform public.review_worker_campus_request(campus_worker,qa_request_id,'validated','','',false);exception when others then rejected:=true;end;if not rejected then raise exception 'Closed request accepted';end if;
 if has_function_privilege('authenticated','public.review_worker_campus_request(uuid,uuid,text,text,text,boolean)','EXECUTE') or has_function_privilege('anon','public.review_worker_campus_request(uuid,uuid,text,text,text,boolean)','EXECUTE') then raise exception 'Public RPC exposed';end if;
 if not has_function_privilege('service_role','public.review_worker_campus_request(uuid,uuid,text,text,text,boolean)','EXECUTE') then raise exception 'Service access missing';end if;
 if (select md5(string_agg(to_jsonb(p)::text,'' order by id)) from public.payments p) is distinct from before_payments then raise exception 'Payments changed';end if;
end $$;
rollback;
