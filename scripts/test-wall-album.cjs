const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const sharp = require('sharp')

const actor = crypto.randomUUID()
const child = crypto.randomUUID()
const objects = new Map()
const posts = new Map()
let role = 'family'
let consent = true
let failUpload = 0
let failInsert = false
const db = {
  storage: { from(bucket) {
    assert.equal(bucket,'community-wall')
    return {
      async upload(path, image) {
        if (objects.size + 1 === failUpload || objects.has(path)) return {error:'failed'}
        objects.set(path,image)
        return {}
      },
      async remove(paths) { paths.forEach(path => objects.delete(path)); return {} },
      async createSignedUrls(paths) {
        return {data:paths.map(path=>({path,signedUrl:'mock/'+path})).reverse()}
      },
    }
  }},
  from(table) {
    const filters = {}
    let deleting = false
    return {
      select() { return this }, order() { return this }, limit() { return this },
      delete() { deleting=true;return this },
      in(key, values) { filters[key] = values; return this },
      is(key,value) { filters[key]=value;return this },
      eq(key,value) { filters[key]=value;return this },
      async insert(post) {
        if (failInsert || posts.has(post.id)) return {error:'rejected'}
        posts.set(post.id,post)
        return {}
      },
      async maybeSingle() {
        if (table==='guardians') return {data:{id:actor}}
        if (table==='child_guardians') return {data:filters.child_id===child ? {child_id:child} : null}
        if (table==='signatures') return {data:{consent_options:{portal_internal:consent}}}
        assert.equal(table,'community_posts')
        const post=posts.get(filters.id)
        if (!post || !Object.entries(filters).every(([key,value])=>Array.isArray(value) ? value.includes(post[key]) : post[key]===value)) return {data:null}
        if (deleting) posts.delete(post.id)
        return {data:post}
      },
    }
  },
}
function access(expected) {
  if (role!==expected) throw Error('denied')
  return {supabase:db,user:{id:actor}}
}
function load(path) {
  const result={exports:{}}
  const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }}).outputText
  new Function('module','exports','require',code)(result,result.exports,name=>{
    if (name==='server-only') return {}
    if (name==='@/lib/wall-photos') return load('src/lib/wall-photos.ts')
    if (name==='next/cache') return {revalidatePath(){}}
    if (name==='@/lib/auth') return {requireUser:()=>access('family'),requireAdmin:()=>access('admin')}
    if (name==='@/lib/worker-access') return {requireTeamWallAccess:()=>access('campus')}
    return require(name)
  })
  return result.exports
}
async function run() {
  const {publishWallAlbum}=load('src/app/actions/wall-album.ts')
  const {deleteCommunityPost,deleteOwnCommunityPost}=load('src/app/actions/community-wall.ts')
  const {removeCampusPhoto}=load('src/app/actions/campus-wall.ts')
  const {signWallMedia}=load('src/lib/wall-media-server.ts')
  const form=new FormData()
  form.set('body','Fotos QA')
  form.set('authorized','yes')
  form.set('visibility','private')
  form.set('child_id',child)
  form.set('source','family')
  form.set('id',crypto.randomUUID())
  for(const background of ['red','green','blue']){
    const bytes=await sharp({create:{width:64,height:64,channels:3,background}}).jpeg().toBuffer()
    form.append('photo',new File([bytes],background+'.jpg',{type:'image/jpeg'}))
  }
  consent=false
  assert.equal((await publishWallAlbum(form)).success,false)
  consent=true
  form.set('child_id',crypto.randomUUID())
  assert.equal((await publishWallAlbum(form)).success,false)
  form.set('child_id',child)
  failUpload=2
  assert.equal((await publishWallAlbum(form)).success,false)
  failUpload=0
  assert.equal(objects.size,0)
  failInsert=true
  assert.equal((await publishWallAlbum(form)).success,false)
  assert.equal(objects.size,0)
  failInsert=false
  form.set('source','campus')
  await assert.rejects(()=>publishWallAlbum(form),/denied/)
  for(const [source,remove] of [['family',deleteOwnCommunityPost],['admin',deleteCommunityPost],['campus',removeCampusPhoto]]) {
    role=source
    const id=crypto.randomUUID()
    form.set('source',source)
    form.set('id',id)
    assert.ok((await publishWallAlbum(form)).success)
    assert.ok((await publishWallAlbum(form)).success)
    assert.equal(posts.size,1)
    assert.equal(objects.size,3)
    const post=posts.get(id)
    assert.equal(post.photo_count,3)
    assert.equal(post.visibility,source==='family'?'private':'community')
    assert.equal(post.child_id,source==='family'?child:null)
    const signed=await signWallMedia(db,[post])
    assert.deepEqual(signed(post),[...objects.keys()].map(path=>'mock/'+path))
    assert.ok((await remove(id)).success)
    assert.equal(posts.size,0)
    assert.equal(objects.size,0)
  }
  console.log('PASS album: family, admin, Campus, consent, ownership, atomic failure, retry, ordered signing, deletion')
}
run().catch(error=>{console.error(error);process.exitCode=1})
