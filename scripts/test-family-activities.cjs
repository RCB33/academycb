// Exercise the actual page and both player switchers against in-memory rows.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { chromium, devices } = require('playwright')
const children = [
  { id: 'a', full_name: 'Futbolista A' },
  { id: 'b', full_name: 'Futbolista B' },
]
const weeks = ['1', '2', '3'].map((id, i) => ({
  id,
  dates: [['2026-12-24', '2026-12-31', '2027-01-07'][i]],
  label: ['Diciembre A', 'Diciembre B', '4, 5 y 7 de enero'][i],
  price: 89,
}))
const campus = {
  id: 'camp',
  name: 'Campus de prueba',
  start_date: '2026-12-22',
  end_date: '2027-01-07',
  public_program: { weeks, pack_price: 197 },
}
const tables = {
  academy_memberships: [
    { id: 'm', child_id: 'b', status: 'active', plan: { name: 'Academia B' } },
  ],
  academy_group_assignments: [
    {
      child_id: 'b',
      membership_id: 'm',
      team: { name: 'Benjamín', schedule: 'Martes' },
    },
  ],
  campus_enrollments: [{ id: 'e', child_id: 'a', status: 'confirmed', campus }],
  event_registrations: [
    {
      id: 'event',
      user_id: 'family',
      child_id: 'b',
      status: 'requested',
      quoted_amount: 100,
      approved_amount: null,
      details: {},
    },
  ],
  enrollment_requests: [
    {
      id: 'sent',
      submitted_by: 'family',
      linked_child_id: 'a',
      child_name: 'Futbolista A',
      activity_name: campus.name,
      status: 'enrolled',
      service: 'campus',
      campus_details: { weeks: ['3'], program_snapshot: campus.public_program },
    },
    {
      id: 'pending',
      submitted_by: 'family',
      linked_child_id: 'b',
      child_name: 'Futbolista B',
      activity_name: 'Pendiente B',
      status: 'new',
      service: 'campus',
    },
    {
      id: 'forbidden',
      submitted_by: 'other',
      child_name: 'Unrelated',
      activity_name: 'Unrelated',
      status: 'new',
    },
  ],
}
const db = {
  from(table) {
    let data = tables[table]
    return {
      select() {
        return this
      },
      order() {
        return this
      },
      in(key, ids) {
        data = data.filter((r) => ids.includes(r[key]))
        return this
      },
      eq(key, value) {
        data = data.filter((r) => r[key] === value)
        return this
      },
      async range(f, t) {
        return { data: data.slice(f, t + 1), error: null }
      },
    }
  },
}
let path = '/portal/actividades'
const t = Object.assign((x) => x, { locale: 'es-ES' })
const mocks = {
  'next/link': ({ children, href, ...rest }) =>
    React.createElement('a', { href, ...rest }, children),
  'next/navigation': {
    redirect: (url) => {
      throw Error('redirect ' + url)
    },
    useRouter: () => ({
      push: (url) => {
        path = url
      },
    }),
    usePathname: () => path,
  },
  '@/lib/i18n/client': { useT: () => t },
  '@/lib/i18n/server': { getT: async () => t },
  '@/lib/family-context': {
    getFamilyContext: async () => ({ children, userId: 'family' }),
  },
  '@/lib/supabase/server': { createClient: async () => db },
  '@/lib/supabase/admin': { createAdminClient: () => db },
  '@/lib/offering-server': { getCampusOffers: async () => [campus] },
  '@/components/activity-payment-summary': {
    ActivityPaymentSummary: () => null,
  },
  'server-only': {},
}
function load(file) {
  const m = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  new Function('module', 'exports', 'require', code)(
    m,
    m.exports,
    (n) =>
      mocks[n] ??
      (n.startsWith('@/') ? load('src/' + n.slice(2) + '.ts') : require(n)),
  )
  return m.exports
}
const { PortalPlayerSwitcher } = load(
  'src/components/portal/player-switcher.tsx',
)
const activities = load(
  'src/app/portal/(authenticated)/actividades/page.tsx',
).default
const switcher = (variant) =>
  PortalPlayerSwitcher({ players: children, variant })
;(async () => {
  const { mock } = require('node:test')
  mock.timers.enable({
    apis: ['Date'],
    now: Date.parse('2027-01-02T09:00:00Z'),
  })
  const pages = {}
  for (const child of [undefined, 'a', 'b']) {
    const content = await activities({
      searchParams: Promise.resolve({ child }),
    })
    pages[child || 'all'] = renderToStaticMarkup(content)
    assert.doesNotMatch(pages[child || 'all'], /Unrelated|197 €|Diciembre A/)
  }
  await assert.rejects(
    activities({ searchParams: Promise.resolve({ child: 'other' }) }),
    /redirect \/portal\/actividades/,
  )
  mock.timers.reset()
  for (const variant of ['mobile', 'sidebar']) {
    path = '/portal/dashboard'
    const selector = switcher(variant)
    assert.ok(selector)
    path = '/portal/actividades'
    const duplicate = switcher(variant)
    if (duplicate) {
      duplicate.props.children[1].props.children[0].props.onChange({
        target: { value: 'b' },
      })
      console.log(variant, 'extra selector sends child B to', path)
    }
    assert.equal(
      Boolean(duplicate),
      false,
      'Use only the in-page activities filter',
    )
  }
  const browser = await chromium.launch()
  try {
    for (const device of ['iPhone SE', 'Desktop Chrome']) {
      const page = await browser.newPage({
        ...devices[device],
        serviceWorkers: 'block',
      })
      page.setDefaultTimeout(4000)
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url())
        if (
          url.origin !== 'http://localhost:4215' ||
          url.pathname !== '/portal/actividades'
        )
          return r.abort()
        return r.fulfill({
          contentType: 'text/html; charset=UTF-8',
          body:
            '<meta name="viewport" content="width=device-width, initial-scale=1">' +
            pages[url.searchParams.get('child') || 'all'],
        })
      })
      await page.goto('http://localhost:4215/portal/actividades')
      const choose = async (i) => {
        const tab = page.locator('nav a').nth(i)
        await (devices[device].hasTouch ? tab.tap() : tab.click())
        await page.waitForURL(
          (u) => u.searchParams.get('child') === [null, 'a', 'b'][i],
        )
      }
      const cards = page.locator(
        'section[aria-labelledby="subscriptions-heading"] article',
      )
      assert.equal(await cards.count(), 3)
      await choose(1)
      assert.equal(await cards.count(), 1)
      assert.match(await cards.innerText(), /Campus de prueba/)
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /Pendiente B|Academia B/,
      )
      assert.match(
        await page.locator('#campus-disponibles a').getAttribute('href'),
        /child=a/,
      )
      await choose(2)
      assert.equal(await cards.count(), 2)
      assert.match(await page.locator('body').innerText(), /Pendiente B/)
      assert.match(await page.locator('body').innerText(), /Benjamín · Martes/)
      assert.match(
        await page.locator('#campus-disponibles a').getAttribute('href'),
        /child=b/,
      )
      await choose(0)
      assert.equal(await cards.count(), 3)
      await page.getByText('Ver campus disponibles').click()
      await page.waitForURL('**#campus-disponibles')
      assert.match(
        await page.locator('#campus-disponibles').innerText(),
        /4, 5 y 7 de enero/,
      )
      console.log(
        'PASS',
        device,
        'siblings, pending vs accepted, schedule, offers, selected campus child and family reset',
      )
      await page.close()
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err.message.slice(0, 350))
  process.exitCode = 1
})
