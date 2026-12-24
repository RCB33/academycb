// Local only. Uses ffmpeg to build tiny, synthetic movies and an in-memory Storage mock.
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const ts = require('typescript')
const uid = crypto.randomUUID()
const objects = new Map(), posts = new Map()
let role = 'campus', reject = false
const db = {
  auth: { getUser: async () => ({ data: { user: { id: uid } } }) },
  storage: { from(name) {
    assert.equal(name, 'community-wall')
    return {
      async upload(path, file, opts) {
        assert.equal(opts.upsert, false)
        if (objects.has(path)) return { error: { statusCode: '409' } }
        objects.set(path, new Blob([file], { type: opts.contentType }))
        return {}
      },
      async download(path) { return { data: objects.get(path) } },
      async remove(paths) { paths.forEach(p => objects.delete(p)); return {} },
    }
  } },
  from(name) {
    assert.equal(name, 'community_posts')
    const fields = {}
    return {
      select() { return this }, eq(k,v) { fields[k] = v; return this },
      async maybeSingle() {
        const post = posts.get(fields.id)
        return { data: post && Object.keys(fields).every(k => fields[k] === post[k]) ? post : null }
      },
      async insert(post) {
        if (reject || posts.has(post.id)) return { error: 'failed' }
        posts.set(post.id, post)
        return {}
      },
    }
  },
}
function actor(expected) {
  if (role !== expected) throw Error('denied')
  return { supabase: db, user: { id: uid } }
}
const mocks = {
  'next/cache': { revalidatePath() {} },
  '@/lib/auth': { requireAdmin: () => actor('admin') },
  '@/lib/worker-access': { requireTeamWallAccess: () => actor('campus') },
  '@/lib/supabase/client': { createClient: () => db },
}
function load(path) {
  const out = {}
  const code = ts.transpileModule(fs.readFileSync('src/' + path + '.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  new Function('exports','require',code)(out, name => mocks[name] || require(name))
  return out
}
mocks['@/lib/wall-video'] = load('lib/wall-video')
mocks['@/app/actions/wall-video'] = load('app/actions/wall-video')
const { publishWallVideo } = mocks['@/app/actions/wall-video']
mocks['./prepare-wall-video'] = load('components/portal/prepare-wall-video')
const { uploadWallVideo } = load('components/portal/upload-wall-video')
async function run() {
  const form = new FormData()
  form.set('body','QA video')
  form.set('author_user_id',crypto.randomUUID())
  const files = {}
  for (const [ext, type] of Object.entries(mocks['@/lib/wall-video'].videoMime)) {
    const bytes = execFileSync('ffmpeg', ['-loglevel','error','-f','lavfi','-i','color=blue:s=64x64:d=0.25',
      ...(ext === 'webm' ? ['-c:v','libvpx-vp9'] : ['-c:v','libx264','-movflags','frag_keyframe+empty_moov']), '-f',ext,'pipe:1'])
    files[ext] = new File([bytes], 'video.'+ext, {type})
  }
  for (role of ['campus','admin']) {
    form.set('source',role)
    for (const [ext,file] of Object.entries(files)) {
      const id = crypto.randomUUID()
      const selection = {id,files:[file]}
      form.delete('authorized')
      assert.equal((await uploadWallVideo(form, selection)).success,false)
      assert.equal((await publishWallVideo(form)).success,false)
      form.set('authorized','yes')
      assert.ok((await uploadWallVideo(form,selection)).success)
      assert.ok((await uploadWallVideo(form,selection)).success)
      assert.equal(posts.size,1)
      const post = posts.get(id)
      assert.equal(post.media_path, uid+(role === 'campus' ? '/campus/' : '/')+id+'.'+ext)
      assert.equal(post.author_user_id,uid)
      assert.equal(post.video_authorized,true)
      assert.equal(post.media_type,'video')
      assert.equal(post.visibility,'community')
      assert.equal(objects.size,1)
      objects.clear(); posts.clear()
    }
  }
  const id = crypto.randomUUID()
  for (const bad of [[files.mp4,files.mov],[new File(['no'],'fake.mp4',{type:'video/mp4'})],
    [new File([new Uint8Array(20971521)],'large.mp4',{type:'video/mp4'})]]) {
    assert.equal((await uploadWallVideo(form,{id,files:bad})).success,false)
    assert.equal(objects.size,0)
  }
  // No giant allocations. The browser test exercises the actual encoder.
  const source = size => ({size, type:'video/quicktime', name:'original.mov'})
  const max = 300 * 1024 * 1024
  let conversions = 0
  mocks['./compress-wall-video'] = {compressWallVideo: async (file, progress) => {
    conversions++
    assert.ok(file.size > 20 * 1024 * 1024 && file.size <= max)
    progress(50)
    return files.mp4
  }}
  assert.equal((await uploadWallVideo(form,{id,files:[source(max+1)]})).success,false)
  assert.equal(conversions,0)
  const small = source(20 * 1024 * 1024)
  assert.equal(await mocks['./prepare-wall-video'].prepareWallVideo(small),small)
  const events = []
  assert.ok((await uploadWallVideo(form,{id,files:[source(max)]},n=>events.push(n))).success)
  assert.equal(conversions,1)
  assert.deepEqual(events,[0,50,null])
  assert.equal(posts.get(id).media_path,uid+'/'+id+'.mp4')
  assert.equal(objects.get(uid+'/'+id+'.mp4').size,files.mp4.size)
  objects.clear(); posts.clear()
  reject = true
  assert.equal((await uploadWallVideo(form,{id,files:[files.mp4]})).success,false)
  assert.equal(objects.size,0)
  role = 'revoked'
  await assert.rejects(() => publishWallVideo(form), /denied/)
  form.set('source','campus')
  await assert.rejects(() => publishWallVideo(form), /denied/)
  console.log('PASS team and admin MP4/MOV/WebM, confirmation, role, owner, retry, size, mixed/invalid files and failure cleanup')
}
run().catch(e=>{ console.error(e); process.exitCode = 1 })
