const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const sharp = require('sharp')
const wallPhotos = { exports: {} }
new Function('exports', ts.transpileModule(fs.readFileSync('src/lib/wall-photos.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText)(wallPhotos.exports)
const actor = crypto.randomUUID()
const posts = new Map()
const files = new Map()
let permitted = true
let rejectInsert = false
const supabase = {
  storage: {
    from(bucket) {
      assert.equal(bucket, 'community-wall')
      return {
        async upload(path, image, options) {
          assert.equal(options.upsert, false)
          assert.equal(files.has(path), false)
          files.set(path, image)
          return { error: null }
        },
        async remove(paths) {
          for (const path of paths) files.delete(path)
          return { error: null }
        },
      }
    },
  },
  from(table) {
    assert.equal(table, 'community_posts')
    const filters = {}
    let removing = false
    return {
      async insert(post) {
        if (rejectInsert) return { error: { message: 'Rejected' } }
        posts.set(post.id, post)
        return { error: null }
      },
      select() { return this },
      delete() { removing = true; return this },
      eq(key, value) { filters[key] = value; return this },
      in(key, values) { filters[key] = values; return this },
      is(key, value) { filters[key] = value; return this },
      async maybeSingle() {
        const post = posts.get(filters.id)
        if (!post || !Object.entries(filters).every(([key, value]) => Array.isArray(value) ? value.includes(post[key]) : post[key] === value)) return { data: null }
        if (removing) posts.delete(post.id)
        return { data: post }
      },
    }
  },
}
const source = fs.readFileSync('src/app/actions/campus-wall.ts', 'utf8')
const moduleUnderTest = { exports: {} }
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
} }).outputText
new Function('module','exports','require',code)(moduleUnderTest, moduleUnderTest.exports, name => {
  if (name === '@/lib/wall-photos') return wallPhotos.exports
  if (name === 'next/cache') return { revalidatePath() {} }
  if (name === '@/lib/worker-access') return { async requireTeamWallAccess() {
    if (!permitted) throw Error('denied')
    return { supabase, user: { id: actor } }
  }}
  return require(name)
})
const { publishCampusPhoto, removeCampusPhoto } = moduleUnderTest.exports
async function run() {
  const form = new FormData()
  const id = crypto.randomUUID()
  form.set('id', id)
  form.set('title','Campus QA')
  form.set('description','Prueba')
  form.set('author_user_id',crypto.randomUUID())
  const image = await sharp({create:{width:2000,height:500,channels:3,background:'blue'}}).jpeg().withMetadata().toBuffer()
  form.set('photo',new File([image],'test.jpg',{type:'image/jpeg'}))
  assert.ok((await publishCampusPhoto(form)).error)
  form.set('authorized','yes')
  assert.ok((await publishCampusPhoto(form)).success)
  assert.ok((await publishCampusPhoto(form)).success)
  assert.equal(posts.size,1)
  assert.equal(posts.get(id).author_user_id,actor)
  assert.equal(posts.get(id).visibility,'community')
  const metadata = await sharp(files.get(`${actor}/campus/${id}.webp`)).metadata()
  assert.equal(metadata.width,1600)
  assert.equal(metadata.exif,undefined)
  const other = crypto.randomUUID()
  posts.set(other,{...posts.get(id),id:other,author_user_id:crypto.randomUUID(),media_path:`${actor}/campus/${other}.webp`})
  assert.ok((await removeCampusPhoto(other)).error)
  assert.equal(posts.size,2)
  assert.ok((await removeCampusPhoto(id)).success)
  assert.equal(files.size,0)
  assert.ok(posts.has(other))
  rejectInsert = true
  assert.ok((await publishCampusPhoto(form)).error)
  assert.equal(files.size,0)
  form.set('photo',new File(['fake'],'fake.jpg',{type:'image/jpeg'}))
  assert.ok((await publishCampusPhoto(form)).error)
  permitted = false
  await assert.rejects(() => publishCampusPhoto(form), /denied/)
  await assert.rejects(() => removeCampusPhoto(other), /denied/)
  console.log('PASS Campus photo upload, validation, author, retry, cleanup, removal, revoked permissions')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
