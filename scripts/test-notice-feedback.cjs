// Exercise the real notice page and bell with isolated responses and no external network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium, devices } = require('playwright')
const { build } = require('esbuild')

const fixture = `
 export const getT=async()=>Object.assign(x=>x,{locale:'es-ES'})
 export const getFamilyViewScope=async()=>null
 export const redirect=()=>{throw Error('Unexpected redirect')}
 export const getPortalViewer=async()=>({user:{id:'qa'},view:null,supabase:{
   from(table){
     const rows=window.mode==='empty'?[]:[{id:'one',message:'Entrenamiento '+window.group,category_name:window.group,created_at:'2026-12-30'}]
     return {select(){return this},eq(){return this},order(){return this},
       single(){return this.maybeSingle()},
       maybeSingle(){return window.mode==='guardian'?{error:{message:'private detail'}}:{data:window.mode==='unlinked'?null:{id:'qa'}}},
       limit(){return window.mode==='error'?{data:null,error:{message:'private detail'}}:{data:rows}}}
   }
 }})
 export async function getUserNotifications(){
    if(window.mode==='error')return {notifications:[],unreadCount:0,error:'private detail'}
    const rows=window.mode==='empty'?[]:['A','B'].map(id=>({id,title:'Aviso '+id,type:'info',is_read:false,message:'QA',created_at:'2026-12-30'}))
    return {notifications:rows,unreadCount:rows.length,error:null}
 }
 export const markNotificationAsRead=async()=>({success:window.save})
 export const markAllNotificationsAsRead=markNotificationAsRead
`
async function test(){
 const {outputFiles}=await build({
   bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
   stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client'
    import Page from './src/app/portal/(authenticated)/comunicados/page'
    import {NotificationBell} from './src/components/ui/notification-bell'
    window.mode='error';window.group='A';window.save=false
    const root=createRoot(document.querySelector('main'))
    window.loadPage=async(mode,group)=>{window.group=group;window.mode=mode;root.render(await Page())}
    window.loadBell=()=>{window.mode='error';root.render(<NotificationBell/>)}
    window.loadPage('error','A')
   `},
   plugins:[{name:'fixture',setup(b){
     b.onResolve({filter:/^(next\/navigation|@\/lib\/(admin-view|i18n\/server)|@\/app\/actions\/notifications)$/},a=>({path:a.path,namespace:'mock'}))
     b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:fixture}))
   }}]
 })
 const css=await require('postcss')([require('@tailwindcss/postcss')()]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:process.cwd()+'/src/app/globals.css'})
 const browser=await chromium.launch()
 try{
  for(const name of ['Pixel 7','Desktop Chrome']){
   const p=await browser.newPage({...devices[name],serviceWorkers:'block'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.setDefaultTimeout(4000)
   await p.route('**/*',r=>r.request().url()==='http://localhost:4215/portal/comunicados'?r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><main style="padding:18px"></main>'}):r.abort())
   await p.goto('http://localhost:4215/portal/comunicados')
   await p.addStyleTag({content:css.css})
   await p.addScriptTag({content:outputFiles[0].text})
   const press=el=>devices[name].hasTouch?el.tap():el.click()
   const text=async()=>p.locator('body').innerText()
   await p.locator('main > *').first().waitFor()
   assert.match(await text(),/No se han podido cargar los comunicados/)
   assert.doesNotMatch(await text(),/No hay comunicados recientes|private detail/)
   assert.equal(await p.getByRole('button',{name:'Volver a intentar'}).evaluate(el=>el.form.action),'http://localhost:4215/portal/comunicados')
   const checkPage=async(mode,label,group='A')=>{
     await p.evaluate(([mode,group])=>window.loadPage(mode,group),[mode,group])
     await p.getByText(label,{exact:false}).first().waitFor()
     assert.doesNotMatch(await text(),/private detail/)
   }
   await checkPage('unlinked','Tu usuario no está asociado')
   await checkPage('guardian','No se han podido cargar')
   await checkPage('empty','No hay comunicados recientes')
   await checkPage('ok','Entrenamiento A')
   await checkPage('ok','Entrenamiento B','B')
   assert.doesNotMatch(await text(),/Entrenamiento A/)
   await p.evaluate(()=>window.loadBell())
   const trigger=p.getByRole('button',{name:'Notificaciones',exact:true})
   await press(trigger)
   await p.getByRole('menu').waitFor()
   const menu=p.getByRole('menu')
   await menu.getByRole('alert').waitFor()
   assert.match(await menu.innerText(),/No se han podido cargar las notificaciones/)
   assert.doesNotMatch(await text(),/No tienes notificaciones|private detail/)
   await p.evaluate(()=>{window.mode='ok'})
   await press(menu.getByText('Volver a intentar'))
   const all=p.getByRole('button',{name:'Marcar leídas'})
   const unread=()=>p.locator('main button').first().innerText()
   await all.waitFor()
   assert.equal(await unread(),'2')
   await press(all)
   await menu.getByRole('alert').waitFor()
   assert.equal(await unread(),'2')
   await press(menu.getByText('Aviso A'))
   await menu.getByRole('alert').waitFor()
   assert.equal(await unread(),'2')
   await p.evaluate(()=>{window.save=true})
   await press(menu.getByText('Aviso A'))
   await p.waitForFunction(()=>document.querySelector('main button').innerText==='1')
   await press(all)
   await all.waitFor({state:'hidden'})
   assert.equal(await unread(),'')
   await p.keyboard.press('Escape')
   await menu.waitFor({state:'hidden'})
   await p.evaluate(()=>{window.mode='empty'})
   await press(trigger)
   await menu.getByText('No tienes notificaciones').waitFor()
   assert.deepEqual(errors,[])
   console.log('PASS',name,'guardian failure, unlinked, empty, A and B fixtures, bell failure, retry, single/all failed and confirmed updates, close and empty')
   await p.close()
  }
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
