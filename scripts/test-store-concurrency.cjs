// Disposable local database only. Run after the local shop schema fixture.
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto'),assert=require('node:assert/strict')
const exec=promisify(execFile),socket=process.argv[2],port=process.argv[3]
if(!socket?.startsWith('/tmp/academy-store-')||!/^\d+$/.test(port||''))throw Error('Use an isolated /tmp/academy-store-* PostgreSQL socket and port')
const sql=q=>exec('psql',['-h',socket,'-p',port,'-d','postgres','-v','ON_ERROR_STOP=1','-At','-c',q])
const p=randomUUID(),key=randomUUID()
const order=k=>`begin;set local role anon;select public.place_store_order('Concurrent fixture','qa@example.invalid','600000000','[{"product_id":"${p}","size":"S","quantity":1}]','${k}');select pg_sleep(0.2);commit;`
;(async()=>{
 await sql(`insert into store_products(id,name,description,price,stock_by_size,is_active) values('${p}','Concurrency fixture','QA',20,'{"S":1,"M":3}',true)`)
 const first=await Promise.allSettled([sql(order(randomUUID())),sql(order(randomUUID()))])
 assert.equal(first.filter(r=>r.status==='fulfilled').length,1)
 assert.match(first.find(r=>r.status==='rejected').reason.stderr,/Stock insuficiente/)
 assert.equal((await sql(`select stock_by_size->>'S' from store_products where id='${p}'`)).stdout.trim(),'0')
 await sql(`update store_products set stock_by_size='{"S":1,"M":3}' where id='${p}'`)
 const repeated=await Promise.all([sql(order(key)),sql(order(key))])
 assert.equal(repeated[0].stdout,repeated[1].stdout)
 assert.equal((await sql(`select count(*) from orders where request_key='${key}'`)).stdout.trim(),'1')
 assert.equal((await sql(`select stock_by_size->>'S' from store_products where id='${p}'`)).stdout.trim(),'0')
 console.log('PASS: simultaneous requests for the last size produce one order; simultaneous retries reuse one order and decrement once. Local database only.')
})().catch(e=>{console.error(e.message);process.exitCode=1})
