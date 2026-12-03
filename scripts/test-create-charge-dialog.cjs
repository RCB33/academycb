const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
function load(file,mocks={}){const m={exports:{}};new Function('module','exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(m,m.exports,n=>mocks[n]||require(n));return m.exports}
const helper=load('src/lib/manual-charge-months.ts')
assert.deepEqual(helper.selectedChargeMonths('2026-12',[]),['2026-12'])
assert.deepEqual(helper.selectedChargeMonths('2026-12',['2027-01','2026-12']),['2026-12','2027-01'])
assert.deepEqual(helper.selectedChargeMonths('',[]),[])
assert.deepEqual(helper.selectedChargeMonths('2026-13',[]),[])
let state=[],cursor=0,calls=[],saved=0
const {CreateChargeDialog}=load('src/components/admin/create-charge-dialog.tsx',{
 'react':{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return [state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value}]}},
 '@/lib/manual-charge-months':helper,'@/lib/payment-concepts':{PAYMENT_CONCEPTS:{monthly:'Mensualidad',kit:'Equipación'}},
 '@/app/actions/manual-charges':{createManualCharges:async value=>{calls.push(value);return {success:true}}},
 '@/components/ui/button':{Button:'button'},'@/components/ui/input':{Input:'input'},
 '@/components/ui/dialog':{Dialog:'dialog',DialogContent:'section',DialogTitle:'h1',DialogDescription:'p'},
 'sonner':{toast:{success(){},error(message){throw Error(message)}}},
})
function render(){cursor=0;return CreateChargeDialog({childId:'qa-player',onSaved(){saved++}})}
function all(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(all);return [node,...all(node.props?.children)]}
function find(tree,predicate){const value=all(tree).find(predicate);assert.ok(value,'Control missing');return value}
const button=(tree,label)=>find(tree,n=>n.type==='button'&&n.props.children===label)
const month=tree=>find(tree,n=>n.type==='input'&&n.props.type==='month')
const submit=tree=>find(tree,n=>n.type==='button'&&n.props.type==='submit')
;(async()=>{
 let tree=render();button(tree,'Crear cuota / concepto').props.onClick();tree=render();assert.equal(submit(tree).props.disabled,true)
 month(tree).props.onChange({target:{value:'2026-12'}});tree=render();assert.equal(submit(tree).props.disabled,false,'Selecting December alone enables creation')
 const original=global.FormData
 try{
  global.FormData=class{constructor(values){this.values=values}get(key){return this.values[key]??null}}
  await find(tree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:{gross:'75',discount:'0',day:'5',description:'Diciembre',promotion:''}})
 }finally{global.FormData=original}
 assert.equal(calls.length,1);assert.deepEqual(calls[0].lines,[{concept:'monthly',month:'2026-12',gross:75,discount:0,due:'2026-12-05',description:'Diciembre · 2026-12',promotion:''}]);assert.equal(saved,1)
 tree=render();button(tree,'Crear cuota / concepto').props.onClick();tree=render();assert.equal(month(tree).props.value,'');assert.equal(submit(tree).props.disabled,true)
 month(tree).props.onChange({target:{value:'2026-12'}});tree=render();button(tree,'Añadir otro mes').props.onClick();tree=render();assert.equal(month(tree).props.value,'');assert.equal(submit(tree).props.disabled,false)
 month(tree).props.onChange({target:{value:'2027-01'}});tree=render();assert.ok(all(tree).some(n=>n.type==='p'&&String(n.props.children).includes('2026-12 · 2027-01')))
 console.log('PASS: December enables submit without Add month, correct charge payload, optional extra months, deduplication and reset. Mock action only; no payments created.')
})().catch(error=>{console.error(error);process.exitCode=1})
