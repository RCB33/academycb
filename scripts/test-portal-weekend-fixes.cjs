const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
function load(file, mocks = {}) {
 const m = { exports: {} }
 new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,name => name in mocks ? mocks[name] : name==='server-only' ? {} : name.startsWith('@/') ? load('src/'+name.slice(2)+'.ts',mocks) : require(name))
 return m.exports
}
const { NextRequest } = require('next/server')
;(async () => {
 const events=[]
 const {readPortalCalendar} = load('src/lib/portal-calendar-read.ts',{'@/lib/operational-log':{operationalLog:(...args)=>events.push(args)}})
 assert.deepEqual(await readPortalCalendar(async()=>({data:[{id:'own'}],error:null})),{data:[{id:'own'}],failed:false})
 assert.deepEqual(await readPortalCalendar(async()=>({data:[],error:null})),{data:[],failed:false})
 assert.deepEqual(await readPortalCalendar(async()=>({data:null,error:{message:'private SQL detail'}})),{data:[],failed:true})
 assert.deepEqual(await readPortalCalendar(async()=>{throw Error('network')}),{data:[],failed:true})
 assert.deepEqual(await readPortalCalendar(async from=>from===0?{data:Array(500).fill({id:'partial'}),error:null}:{data:null,error:{message:'timeout'}}),{data:[],failed:true},'Failed later page must discard incomplete results')
 assert.equal(events.length,3);assert.ok(!JSON.stringify(events).includes('private SQL'))
 let user=null, role='guardian', linked=true, cookieValue='', cookieAge=0
 const middleware=load('src/lib/supabase/middleware.ts',{
  '@supabase/ssr':{createServerClient:(_url,_key,options)=>({
   auth:{getUser:async()=>{options.cookies.setAll([{name:'sb-fixture-auth-token.0',value:cookieValue,options:{path:'/',maxAge:cookieAge,sameSite:'lax',secure:true}}]);return {data:{user},error:user?null:{code:'refresh_token_not_found'}}}},
   from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{role}}),single:async()=>({data:{role}})};return q}
  })},
  '@/lib/family-portal-access':{hasFamilyPortalAccess:async()=>linked}
 })
 const visit=path=>middleware.updateSession(new NextRequest('https://www.academycostabrava.com'+path,{headers:{cookie:'sb-fixture-auth-token.0=stale; preference=keep'}}))
 const expired=await visit('/portal/dashboard');assert.equal(expired.status,307);assert.equal(expired.headers.get('location'),'https://www.academycostabrava.com/portal');assert.match(expired.headers.get('set-cookie'),/sb-fixture-auth-token.0=;/);assert.match(expired.headers.get('set-cookie'),/Max-Age=0/)
 assert.equal((await visit('/portal')).status,200)
 const paymentLogin=await visit('/portal/pagos')
 const loginURL=new URL(paymentLogin.headers.get('location'))
 assert.equal(loginURL.pathname,'/portal')
 assert.equal(loginURL.searchParams.get('next'),'/portal/pagos')
 user={id:'fixture',email_confirmed_at:'yes'};cookieValue='renewed';cookieAge=3600
 assert.equal(new URL((await visit(loginURL.pathname+loginURL.search)).headers.get('location')).pathname,'/portal/pagos')
 for(const invalid of ['//example.com','/portal/pagos-extra','/portal/pagos?next=bad','/portal/pagos/otro']) {
  const result=await visit('/portal?next='+encodeURIComponent(invalid))
  assert.equal(new URL(result.headers.get('location')).pathname,'/portal/dashboard')
 }
 for(const [path,r,l] of [['/portal','guardian',true],['/portal/dashboard','guardian',false],['/admin/dashboard','guardian',true],['/coach','guardian',true],['/portal/dashboard','finance',true]]) {
  role=r;linked=l;const response=await visit(path);assert.equal(response.status,307,path);assert.match(response.headers.get('set-cookie'),/sb-fixture-auth-token.0=renewed/,path)
 }
 let options, filters=[]
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.supabase.co';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='public-test-key'
 const {getPublicSettings}=load('src/lib/public-settings.ts',{'@supabase/supabase-js':{createClient:(url,key,o)=>{assert.equal(key,'public-test-key');options=o;return {from:table=>{assert.equal(table,'academy_settings');return {select:columns=>{assert.equal(columns,'key, value');return {eq:async(k,v)=>{filters.push([k,v]);return {data:[{key:'name',value:'Academy'}],error:null}}}}}}}}}})
 assert.deepEqual(await getPublicSettings(),{name:'Academy'});assert.deepEqual(filters,[['is_public',true]]);assert.deepEqual(options.auth,{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false})
 console.log('PASS: calendar success/empty/network/partial-page failure, safe error logs; expired/renewed cookies on every redirect; anonymous public-settings reads. Mock sessions only.')
})().catch(e=>{console.error(e);process.exitCode=1})
