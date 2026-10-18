// iPad tap regression (18 Oct 2026: "clicks won't work"). WebKit + iPad (gen 7) descriptor with touch, both
// orientations: taps every primary button and asserts the screen/state really changed. Covers the saved-quest
// home, where every island and the Story adventures card used to be disabled (taps did nothing).
// Run: python3 -m http.server 8124 &   then   tests/run-webkit.sh tests/ipad-taps-check.mjs [baseUrl]
// No network leaves the test: every non-local request (ElevenLabs, Pip proxy) is aborted, Pip is never started.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW = process.env.PW_PATH || '/home/impmaster/.local/share/mise/installs/npm-playwright/1.63.0/node_modules/playwright';
const { webkit, devices } = require(PW);
const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:8124/';

let fails = 0;
const check = (tag, name, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} [${tag}] ${name}${info ? ' ' + info : ''}`); };
const browser = await webkit.launch();

for (const [tag, device] of [['portrait', 'iPad (gen 7)'], ['landscape', 'iPad (gen 7) landscape']]) {
  const ctx = await browser.newContext({ ...devices[device], hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const host = new URL(BASE).host;
  await ctx.route('**/*', (r) => (new URL(r.request().url()).host === host ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/STITCH FALLBACK|Failed to load resource/.test(m.text())) errors.push(m.text()); });

  const screenIs = (cls) => page.waitForSelector(`#app > .screen.${cls}.is-active`, { timeout: 4000 }).then(() => true, () => false);
  // a real finger tap at the element's centre (scrolled into view); fails if something else is on top
  const tap = async (sel) => {
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {}); // fixed, always-animating buttons (Ask Pip) never count as stable
    await page.waitForTimeout(150);
    const box = await el.boundingBox();
    const hit = await el.evaluate((n, p) => { const t = document.elementFromPoint(p.x, p.y); return !!t && (t === n || n.contains(t)); }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    if (!hit) throw new Error(`${sel} is covered at its centre`);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  const step = async (name, sel, verify) => {
    let err = '';
    try { await tap(sel); } catch (e) { err = e.message.split('\n')[0]; }
    check(tag, name, !err && (await verify()), err);
  };
  const quest = () => page.evaluate(() => window.__numbat.store.activeQuest());

  await page.goto(BASE + '?dev');
  await screenIs('first-run');
  await page.fill('.name-input', 'Arisha');
  await step('first run: Let\'s go', '.first-run .btn-green', () => screenIs('home'));
  await step('home: sticker book', '.screen.is-active .topbar button.pill', () => screenIs('stickers'));
  await step('stickers: Back', '.screen.is-active .icon-btn[aria-label="Back"]', () => screenIs('home'));
  await step('home: Story adventures', '.screen.is-active .adventure-card', () => screenIs('chapter-picker'));
  await step('picker: Home', '.screen.is-active .chapter-picker-card > .btn-ghost', () => screenIs('home'));
  await step('home: Sharing island', '.screen.is-active .island.is-hero', () => screenIs('quest'));
  const q1 = await quest();
  check(tag, 'quest saved for sharing', q1?.moduleId === 'sharing');
  await step('quest: Home', '.screen.is-active .icon-btn[aria-label="Home"]', () => screenIs('home'));

  // home with a saved quest: nothing may be disabled, every island must start something
  const disabled = await page.$$eval('#app > .screen.is-active .island, #app > .screen.is-active .adventure-card', (els) => els.filter((e) => e.disabled).length);
  check(tag, 'saved-quest home: islands + adventure card enabled', disabled === 0, `(${disabled} disabled)`);
  await step('saved-quest home: Story adventures', '.screen.is-active .adventure-card', () => screenIs('chapter-picker'));
  await step('picker: Home again', '.screen.is-active .chapter-picker-card > .btn-ghost', () => screenIs('home'));
  await step('saved-quest home: Numbers island starts Numbers', '.screen.is-active .island:nth-child(3)', async () => (await screenIs('quest')) && (await quest())?.moduleId === 'numbers');
  const q2 = await quest();
  await step('quest: Home', '.screen.is-active .icon-btn[aria-label="Home"]', () => screenIs('home'));
  await step('saved-quest home: same island resumes it', '.screen.is-active .island:nth-child(3)', async () => (await screenIs('quest')) && (await quest())?.id === q2.id);
  await step('quest: Home', '.screen.is-active .icon-btn[aria-label="Home"]', () => screenIs('home'));
  await step('home: Resume quest', '.screen.is-active .resume-card .btn-green', async () => (await screenIs('quest')) && (await quest())?.id === q2.id);

  // answer choices inside a quest
  await page.evaluate(() => { const n = window.__numbat; n.startQuest(n.MODULES.find((m) => m.id === 'numbers'), [{ moduleId: 'numbers', skillId: 'numbers.read', level: 1, seed: 7 }]); });
  await screenIs('quest');
  await page.waitForSelector('#app > .screen.is-active .choice', { timeout: 4000 }).catch(() => {});
  const help0 = (await quest())?.helpUsed ?? 0;
  await step('quest: Ask Pip (offline help)', '.ask-pip', async () => { await page.waitForTimeout(400); return ((await quest())?.helpUsed ?? 0) > help0; });
  await step('quest: answer choice', '.screen.is-active .choice', () => page.waitForSelector('.screen.is-active .choice.is-right, .screen.is-active .choice.is-wrong', { timeout: 3000 }).then(() => true, () => false));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__numbat.home());
  await screenIs('home');
  if (!(await quest())) await page.evaluate(() => { const n = window.__numbat; n.startQuest(n.MODULES[0]); n.home(); });
  await screenIs('home');
  await step('home: Start something new', '.screen.is-active .resume-card .btn-ghost', async () => (await screenIs('home')) && !(await quest()));

  // Grown-ups is press-and-hold (1.8 s): hold a touch pointer on it
  const g = await page.locator('.screen.is-active .topbar .btn-ghost').boundingBox();
  await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y).closest('button'); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y })); }, { x: g.x + g.width / 2, y: g.y + g.height / 2 });
  check(tag, 'home: hold Grown-ups opens the gate', await screenIs('parent'));
  await step('gate: Back', '.screen.is-active .icon-btn[aria-label="Back"]', () => screenIs('home'));

  check(tag, 'no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
