const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server')
let allowed=true,queries=0,result={data:{id:'saved'},error:null},rpcArgs,viewOnly=false,cart=[]
const db={from(){queries++;const q={update(){return q},insert(){return q},select(){return q},eq(){return q},in(){return q},maybeSingle:async()=>result,then(resolve){return Promise.resolve(result).then(resolve)}};return q},rpc:async(name,args)=>{rpcArgs={name,args};return result}}
function load(file){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(m,m.exports,name=>{
 if(name==='server-only'||name==='next/cache')return {revalidatePath(){}}
 if(name==='@/lib/auth')return {requireAdmin:async()=>{if(!allowed)throw Error('Denied');return{supabase:db}}}
 if(name==='@/lib/supabase/server')return{createClient:async()=>db}
 if(name==='@/context/cart-context')return{useCart:()=>({items:cart,addToCart(){}})}
 if(name==='@/components/admin/view-only')return{useViewOnly:()=>viewOnly}
 if(name==='@/lib/i18n/client')return{useT:()=>x=>x}
 if(name==='@/components/ui/button')return{Button:props=>React.createElement('button',props)}
 if(name.startsWith('@/') || name.startsWith('./')) {const base=name.startsWith('@/')?path.resolve('src',name.slice(2)):path.resolve(path.dirname(file),name);return load(fs.existsSync(base+'.ts')?base+'.ts':base+'.tsx')}
 return require(name)
});return m.exports}
;(async()=>{
 const {stockBySizeSchema,productSchema,sizeAvailable}=load('src/lib/store-inventory.ts')
 assert.equal(stockBySizeSchema.safeParse({S:15,M:30}).success,true)
 for(const value of [{},{S:-1},{S:1.5},{S:1,s:2},{' S ':1},{constructor:1},{S:100001}])assert.equal(stockBySizeSchema.safeParse(value).success,false,JSON.stringify(value))
 assert.equal(sizeAvailable({stock_by_size:{S:0,M:2}},'S'),0);assert.equal(sizeAvailable({stock_by_size:{S:0,M:2}},'M'),2)
 const data={name:'Camiseta',description:'Prenda',price:20,stock_by_size:{S:15,M:30},image_url:'https://example.invalid/test.jpg',is_active:true}
 assert.equal(productSchema.safeParse({...data,price:20.001}).success,false)
 const {validSizeGuideUrl,sizeGuideFileError}=load('src/lib/size-guide.ts')
 const guide='https://academy.supabase.co/storage/v1/object/public/size-guides/guides/00000000-0000-4000-8000-000000000001.pdf'
 process.env.NEXT_PUBLIC_SUPABASE_URL='https://academy.supabase.co'
 assert.equal(validSizeGuideUrl(guide),true)
 for(const invalid of ['javascript:alert(1)',guide+'?download=1',guide.replace('.pdf','.html'),guide.replace('https:','http:'),guide.replace('academy.supabase.co','user:pass@academy.supabase.co')])assert.equal(validSizeGuideUrl(invalid),false)
 for(const file of [{type:'image/svg+xml',size:10},{type:'application/pdf',size:0},{type:'image/png',size:5242881}])assert.ok(sizeGuideFileError(file))
 assert.equal(sizeGuideFileError({type:'application/pdf',size:5242880}),null)
 assert.equal(productSchema.safeParse({...data,size_guide_url:null}).success,true)
 assert.equal(productSchema.safeParse({...data,size_guide_url:guide}).success,true)
 const admin=load('src/app/actions/admin-shop.ts')
 assert.equal((await admin.upsertProduct(data)).success,true)
 assert.equal((await admin.upsertProduct({...data,size_guide_url:guide})).success,true)
 const queriesBefore=queries;assert.equal((await admin.upsertProduct({...data,size_guide_url:guide.replace('academy.supabase.co','evil.invalid')})).success,false);assert.equal(queries,queriesBefore)
 result={data:null,error:null};assert.match((await admin.upsertProduct({...data,id:'00000000-0000-4000-8000-000000000001',updated_at:'2026-11-30T00:00:00Z'})).error,/stock han cambiado/)
 allowed=false;const before=queries;await assert.rejects(()=>admin.upsertProduct(data),/Denied/);assert.equal(queries,before);allowed=true
 const shop=load('src/app/actions/shop.ts'),input={customer_name:'Fixture',customer_email:'test@example.invalid',customer_phone:'600000000',request_key:'00000000-0000-4000-8000-000000000002',items:[{product_id:'00000000-0000-4000-8000-000000000001',size:'S',quantity:2}]}
 result={data:'fixture-order',error:null};assert.equal((await shop.submitOrderJson(input)).success,true);assert.equal(rpcArgs.args.request_key_input,input.request_key);assert.equal(rpcArgs.args.items_input[0].size,'S')
 result={data:null,error:{message:'Stock insuficiente para Camiseta · talla S'}};assert.match((await shop.submitOrderJson(input)).error,/talla S/)
 result={data:null,error:{message:'secret database detail'}};assert.doesNotMatch((await shop.submitOrderJson(input)).error,/secret/)
 assert.equal((await shop.submitOrderJson({...input,items:[{...input.items[0],quantity:0}]})).success,false)
 const {ProductCard}=load('src/components/portal/product-card.tsx'),product={...data,id:input.items[0].product_id,stock:2,sizes:['S','M'],stock_by_size:{S:0,M:2}}
 const withGuide=renderToStaticMarkup(React.createElement(ProductCard,{product:{...product,size_guide_url:guide}}));assert.match(withGuide,/Ver guía de tallas/);assert.doesNotMatch(withGuide,/<iframe/);
 let html=renderToStaticMarkup(React.createElement(ProductCard,{product}));assert.doesNotMatch(html,/Ver guía de tallas/);assert.match(html,/<option value="S" disabled="">S · Agotada/);assert.match(html,/Selecciona tu talla/);assert.doesNotMatch(html,/<button[^>]* disabled=""|Añadir al carrito/)
 html=renderToStaticMarkup(React.createElement(ProductCard,{product:{...product,stock:0,stock_by_size:{S:0,M:0}}}));assert.match(html,/<button[^>]* disabled=""/);assert.match(html,/Producto agotado/);assert.doesNotMatch(html,/Selecciona tu talla/)
 html=renderToStaticMarkup(React.createElement(ProductCard,{product:{...product,sizes:['Única'],stock_by_size:{Única:2}}}));assert.match(html,/Añadir al carrito/);assert.doesNotMatch(html,/<button[^>]* disabled=""/)
 const accessory={...product,variant_type:'color',sizes:['Azul marino y verde lima','Rojo'],stock_by_size:{'Azul marino y verde lima':2,Rojo:0},size_guide_url:guide}
 assert.equal(productSchema.safeParse({...accessory,updated_at:'2026-12-02T00:00:00Z'}).success,true)
 assert.equal(productSchema.safeParse({...data,variant_type:'unsupported'}).success,false)
 assert.equal(stockBySizeSchema.safeParse({['a'.repeat(81)]:1}).success,false)
 html=renderToStaticMarkup(React.createElement(ProductCard,{product:accessory}));assert.match(html,/Color ·/);assert.match(html,/Selecciona tu color/);assert.doesNotMatch(html,/<button[^>]* disabled=""/);assert.match(html,/<option value="Rojo" disabled="">Rojo · Agotado/);assert.doesNotMatch(html,/Ver guía de tallas/)
 result={data:'fixture-order',error:null};assert.equal((await shop.submitOrderJson({...input,items:[{...input.items[0],size:'Azul marino y verde lima'}]})).success,true);assert.equal(rpcArgs.args.items_input[0].size,'Azul marino y verde lima')
 cart=[{product_id:product.id,size:'M',quantity:2}]
 html=renderToStaticMarkup(React.createElement(ProductCard,{product:{...product,sizes:['M']}}));assert.match(html,/<button[^>]* disabled=""/)
 cart=[];viewOnly=true;html=renderToStaticMarkup(React.createElement(ProductCard,{product}));assert.match(html,/Solo consulta/);assert.doesNotMatch(html,/Selecciona tu talla/)
 html=renderToStaticMarkup(React.createElement(ProductCard,{product:{...product,sizes:['M']}}));assert.match(html,/<button[^>]* disabled=""/)
 console.log('PASS: product/size validation, stale admin writes, role gate, order key and size propagation, safe errors, rendered stock options and admin view-only. Mock actions, server-rendered components; no providers or browser.')
})().catch(e=>{console.error(e);process.exitCode=1})
