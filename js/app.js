// Numbat Maths — app shell. Pip the numbat is the learner's live tutor; the screen is her whiteboard.
// Screens: first run, home, Pip (lesson or camera), practise-on-my-own quests (offline fallback), summary, stickers, grown-ups.
import { h, svg, wait, pick, shuffle, confetti, bounce, shake, toast, holdButton, flipMove, randInt, numberChoices, popCount } from './ui.js';
import { mascot, icons, backdrop, STICKERS, items, friend, moduleArt } from './art.js';
import { sfx, stopEffects, unlockAudio, setSound, preloadSfx } from './audio.js';
import { say, replay, stop as stopSpeech, unlockSpeech, onSpeechState, setMuted, preload as preloadVoice } from './voice.js';
import { makeDraggable, makeDropTarget, clearPicked, installPressFeedback, resetAllDrags } from './drag.js';
import * as store from './store.js';
import * as mem from './memory.js';
import { SETTINGS } from './profile-config.js';
import { parentGate } from './parent.js';
import createBoard from './board.js';
import * as tutor from './tutor.js';
import { workshop, workshopLink, missionBadges } from './missions.js';
import * as camera from './camera.js';
import sharing from './modules/sharing.js';
import groups from './modules/groups.js';
import numbers from './modules/numbers.js';
import addsub from './modules/addsub.js';
import reasoning from './modules/reasoning.js';
import explore from './modules/explore.js';
import { ADVENTURES, getAdventure, buildAdventurePlan } from './adventures.js';
import { makeDemonstration, mountDemonstration } from './demonstrations.js';

export const MODULES = [sharing, groups, numbers, addsub, reasoning, explore];
const TASKS_PER_QUEST = 6;
const PRAISE = ['Yes!', 'Spot on!', 'You got it!', 'Beauty!', 'Nice one!', 'Too easy!', 'That\'s it!'];
const ENCOURAGE = ['Not quite. Have another go!', 'Nearly! Let\'s look again.', 'Hmm, let\'s try that again.', 'Good try. Let\'s check it together.'];
const DEV = new URLSearchParams(location.search).has('dev') || /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

const ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>';
const ICON_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>';

const app = document.getElementById('app');
let current = null;
let askPipBtn = null;
let online = navigator.onLine;

const seededRandom = (seed) => {
  let a = Number(seed) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const freshSeed = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] || 1; };
function withSeed(seed, fn) {
  const random = Math.random;
  Math.random = seededRandom(seed);
  try { return fn(); } finally { Math.random = random; }
}
function stepParts(step) {
  const mod = MODULES.find((m) => m.id === step.moduleId);
  const skill = mod?.skills.find((s) => s.id === step.skillId);
  return { mod, skill };
}
function serialisePlan(plan) {
  return plan.map((step) => {
    if (step.moduleId && step.skillId) return { ...step, seed: Number(step.seed) || freshSeed() };
    const mod = step.mod;
    const skill = step.skill;
    return { moduleId: mod.id, skillId: skill.id, level: store.skill(skill.id).level, seed: freshSeed(), review: !!step.review };
  });
}
function makeSavedTask(step) {
  const { mod, skill } = stepParts(step);
  if (!mod || !skill) throw new Error(`Unknown saved task ${step.moduleId}/${step.skillId}`);
  return { mod, skill, task: withSeed(step.seed, () => mod.makeTask(skill.id, step.level || 1, { seed: step.seed, ...(step.params || {}) })) };
}

/* ---------- screen management ---------- */
function show(el) {
  const prev = current;
  current = el;
  el.classList.add('screen');
  app.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-active')));
  if (prev) {
    prev.classList.remove('is-active'); prev.classList.add('is-leaving');
    setTimeout(() => prev.remove(), 360);
    if (typeof prev._leave === 'function') { try { prev._leave(); } catch {} }
  }
  stopSpeech();
  clearPicked();
  resetAllDrags?.();
  updateAskPip();
  return el;
}

/* ---------- boot ---------- */
export function boot() {
  app.append(h('div', { class: 'backdrop', html: backdrop }));
  app.append(h('canvas', { id: 'fx' }));
  installPressFeedback?.(document);
  setMuted(false);
  setSound(store.getState().profile.sound !== false);
  // first touch anywhere unlocks audio on iOS and warms the sounds
  const warm = () => { unlockAudio(); unlockSpeech(); preloadSfx?.(); preloadVoice?.(); };
  document.addEventListener('pointerdown', warm, { once: true, capture: true });
  document.addEventListener('touchend', warm, { once: true, capture: true });
  addEventListener('online', () => { online = true; document.body.classList.remove('is-offline'); });
  addEventListener('offline', () => { online = false; document.body.classList.add('is-offline'); });
  if (!online) document.body.classList.add('is-offline');
  askPipBtn = makeAskPip();
  app.append(askPipBtn);
  if (store.getName()) mem.setChildName(store.getName());
  if (!store.getName()) show(firstRun());
  else show(home());
}

/* ---------- Ask Pip (always visible) ---------- */
function makeAskPip() {
  const b = h('button', { class: 'ask-pip', 'aria-label': 'Ask Pip for help' },
    h('span', { class: 'face', html: mascot('happy', 'ask-pip-face') }),
    h('span', { class: 'hand', html: icons.hand }),
    h('span', { class: 'label' }, 'Ask Pip'),
  );
  b.addEventListener('click', () => {
    unlockAudio();
    sfx.hint?.();
    b.classList.add('is-waving'); setTimeout(() => b.classList.remove('is-waving'), 900);
    if (current && typeof current._askPip === 'function') current._askPip();
    else startPip('lesson');
  });
  return b;
}
function updateAskPip() {
  if (!askPipBtn) return;
  askPipBtn.classList.toggle('is-live', tutor.isLive());
  askPipBtn.hidden = !!(current && current.matches('.first-run, .videos-screen, .workshop'));
}

/* ---------- first run ---------- */
function firstRun() {
  const input = h('input', { class: 'name-input', type: 'text', placeholder: 'Your name', autocomplete: 'off', autocapitalize: 'words', maxlength: '20', 'aria-label': 'Your first name', value: mem.childName() || '' });
  const go = h('button', { class: 'btn btn-xl btn-green', disabled: !input.value.trim() }, svg(icons.play), 'Let\'s go!');
  input.addEventListener('input', () => { go.disabled = !input.value.trim(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim()) go.click(); });
  go.addEventListener('click', () => {
    unlockAudio(); unlockSpeech();
    store.setName(input.value); mem.setChildName(store.getName());
    sfx.complete?.();
    say(`G'day ${store.getName()}! I'm Pip. Let's do some maths together.`);
    show(home());
  });
  const card = h('div', { class: 'center-card' },
    h('div', { class: 'mascot-wrap', html: mascot('happy', 'mascot is-idle') }),
    h('h1', {}, 'G\'day! I\'m Pip the numbat.'),
    h('p', {}, 'What\'s your name?'),
    input, go,
  );
  const s = h('div', { class: 'first-run' }, card);
  setTimeout(() => { try { input.focus(); } catch {} }, 450);
  return s;
}

/* ---------- home ---------- */
function showVideos() {
  const origin = 'https://watch.deencreations.com';
  let frame, timer;
  const back = h('button', { class: 'pill', onClick: () => {
    if (current !== screen) return;
    const menu = show(home());
    menu.querySelector('.video-link').focus({ preventScroll: true });
  } }, 'Back to maths');
  const panel = h('div', { class: 'video-panel' });
  const screen = h('div', { class: 'videos-screen' },
    h('header', {}, back, h('h1', {}, 'Videos')), panel);

  function removeFrame() {
    clearTimeout(timer);
    window.removeEventListener('message', ready);
    frame?.remove();
    frame = null;
  }
  function failed() {
    if (current !== screen) return;
    removeFrame();
    panel.replaceChildren(
      h('p', { role: 'status' }, navigator.onLine ? 'Can’t reach videos.' : 'Connect to the internet to watch videos.'),
      h('button', { class: 'btn btn-yellow', onClick: load }, 'Try again'));
  }
  function ready(e) {
    if (current !== screen || !frame || e.source !== frame.contentWindow ||
        e.origin !== origin || e.data !== 'numbat-ready') return;
    clearTimeout(timer);
    window.removeEventListener('message', ready);
    panel.querySelector('p')?.remove();
    frame.style.visibility = 'visible';
  }
  function load() {
    if (current !== screen) return;
    removeFrame();
    if (!navigator.onLine) return failed();
    frame = h('iframe', { title: 'Video player', sandbox: 'allow-scripts allow-same-origin',
      allow: 'fullscreen', allowfullscreen: true, referrerpolicy: 'no-referrer',
      src: origin + '/inside', style: { visibility: 'hidden' } });
    window.addEventListener('message', ready);
    timer = setTimeout(failed, 15000);
    panel.replaceChildren(h('p', { role: 'status' }, 'Loading videos…'), frame);
  }
  screen._leave = () => {
    window.removeEventListener('offline', failed);
    removeFrame();
  };
  show(screen);
  window.addEventListener('offline', failed);
  back.focus({ preventScroll: true });
  load();
}

function home() {
  const name = store.getName();
  const st = store.getState();
  const cap = mem.capState();
  const hist = mem.getHistory().filter((s) => s.summary);
  const last = hist[hist.length - 1];
  const savedQuest = store.activeQuest();
  const line = cap.blocked ? `Pip's having a rest now. You can still practise on your own, ${name}.`
    : !online ? `No internet right now, so Pip can't chat. Practise on your own, ${name}!`
    : last ? `Ready for more sharing, ${name}?` : `Tap me and let's do some maths together, ${name}!`;

  let leaving = false;
  const videos = h('button', {
    class: 'pill video-link', 'aria-describedby': 'video-hint', onClick: async () => {
      if (leaving || current !== s) return;
      leaving = true;
      clearTimeout(greeting);
      stopSpeech();
      stopEffects();
      if (camera.isOpen() || tutor.isLive()) {
        try {
          camera.close();
          await tutor.stop('left_screen');
        } catch {
          leaving = false;
          toast('Close Pip and try again.');
          return;
        }
      }
      if (current === s) showVideos();
    },
  }, svg(icons.play), 'Videos');

  const stars = h('div', { class: 'pill' }, svg(icons.star), String(st.stars));
  const book = h('button', { class: 'pill', onClick: () => { sfx.tap?.(); show(stickerBook()); } }, svg(icons.book), `${st.stickers.length} / ${STICKERS.length}`);
  const grown = holdButton(h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': 'Grown-ups: hold to open' }, svg(icons.lock), 'Grown-ups'), () => parentGate({ show, home, say }), 1800);

  const talk = h('button', { class: 'pip-cta pip-cta-talk', disabled: cap.blocked || !online, onClick: () => startPip('lesson') },
    h('span', { class: 'pip-cta-icon', html: ICON_CHAT }), h('span', { class: 'pip-cta-text' }, h('b', {}, 'Talk to Pip'), h('small', {}, cap.blocked ? 'Pip is resting' : 'Share things out together')));
  const cam = h('button', { class: 'pip-cta pip-cta-cam', disabled: cap.blocked || !online, onClick: () => startPip('camera') },
    h('span', { class: 'pip-cta-icon', html: ICON_CAM }), h('span', { class: 'pip-cta-text' }, h('b', {}, 'Show Pip something'), h('small', {}, 'Crackers, toys, anything!')));
  const adventure = h('button', { class: 'adventure-card', onClick: () => showAdventurePicker() },
    h('span', { class: 'adventure-mark' }, String(ADVENTURES.length)),
    h('span', { class: 'adventure-copy' }, h('b', {}, 'Story adventures'), h('small', {}, 'Choose a maths story with Pip')),
    h('span', { class: 'adventure-go', html: icons.play }),
  );

  const islands = MODULES.map((m, i) => {
    const levels = m.skills.map((s) => store.skill(s.id).level);
    const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
    const maxL = Math.max(...m.skills.map((s) => s.maxLevel || 4));
    const seen = m.skills.some((s) => store.skill(s.id).total > 0);
    const dots = h('span', { class: 'levels' }, ...Array.from({ length: maxL }, (_, k) => h('i', { class: k < Math.round(avg) && seen ? 'on' : '' })));
    const el = h('button', { class: `island ${m.id === 'sharing' ? 'is-hero' : ''}`, style: { '--island': `var(--${m.colour})`, '--island-deep': `var(--${m.colour}-deep)`, '--island-soft': `var(--${m.colour}-soft)` }, onClick: () => openIsland(m, savedQuest) },
      h('div', { class: 'island-art', html: m.art }),
      h('div', { class: 'island-body' }, h('h2', {}, m.title), h('div', { class: 'island-meta' }, h('span', {}, m.tagline), dots)),
    );
    el.style.animationDelay = `${i * 60}ms`;
    return el;
  });

  const create = workshopLink(async () => {
    if (leaving || current !== s) return;
    leaving = true;
    clearTimeout(greeting);
    stopSpeech();
    stopEffects();
    try {
      camera.close();
      if (tutor.isLive()) await tutor.stop('left_screen');
    } catch {
      toast('Close Pip and try again.');
      return;
    } finally { leaving = false; }
    if (current !== s) return;
    if (camera.isOpen() || tutor.isLive()) { toast('Close Pip and try again.'); return; }
    const scroll = s.scrollTop;
    const back = () => {
      const next = show(home());
      next.scrollTop = scroll;
      next.querySelector('.workshop-link').focus({ preventScroll: true });
    };
    show(workshop(back, () => show(stickerBook(back))));
  });
  const s = h('div', { class: 'home pip-home', dataset: { scroll: '1' } },
    h('div', { class: 'topbar' }, stars, book,
      h('div', { class: 'video-slot' }, videos),
      h('span', { class: 'video-hint', id: 'video-hint' }, 'Connect to the internet to watch.'),
      h('div', { class: 'spacer' }), grown),
    h('div', { class: 'home-hero' },
      h('button', { class: 'pip-hero-btn', 'aria-label': 'Talk to Pip', html: mascot(cap.blocked ? 'think' : 'happy', 'mascot is-idle'), onClick: () => (cap.blocked || !online ? null : startPip('lesson')) }),
      h('div', { class: 'speech-bubble' }, h('h1', {}, `G'day, ${name}!`), h('p', {}, line)), create,
    ),
    h('div', { class: 'pip-ctas' }, talk, cam),
    savedQuest ? h('div', { class: 'resume-card' },
      h('div', { class: 'resume-copy' }, h('b', {}, savedQuest.mode === 'adventure' || savedQuest.mode === 'story' ? 'Your adventure is waiting!' : 'Your maths quest is waiting!'), h('span', {}, `Question ${Math.min(savedQuest.idx + 1, savedQuest.plan.length)} of ${savedQuest.plan.length}`)),
      h('div', { class: 'resume-actions' },
        h('button', { class: 'btn btn-green', onClick: () => resumeQuest() }, svg(icons.play), savedQuest.mode === 'adventure' || savedQuest.mode === 'story' ? (savedQuest.resumeLabel || 'Resume adventure') : 'Resume quest'),
        h('button', { class: 'btn btn-ghost', onClick: () => { store.clearActiveQuest(); show(home()); } }, 'Start something new'),
      ),
    ) : null,
    adventure,
    h('div', { class: 'practise-label' }, 'Practise on my own'),
    h('div', { class: 'world' }, ...islands),
  );
  // Names stay in the bubble. Use complete recordings that work for every learner.
  const spoken = cap.blocked ? "Pip's having a rest now. You can still practise on your own."
    : !online ? "No internet right now, so Pip can't chat. You can still practise on your own."
    : "Let's do some maths together.";
  s._askPip = () => { if (!cap.blocked && online) startPip('lesson'); else { say(spoken); } };
  const greeting = setTimeout(() => { if (current === s && !leaving && !document.hidden) say(spoken); }, 500);
  s._leave = () => clearTimeout(greeting);
  return s;
}

// Islands stay tappable while a quest is saved (iPad report 18 Oct: disabled islands read as "taps don't work").
// Same practice world as the saved quest: pick it back up. Any other world: start it (it replaces the saved quest).
function openIsland(mod, savedQuest) {
  if (savedQuest && savedQuest.mode === 'standard' && savedQuest.moduleId === mod.id) resumeQuest();
  else startQuest(mod);
}

function showAdventurePicker() {
  const cards = ADVENTURES.map((adventure) => h('article', { class: 'chapter-card' },
    h('div', { class: 'chapter-number' }, String(adventure.stages.length)),
    h('div', { class: 'chapter-copy' }, h('h2', {}, adventure.title), h('p', {}, adventure.intro), h('small', {}, `${adventure.stages.length} stages`)),
    h('button', { class: 'btn btn-sm btn-purple', onClick: () => startAdventureIntro(adventure.id) }, adventure.buttonLabel || 'Start adventure'),
  ));
  const card = h('div', { class: 'center-card chapter-picker-card' },
    h('div', { html: mascot('happy', 'mascot') }),
    h('h1', {}, 'Choose a story adventure'),
    h('p', {}, 'Each story has a few connected maths jobs.'),
    h('div', { class: 'chapter-grid' }, ...cards),
    h('button', { class: 'btn btn-ghost', onClick: () => show(home()) }, svg(icons.home), 'Home'),
  );
  const screen = h('div', { class: 'summary chapter-picker' }, card);
  screen._askPip = () => say('Choose a story adventure.');
  show(screen);
  setTimeout(() => { if (current === screen) say('Choose a story adventure.'); }, 400);
}

function startAdventureIntro(adventureId = 'picnic-party') {
  const adventure = getAdventure(adventureId);
  if (!adventure) { show(home()); return; }
  const card = h('div', { class: 'center-card mission-intro' },
    h('div', { html: mascot('happy', 'mascot') }),
    h('h1', {}, adventure.title),
    h('p', {}, adventure.intro),
    h('ol', { class: 'mission-stages' }, ...adventure.stages.map((stage) => h('li', {}, h('b', {}, stage.title), h('span', {}, stage.intro)))),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-ghost', onClick: () => show(home()) }, svg(icons.home), 'Home'),
      h('button', { class: 'btn btn-green', onClick: () => startAdventure(adventure.id) }, svg(icons.play), 'Start adventure'),
    ),
  );
  const screen = h('div', { class: 'summary adventure-intro' }, card);
  screen._askPip = () => say(adventure.intro);
  show(screen);
  setTimeout(() => { if (current === screen) say(adventure.intro); }, 400);
}

function startAdventure(adventureId = 'picnic-party') {
  const adventure = getAdventure(adventureId);
  const plan = buildAdventurePlan({ adventureId, seed: freshSeed() });
  if (!adventure || !plan?.length) { show(home()); return; }
  const first = MODULES.find((m) => m.id === plan[0].moduleId);
  startQuest(first, plan, { mode: 'adventure', title: adventure.title, adventureId, buttonLabel: adventure.buttonLabel, resumeLabel: adventure.resumeLabel });
}

function startMixedAdventure() {
  const focusIds = new Set(store.getWeeklyFocus()?.selections.flatMap((item) => item.skillIds) || []);
  const plan = MODULES.map((mod, index) => {
    const ordered = mod.skills.slice().sort((a, b) => (store.accuracy(a.id) ?? 1) - (store.accuracy(b.id) ?? 1));
    const skill = ordered.find((item) => focusIds.has(item.id)) || ordered[0];
    return {
      moduleId: mod.id, skillId: skill.id, level: store.skill(skill.id).level, seed: freshSeed(),
      title: mod.title, intro: index ? `Next stop: ${mod.title}.` : `Let's explore ${mod.title} first.`, storyStage: index + 1,
    };
  });
  startQuest(MODULES[0], plan, { mode: 'adventure', title: "Pip's Maths Adventure" });
}

function resumeQuest() {
  const q = store.activeQuest();
  if (!q) { show(home()); return; }
  const mod = MODULES.find((m) => m.id === q.moduleId) || stepParts(q.plan[0]).mod;
  if (!mod || !q.plan.every((p) => stepParts(p).mod && stepParts(p).skill)) { store.clearActiveQuest(); show(home()); return; }
  startQuest(mod, null, { resume: true });
}

/* ---------- Pip: live tutor screen (lesson or camera) ---------- */
async function startPip(mode = 'lesson') {
  unlockAudio(); unlockSpeech();
  sfx.whoosh?.();
  const cap = mem.capState();
  if (cap.blocked) { show(restScreen()); return; }
  const screen = pipScreen(mode);
  show(screen);
  await screen._start();
}

function pipScreen(mode) {
  let currentMode = mode;
  const bubbleText = h('p', {}, 'Waking Pip up...');
  const bubble = h('div', { class: 'speech-bubble' }, bubbleText);
  const mascotWrap = h('div', { class: 'pip-mascot', html: mascot('happy', 'mascot-sm is-idle') });
  const status = h('div', { class: 'pip-status' }, h('i', { class: 'dot' }), h('span', {}, 'Connecting'));
  const micBtn = h('button', { class: 'icon-btn pip-mic', 'aria-label': 'Microphone', html: ICON_MIC });
  const camBtn = h('button', { class: `icon-btn ${mode === 'camera' ? 'is-on' : ''}`, 'aria-label': 'Camera', html: ICON_CAM });
  const endBtn = h('button', { class: 'icon-btn pip-end', 'aria-label': 'Finish', html: ICON_STOP });
  const homeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Home', onClick: async () => { sfx.tap?.(); await endSession('child_asked'); } }, svg(icons.home));
  const boardHost = h('div', { class: 'board-host' });
  const camHost = h('div', { class: 'cam-host', hidden: true });
  const lookBtn = h('button', { class: 'btn btn-xl btn-blue cam-look', onClick: () => lookNow() }, h('span', { html: ICON_CAM, class: 'btn-ico' }), 'Show Pip');
  const camBack = h('button', { class: 'btn btn-ghost', onClick: () => setMode('lesson') }, 'Back to the whiteboard');
  camHost.append(h('div', { class: 'cam-actions' }, lookBtn, camBack));
  const stage = h('div', { class: 'stage pip-stage' }, boardHost, camHost);
  const overlay = h('div', { class: 'pip-overlay' }, h('div', { class: 'pip-overlay-card' }, h('div', { html: mascot('think', 'mascot') }), h('h2', {}, 'Waking Pip up...'), h('p', {}, 'Say hello when she does!')));
  const screen = h('div', { class: 'quest pip-screen', dataset: { mode } },
    h('div', { class: 'topbar' }, homeBtn, status, h('div', { class: 'spacer' }), micBtn, camBtn, endBtn),
    h('div', { class: 'prompt' }, mascotWrap, bubble),
    stage, overlay,
  );

  const board = createBoard(boardHost, { sfx, draggable: makeDraggable, dropTarget: makeDropTarget, flipMove, h, svg, items, friend, mascot, wait });
  tutor.attachBoard(board);
  let muted = false, ended = false, timer = 0;

  const setMood = (m) => { mascotWrap.innerHTML = mascot(m, 'mascot-sm is-idle'); };
  const setStatus = (text, cls) => { status.lastElementChild.textContent = text; status.className = `pip-status ${cls || ''}`; };

  function setMode(m) {
    if (m === currentMode) return;
    currentMode = m;
    screen.dataset.mode = m;
    camBtn.classList.toggle('is-on', m === 'camera');
    if (m === 'camera') openCamera().catch(() => {}); else closeCamera();
  }
  async function openCamera() {
    camHost.hidden = false; boardHost.hidden = true;
    try {
      if (!await camera.open(camHost, { auto: true })) return;
      const view = camHost.querySelector('.cam'); if (view) camHost.prepend(view); // keep actions under the view
      camera.onAutoDescribe((r) => tutor.event('camera-seen', r));
      tutor.event('camera-opened');
      bubbleText.textContent = 'Hold your things up so Pip can see them.';
    } catch (e) {
      camHost.hidden = true; boardHost.hidden = false;
      toast('Pip can\'t use the camera on this iPad right now');
      currentMode = 'lesson'; screen.dataset.mode = 'lesson'; camBtn.classList.remove('is-on');
      throw e;
    }
  }
  function closeCamera() {
    camera.close();
    camHost.hidden = true; boardHost.hidden = false;
    tutor.event('camera-closed');
  }
  async function lookNow() {
    sfx.tap?.();
    lookBtn.disabled = true;
    const r = await camera.describe({ child: store.getName() });
    lookBtn.disabled = false;
    if (r.ok) tutor.event('camera-seen', r); else toast('Pip couldn\'t see that time. Try again.');
  }
  camBtn.addEventListener('click', () => { sfx.tap?.(); setMode(currentMode === 'camera' ? 'lesson' : 'camera'); });
  micBtn.addEventListener('click', () => { sfx.tap?.(); muted = !muted; tutor.setMicMuted(muted); micBtn.classList.toggle('is-muted', muted); micBtn.setAttribute('aria-label', muted ? 'Microphone off' : 'Microphone'); });
  endBtn.addEventListener('click', () => { sfx.tap?.(); endSession('child_asked'); });

  async function endSession(reason) {
    if (ended) return; ended = true;
    clearInterval(timer);
    camera.close();
    await tutor.stop(reason);
    board.destroy?.();
    tutor.attachBoard(null);
    const hist = mem.getHistory();
    const lastS = hist[hist.length - 1];
    if (lastS && lastS.summary && (lastS.seconds || 0) > 60) show(pipSummary(lastS)); else show(home());
  }

  tutor.setUI({
    onStatus: (s) => {
      if (s === 'live') { overlay.classList.add('is-gone'); setStatus(tutor.state().micMode === 'silent' ? 'Pip can talk, but can\'t hear you' : 'Pip is listening', 'is-live'); updateAskPip(); }
      else if (s === 'connecting') setStatus('Connecting', '');
      else if (s === 'off') { setStatus('Finished', ''); updateAskPip(); }
      else if (s === 'failed') setStatus('Could not connect', 'is-bad');
    },
    onMode: (m) => {
      const speaking = m === 'speaking';
      screen.classList.toggle('is-pip-talking', speaking);
      askPipBtn?.classList.toggle('is-talking', speaking);
      setStatus(speaking ? 'Pip is talking' : (tutor.state().micMode === 'silent' ? 'Pip can\'t hear you' : 'Your turn'), speaking ? 'is-talking' : 'is-live');
      setMood(speaking ? 'happy' : 'think');
    },
    onTranscript: ({ role, text }) => { const clean = String(text || '').replace(/\[[a-z][a-z ,'-]{1,24}\]/gi, '').replace(/\s{2,}/g, ' ').trim(); if (role === 'pip' && clean && clean !== 'Hmm...') { bubbleText.textContent = clean; bubble.classList.remove('is-hint', 'is-happy'); } },
    onCamera: async (open) => { if (open) { if (currentMode !== 'camera') { currentMode = 'camera'; screen.dataset.mode = 'camera'; camBtn.classList.add('is-on'); await openCamera(); } } else setMode('lesson'); },
    onEnd: (reason) => { if (!ended) { if (reason === 'daily_cap' || reason === 'time_up') { ended = true; camera.close(); board.destroy?.(); tutor.attachBoard(null); show(restScreen(reason)); } else if (reason === 'quota') { showFallback('Pip needs a new connection right now.'); } else if (reason === 'error' || reason === 'disconnected') { showFallback('Pip lost the connection.'); } } },
    onError: (e) => { if (DEV) console.warn('tutor error', e); },
  });

  function showFallback(why) {
    overlay.classList.remove('is-gone');
    overlay.innerHTML = '';
    overlay.append(h('div', { class: 'pip-overlay-card' },
      h('div', { html: mascot('kind', 'mascot') }),
      h('h2', {}, 'Pip can\'t chat right now'),
      h('p', {}, `${why} You can practise on your own and Pip will talk with her recorded voice.`),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-green', onClick: () => { ended = true; camera.close(); tutor.attachBoard(null); startQuest(sharing); } }, svg(icons.play), 'Practise on my own'),
        h('button', { class: 'btn btn-ghost', onClick: () => { ended = false; overlay.innerHTML = ''; overlay.append(h('div', { class: 'pip-overlay-card' }, h('div', { html: mascot('think', 'mascot') }), h('h2', {}, 'Waking Pip up...'))); screen._start(); } }, 'Try again'),
        h('button', { class: 'btn btn-ghost', onClick: () => { ended = true; show(home()); } }, svg(icons.home), 'Home'),
      ),
    ));
    say('Pip can\'t chat right now. Let\'s practise on our own.');
  }

  screen._start = async () => {
    try {
      if (mode === 'camera' && currentMode === 'camera') { camHost.hidden = false; boardHost.hidden = true; try { await openCamera(); } catch {} }
      await tutor.start({ mode: currentMode });
      timer = setInterval(() => { if (!document.hidden && current === screen) store.addSeconds(5); }, 5000);
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg === 'cap') { ended = true; show(restScreen('daily_cap')); return; }
      showFallback(msg === 'offline' ? 'There is no internet right now.' : 'The connection did not work.');
    }
  };
  screen._askPip = () => {
    if (tutor.isLive()) { tutor.askForHelp(); setMood('think'); }
    else say('Pip is just waking up. One moment.');
  };
  screen._leave = () => { clearInterval(timer); camera.close(); if (!ended) { ended = true; tutor.stop('left_screen'); tutor.attachBoard(null); } };
  return screen;
}

/* ---------- after a Pip session ---------- */
function pipSummary(s) {
  const sum = s.summary;
  const mins = Math.max(1, Math.round((s.seconds || 0) / 60));
  const card = h('div', { class: 'center-card' },
    h('div', { class: 'reward-row' }, h('div', { html: mascot('cheer', 'mascot') })),
    h('h1', {}, 'See you next time!'),
    h('p', {}, `${mins} minute${mins === 1 ? '' : 's'} with Pip. ${sum.what_clicked || ''}`),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-ghost', onClick: () => { sfx.tap?.(); show(home()); } }, svg(icons.home), 'Home'),
      h('button', { class: 'btn btn-green', onClick: () => startPip('lesson') }, svg(icons.play), 'Talk to Pip again'),
    ),
  );
  setTimeout(() => { sfx.celebrate?.(); confetti({ count: 40, spread: 1.2, y: innerHeight * 0.35 }); }, 300);
  const scr = h('div', { class: 'summary' }, card);
  scr._askPip = () => startPip('lesson');
  return scr;
}

function restScreen(reason = 'daily_cap') {
  const cap = mem.capState();
  const line = reason === 'time_up' ? 'That was a big session! Pip is having a little rest now.' : 'Pip has done lots of maths today and is having a rest.';
  const card = h('div', { class: 'center-card' },
    h('div', { html: mascot('think', 'mascot') }),
    h('h1', {}, 'Pip needs a rest'),
    h('p', {}, `${line} ${cap.blocked ? 'She\'ll be back tomorrow.' : 'You can talk to her again in a bit.'} You can still practise on your own.`),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-ghost', onClick: () => { sfx.tap?.(); show(home()); } }, svg(icons.home), 'Home'),
      h('button', { class: 'btn btn-green', onClick: () => startQuest(sharing) }, svg(icons.play), 'Practise on my own'),
    ),
  );
  const scr = h('div', { class: 'summary pip-rest' }, card);
  scr._askPip = () => say(line);
  setTimeout(() => { if (current === scr) say('Pip needs a rest. You can still practise on your own.'); }, 400);
  return scr;
}

/* ---------- quest composition (practise on my own) ---------- */
function buildQuest(mod) {
  const prog = (sk) => { const s = store.skill(sk.id); const max = sk.maxLevel || 4; return max > 1 ? (s.level - 1) / (max - 1) : 1; };
  const mine = mod.skills.slice().sort((a, b) => {
    const pa = prog(a), pb = prog(b);
    if (pa !== pb) return pa - pb;
    return (store.accuracy(a.id) ?? 1) - (store.accuracy(b.id) ?? 1);
  });
  const focusIds = new Set(store.getWeeklyFocus()?.selections.flatMap((item) => item.skillIds) || []);
  const focused = mine.filter((skill) => focusIds.has(skill.id));
  const plan = [];
  if (focused.length) {
    for (let i = 0; i < 4; i++) plan.push({ mod, skill: focused[i % focused.length], focus: true });
    for (let i = 0; i < TASKS_PER_QUEST - 4; i++) plan.push({ mod, skill: mine[i % mine.length] });
  } else {
    for (let i = 0; i < TASKS_PER_QUEST; i++) plan.push({ mod, skill: mine[i % mine.length] });
  }
  const due = store.dueSkills().filter((id) => !mine.slice(0, 2).some((s) => s.id === id));
  if (due.length) {
    const id = due[0];
    const owner = MODULES.find((m) => m.skills.some((s) => s.id === id));
    if (owner) plan.splice(plan.length - 1, 1, { mod: owner, skill: owner.skills.find((s) => s.id === id), review: true });
  }
  return plan;
}

/* ---------- quest runner (offline fallback; recorded voice) ---------- */
function startQuest(mod, forcedPlan, options = {}) {
  unlockAudio(); unlockSpeech();
  sfx.whoosh?.();
  let quest = options.resume ? store.activeQuest() : null;
  if (!quest) {
    const plan = serialisePlan(forcedPlan || buildQuest(mod));
    quest = store.beginQuest({ v: 1, id: `quest-${Date.now()}-${freshSeed()}`, mode: options.mode || 'standard', moduleId: mod.id, title: options.title || mod.title, adventureId: options.adventureId, buttonLabel: options.buttonLabel, resumeLabel: options.resumeLabel, plan, idx: 0, wrongs: 0, helpUsed: 0, helpTaps: 0, result: { stars: 0, correct: 0, firstTry: 0, levelUps: [] } });
  }
  const plan = quest.plan;
  let idx = quest.idx;
  let timer = 0;
  let helpTaps = quest.helpTaps;
  let left = false;
  let activeDemo = null;

  const bubbleText = h('p', {}, '');
  const bubble = h('div', { class: 'speech-bubble' }, bubbleText);
  const mascotWrap = h('div', { html: mascot('happy', 'mascot-sm is-idle') });
  const speaker = h('button', { class: 'icon-btn', 'aria-label': 'Say it again', onClick: () => { sfx.tap?.(); replay(); } }, svg(icons.speaker));
  onSpeechState((on) => speaker.classList.toggle('is-talking', on));
  const progress = h('div', { class: 'progress' }, ...plan.map(() => h('i')));
  const missionStrip = quest.mode === 'adventure' || quest.mode === 'story'
    ? h('div', { class: 'mission-strip' }, h('span', {}, quest.title), h('b', {}, ''))
    : null;
  const stageInner = h('div', { class: 'stage-inner' });
  const stage = h('div', { class: 'stage' }, stageInner);
  const actions = h('div', { class: 'actions' });
  const homeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Home', onClick: () => { clearInterval(timer); sfx.tap?.(); show(home()); } }, svg(icons.home));
  const screen = h('div', { class: 'quest' },
    h('div', { class: 'topbar' }, homeBtn, progress, speaker),
    missionStrip,
    h('div', { class: 'prompt' }, mascotWrap, bubble),
    stage, actions,
  );
  show(screen);
  timer = setInterval(() => { if (!document.hidden && current === screen) store.addSeconds(5); }, 5000);
  screen._leave = () => {
    left = true; clearInterval(timer);
    activeDemo?.controller?.destroy?.();
    activeDemo?.overlay?.remove();
    activeDemo = null;
  };

  const stillHere = () => !left && current === screen && store.activeQuest()?.id === quest.id;
  const setMood = (mood) => { mascotWrap.innerHTML = mascot(mood, 'mascot-sm is-idle'); };
  const setBubble = (text, kind) => {
    bubbleText.textContent = text;
    bubble.classList.remove('is-happy', 'is-hint');
    if (kind) bubble.classList.add(kind);
  };
  const speak = (text, kind) => { if (!stillHere() || activeDemo) return Promise.resolve(); setBubble(text, kind); return say(text); };
  let currentHelp = null; // scripted help for the Ask Pip button while offline

  screen._askPip = async () => {
    if (currentHelp) await currentHelp();
  };

  function finishSavedQuest() {
    if (left || current !== screen || store.activeQuest()?.id !== quest.id) return;
    const done = store.finishActiveQuest();
    if (!done) return;
    const owner = MODULES.find((m) => m.id === done.moduleId) || mod;
    show(summary({ ...done.result, tasks: done.plan.length, mode: done.mode, adventureId: done.adventureId, mod: { ...owner, title: done.title || owner.title } }, done.helpTaps));
  }

  function runTask() {
    if (idx >= plan.length) { clearInterval(timer); finishSavedQuest(); return; }
    const step = plan[idx];
    progress.querySelectorAll('i').forEach((i, k) => { i.classList.toggle('done', k < idx); i.classList.toggle('cur', k === idx); });
    if (missionStrip) missionStrip.lastElementChild.textContent = `Stage ${idx + 1} of ${plan.length} · ${step.title || 'Maths challenge'}`;
    const { mod: stepMod, skill } = stepParts(step);
    if (!stepMod || !skill) { store.clearActiveQuest(); show(home()); return; }
    const level = step.level || store.skill(skill.id).level;
    let task;
    try { task = makeSavedTask(step).task; } catch (e) { console.error(e); store.clearActiveQuest(); show(home()); return; }
    resetAllDrags?.();
    stageInner.innerHTML = ''; actions.innerHTML = '';
    stage.classList.remove('shake');
    setMood('happy');
    let wrongs = quest.wrongs || 0, locked = false, finished = false, cleanup = null, helpUsed = quest.helpUsed || 0;
    let demoBtn = null;
    const offerDemo = () => { if (demoBtn && wrongs >= 2) { demoBtn.classList.add('is-offered'); demoBtn.textContent = 'Show me how?'; } };

    const closeDemo = (demoState) => {
      if (!demoState || activeDemo !== demoState) return;
      demoState.controller?.destroy?.();
      demoState.overlay.remove();
      activeDemo = null;
      screen.classList.remove('is-demo-open');
      stage.inert = false; actions.inert = false;
      if (stillHere()) { locked = false; setBubble(task.say, 'is-hint'); }
    };

    const openDemo = () => {
      if (locked || finished || activeDemo || !stillHere()) return;
      helpUsed++; helpTaps++;
      store.updateActiveQuest({ questId: quest.id, wrongs, helpUsed, helpTaps });
      locked = true; stopSpeech();
      stage.inert = true; actions.inert = true;
      screen.classList.add('is-demo-open');
      const host = h('div', { class: 'demo-host' });
      const overlay = h('div', { class: 'demo-overlay' }, h('div', { class: 'demo-shell' }, host));
      screen.append(overlay);
      const demoState = { overlay, controller: null };
      activeDemo = demoState;
      const demo = { ...makeDemonstration(skill.id, level, { seed: (Number(step.seed) ^ 0xa5a5a5a5) >>> 0 }), title: 'Pip shows you how' };
      const demoHere = () => activeDemo === demoState && stillHere();
      demoState.controller = mountDemonstration(host, demo, {
        stillHere: demoHere,
        say: async (text, { signal } = {}) => {
          if (signal?.aborted || !demoHere()) return;
          setBubble(text, 'is-hint');
          await say(text);
        },
        stopSay: stopSpeech,
        onDone: () => closeDemo(demoState),
        onSkip: () => closeDemo(demoState),
      });
    };

    const api = {
      name: store.getName(),
      level,
      stage: stageInner,
      actions,
      sfx, items, friend, svg, h, wait, pick, shuffle, randInt, numberChoices, flipMove,
      draggable: makeDraggable,
      dropTarget: makeDropTarget,
      say: (t, kind) => speak(t, kind),
      mood: setMood,
      button(label, onClick, cls = 'btn-green', icon = icons.check) {
        const b = h('button', { class: `btn ${cls}`, onClick: () => { if (!locked) { sfx.tap?.(); onClick(b); } } }, icon ? svg(icon) : null, label);
        actions.append(b);
        return b;
      },
      async step(ok, { say: text, hint } = {}) {
        if (!stillHere()) return false;
        if (ok) {
          sfx.correct?.(); setMood('cheer'); bounce(mascotWrap.firstElementChild);
          await speak(text || pick(PRAISE), 'is-happy');
          if (!stillHere()) return false;
          await wait(250);
          setMood('happy');
        } else {
          wrongs++; store.updateActiveQuest({ questId: quest.id, wrongs, helpUsed, helpTaps }); offerDemo(); sfx.wrong?.(); shake(stage); setMood('kind');
          await speak(text || pick(ENCOURAGE), 'is-hint');
          if (!stillHere()) return false;
          await wait(200);
          const hintFn = hint || task.hint;
          if (hintFn) await hintFn.call(task, stageInner, api, wrongs);
        }
        return ok;
      },
      async finish(ok, { say: text } = {}) {
        if (locked || finished || !stillHere()) return;
        locked = true;
        if (ok) {
          finished = true;
          const first = wrongs === 0 && helpUsed === 0;
          const earned = first ? 2 : 1;
          const rec = store.completeQuestStep({ questId: quest.id, index: idx, skillId: skill.id, ok: true, firstTry: first, stars: earned, maxLevel: skill.maxLevel || 4 });
          if (rec.duplicate || rec.invalid) return;
          quest = rec.quest;
          idx = quest.idx;
          sfx.complete?.(); setMood('cheer'); bounce(mascotWrap.firstElementChild);
          stage.classList.add('is-win'); setTimeout(() => stage.classList.remove('is-win'), 1200);
          const r = stage.getBoundingClientRect();
          confetti({ x: r.left + r.width / 2, y: r.top + r.height * 0.4, count: wrongs ? 18 : 36 });
          await speak(text || pick(PRAISE), 'is-happy');
          if (!stillHere()) return;
          if (step.outro) await speak(step.outro, 'is-happy');
          if (!stillHere()) return;
          if (idx >= plan.length && step.adventureOutro) {
            // Saved plans can predate the recordings available in this release.
            const currentStory = getAdventure(quest.adventureId || step.adventureId);
            await speak(currentStory?.outro || step.adventureOutro, 'is-happy');
          }
          if (!stillHere()) return;
          await wait(rec.levelUp ? 300 : 500);
          if (!stillHere()) return;
          if (rec.levelUp) { sfx.sticker?.(); await speak(`Level up! ${skill.name} is getting easier for you.`, 'is-happy'); }
          next();
        } else {
          wrongs++; store.updateActiveQuest({ questId: quest.id, wrongs, helpUsed, helpTaps }); offerDemo(); sfx.wrong?.(); shake(stage); setMood('kind');
          await speak(text || pick(ENCOURAGE), 'is-hint');
          if (!stillHere()) return;
          await wait(150);
          if (wrongs >= 3 && task.reveal) {
            await task.reveal(stageInner, api);
            const rec = store.completeQuestStep({ questId: quest.id, index: idx, skillId: skill.id, ok: false, firstTry: false, stars: 0, maxLevel: skill.maxLevel || 4 });
            if (rec.duplicate || rec.invalid) return;
            quest = rec.quest;
            idx = quest.idx;
            await wait(900);
            finished = true;
            next();
            return;
          }
          if (task.hint) await task.hint(stageInner, api, wrongs);
          locked = false;
          setMood('happy');
        }
      },
      ask({ options, answer, parent = stageInner, onCorrect, finalSay, text = (v) => String(v), sayOption = (v) => String(v), cls = '' }) {
        const group = h('div', { class: 'choices' });
        const setBusy = (on) => group.querySelectorAll('.choice').forEach((choice) => { choice.disabled = on || choice.classList.contains('is-wrong') || choice.classList.contains('is-right'); });
        for (const v of options) {
          const b = h('button', { class: `choice ${cls}`, dataset: { value: String(v) } }, text(v));
          b.addEventListener('click', async () => {
            if (locked || b.classList.contains('is-wrong')) return;
            locked = true;
            setBusy(true);
            sfx.tap?.();
            say(sayOption(v), { interrupt: true });
            if (v === answer) {
              b.classList.add('is-right');
              group.querySelectorAll('.choice').forEach((o) => { if (o !== b) o.classList.add('is-dim'); });
              await wait(550);
              locked = false;
              if (onCorrect) { await api.step(true, { say: onCorrect.say }); onCorrect.then && onCorrect.then(); }
              else api.finish(true, { say: finalSay });
            } else {
              b.classList.add('is-wrong');
              await wait(650);
              locked = false;
              await api.finish(false);
              if (!finished) setBusy(false);
            }
          });
          group.append(b);
        }
        parent.append(group);
        return group;
      },
    };

    // Offline Ask Pip: first tap repeats the question with a kind nudge, later taps run the task's own hint ladder.
    currentHelp = async () => {
      if (locked || !stillHere()) return;
      helpUsed++;
      helpTaps++;
      store.updateActiveQuest({ questId: quest.id, wrongs, helpUsed, helpTaps });
      setMood('kind');
      if (helpUsed === 1 || !task.hint) { await speak(task.say, 'is-hint'); }
      else { locked = true; try { await task.hint.call(task, stageInner, api, Math.min(helpUsed, 3)); } catch {} locked = false; }
      setMood('happy');
    };

    setTimeout(async () => {
      if (!stillHere()) return;
      if (step.intro) { await speak(step.intro); await wait(120); }
      if (!stillHere()) return;
      await speak(step.review ? `Quick look back. ${task.say}` : task.say);
    }, 350);
    try { cleanup = task.mount(stageInner, api) || null; } catch (e) { console.error('task mount failed', e); store.clearActiveQuest(); show(home()); }
    demoBtn = h('button', { class: 'btn btn-sm btn-purple demo-help-button', 'aria-label': 'Show me how', onClick: openDemo }, 'Show me how');
    actions.prepend(demoBtn);
    offerDemo();

    function next() {
      if (typeof cleanup === 'function') { try { cleanup(); } catch {} }
      currentHelp = null;
      if (left || current !== screen || store.activeQuest()?.id !== quest.id) return;
      if (idx >= plan.length) { clearInterval(timer); finishSavedQuest(); }
      else setTimeout(runTask, 200);
    }
  }
  runTask();
}

/* dev hook for tests: mount one task of a skill at a level inside a quest screen */
function mountTask(skillId, level) {
  const mod = MODULES.find((m) => m.skills.some((s) => s.id === skillId));
  const sk = mod.skills.find((s) => s.id === skillId);
  store.skill(skillId).level = level;
  startQuest(mod, [{ mod, skill: sk }]);
}
if (DEV) {
  window.__numbat = { MODULES, mountTask, store, startPip, startQuest, startAdventure, startAdventureIntro, showAdventurePicker, startMixedAdventure, resumeQuest, mem, tutor, show, home: () => show(home()) };
}

/* ---------- summary / done for today ---------- */
function summary(r, helpTaps = 0) {
  const st = store.getState();
  const dayRec = store.day();
  const doneToday = store.dailyDone() && !dayRec.doneShown;
  let newSticker = null;
  if (doneToday || r.levelUps.length) {
    const locked = STICKERS.filter((s) => !st.stickers.includes(s.id));
    if (locked.length) { newSticker = locked[0]; store.earnSticker(newSticker.id); }
    if (doneToday) { dayRec.doneShown = true; store.save(); }
  }
  if (r.tasks) mem.addSession({ mode: 'practice', seconds: 0, helpTaps, summary: { what_she_did: `Practised ${r.mod.title} on her own: ${r.correct} of ${r.tasks} right, ${r.firstTry} first go.`, what_clicked: r.firstTry === r.tasks ? 'Every one first go.' : '', what_was_tricky: r.firstTry < r.tasks / 2 ? `${r.mod.title} needed a few goes.` : '', home_activity: '', misconceptions: [], auto: true }, endedAt: Date.now() });
  const starsRow = h('div', { class: 'stars-row' }, ...Array.from({ length: Math.min(12, r.stars) }, (_, i) => { const s = svg(icons.star); s.style.animationDelay = `${i * 90}ms`; return s; }));
  const title = doneToday ? 'Daily goal reached!' : r.firstTry === r.tasks ? 'Perfect!' : 'Great work!';
  const line = doneToday
    ? `You earned ${r.stars} ${r.stars === 1 ? 'star' : 'stars'}.`
    : `You earned ${r.stars} ${r.stars === 1 ? 'star' : 'stars'}. ${r.firstTry === r.tasks ? 'Every one first go!' : r.levelUps.length ? 'And you moved up a level!' : 'Keep it up!'}`;

  const card = h('div', { class: 'center-card' },
    h('div', { class: 'reward-row' },
      h('div', { html: mascot('cheer', 'mascot') }),
      newSticker ? h('div', {}, h('div', { class: 'sticker-reveal', html: newSticker.svg }), h('p', {}, `New sticker: ${newSticker.name}!`)) : null,
    ),
    h('h1', {}, title),
    starsRow,
    h('p', {}, line),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-ghost', onClick: () => { sfx.tap?.(); show(home()); } }, svg(icons.home), 'Home'),
      r.mode === 'adventure' ? h('button', { class: 'btn btn-purple', onClick: () => showAdventurePicker() }, 'Next chapter') : null,
      h('button', { class: 'btn btn-green', onClick: () => r.mode === 'adventure' ? startMixedAdventure() : doneToday ? showAdventurePicker() : startQuest(r.mod) }, svg(icons.play), r.mode === 'adventure' ? 'Mixed practice' : doneToday ? 'Continue adventure' : 'Play again'),
    ),
  );
  const s = h('div', { class: 'summary' }, card);
  s._askPip = () => say(line);
  setTimeout(() => { sfx.celebrate?.(); confetti({ count: 60, spread: 1.4, y: innerHeight * 0.35 }); }, 300);
  setTimeout(() => { if (current === s) { if (newSticker) sfx.sticker?.(); say(`${title} ${line}${newSticker ? ` You found a new sticker: a ${newSticker.name.toLowerCase()}!` : ''}`); } }, 700);
  return s;
}

/* ---------- sticker book ---------- */
function stickerBook(back = () => show(home())) {
  const st = store.getState();
  const grid = h('div', { class: 'sticker-grid' }, ...STICKERS.map((s) => {
    const got = st.stickers.includes(s.id);
    return h('div', { class: `sticker ${got ? '' : 'is-locked'}`, html: s.svg + `<span>${got ? s.name : '?'}</span>` });
  }));
  const s = h('div', { class: 'stickers' },
    h('div', { class: 'topbar' },
      h('button', { class: 'icon-btn', 'aria-label': 'Back', onClick: () => { sfx.tap?.(); back(); } }, svg(icons.back)),
      h('div', { class: 'pill' }, svg(icons.book), 'My stickers'),
      h('div', { class: 'spacer' }),
    ),
    h('div', { class: 'book-pages', dataset: { scroll: '1' } },
      missionBadges(),
      h('section', {}, h('h2', {}, 'Maths stickers ', st.stickers.length, ' of ', STICKERS.length), grid)),
  );
  const n = st.stickers.length;
  const line = n ? `You have ${n} ${n === 1 ? 'sticker' : 'stickers'}. Finish your maths each day to find more.` : 'Finish your maths for the day to find your first sticker.';
  s._askPip = () => say(line);
  setTimeout(() => { if (current === s) say(line); }, 400);
  return s;
}
