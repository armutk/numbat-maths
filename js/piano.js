import { h, svg } from './ui.js';
import { icons, items, mascot } from './art.js';
import { audioContext, buses, soundOn, unlockAudio } from './audio.js';
import { songs } from './songs.js';

const paints = ['#ffb196', '#ffce83', '#ffe47c', '#9ee9b7', '#8fe2dd', '#a4d6ff', '#c7b7fa', '#ffadc9'];
const names = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B', 'C'];
const pictures = [
  'apple',
  'banana',
  'flower',
  'grape',
  'fish',
  'car',
  'cookie',
  'teddy',
  'strawberry',
  'dinosaur',
  'sock',
  'shell',
  'ball',
];
const naturals = [0, 2, 4, 5, 7, 9, 11, 12];
const art = (html) => h('span', { 'aria-hidden': 'true', html });
const action = (text, onClick, primary = false) =>
  h('button', { class: 'btn ' + (primary ? 'btn-yellow' : 'btn-ghost'), onClick }, text);

export function musicMenu(select) {
  const tiny = h(
    'span',
    { class: 'little-piano', 'aria-hidden': 'true' },
    paints.map((c) => h('i', { style: { background: c } })),
  );
  const choice = (game, icon) => h('button', { dataset: { game }, onClick: () => select(game) }, icon, game);
  return h(
    'div',
    { class: 'workshop-panel music-menu' },
    h('h2', {}, 'Mini Piano & Rhythm Lab'),
    choice('Free Play', tiny),
    h(
      'div',
      { class: 'music-picks' },
      choice('Copy Pip', art(icons.speaker)),
      choice('Songs', art(items.star())),
      choice('Rhythm', art(items.ball())),
    ),
  );
}

// Each voice owns an envelope and a hard stop, even if the browser loses the release gesture.
export function voice(ctx, output, note, when, length) {
  const gain = ctx.createGain();
  gain.connect(output);
  const end = when + length;
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(.18, when + .009);
  gain.gain.exponentialRampToValueAtTime(.0001, end);
  let src;
  if (note === 'clap') {
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .18), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1450;
    src.connect(filter);
    filter.connect(gain);
  } else {
    src = ctx.createOscillator();
    if (note === 'boom') {
      src.frequency.setValueAtTime(155, when);
      src.frequency.exponentialRampToValueAtTime(53, when + .13);
    } else src.frequency.value = 440 * 2 ** ((note - 9) / 12);
    src.connect(gain);
  }
  src.start(when);
  src.stop(end);
  return {
    src,
    release: () => {
      const t = Math.max(ctx.currentTime, when + .035);
      if (t >= end) return;
      if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(t);
      else {
        const level = .18 * (.0001 / .18) ** ((t - when - .009) / (length - .009));
        gain.gain.cancelScheduledValues(t);
        gain.gain.exponentialRampToValueAtTime(level, t);
      }
      gain.gain.setTargetAtTime(0, t, .008);
      src.stop(t + .04);
    },
  };
}

function surface(drums) {
  const board = h('div', {
    class: drums ? 'music-pads' : 'picture-piano',
    role: 'group',
    'aria-label': drums ? 'Rhythm pads' : 'Piano keyboard',
  });
  if (drums) {
    for (const [id, label, pic] of [['clap', 'Clap', icons.hand], ['boom', 'Boom', items.ball()]]) {
      board.append(h('button', { class: 'music-pad', dataset: { note: id } }, art(pic), label));
    }
    return board;
  }
  for (const bank of [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9, 10, 11, 12]]) {
    const group = h('div', { class: 'music-bank' });
    let white = 0;
    for (const n of bank) {
      const slot = naturals.indexOf(n);
      const name = n === 0 ? 'Low C' : n === 12 ? 'High C' : names[n].replace('♭', ' flat');
      const key = h(
        'button',
        {
          class: slot < 0 ? 'black-key' : 'white-key',
          dataset: { note: String(n) },
          'aria-label': name + ', ' + pictures[n],
        },
        art(items[pictures[n]]()),
        h('b', {}, names[n]),
        h('i', { 'aria-hidden': 'true', html: icons.hand }),
      );
      if (slot < 0) key.style.left = 100 * white / (bank.length === 5 ? 3 : 5) + '%';
      else {
        white++;
        key.style.setProperty('--paint', paints[slot]);
      }
      group.append(key);
    }
    board.append(group);
  }
  return board;
}

export function openGame(game, body, header) {
  const copy = game === 'Copy Pip', drums = game === 'Rhythm', learn = game === 'Songs';
  const board = surface(drums);
  const keys = new Map();
  for (const el of board.querySelectorAll('button')) {
    keys.set(drums ? el.dataset.note : Number(el.dataset.note), el);
  }
  const title = h('b'), hint = h('small'), steps = h('div', { class: 'music-steps', 'aria-hidden': 'true' });
  const controls = h('div', { class: 'music-actions' });
  const coach = h(
    'div',
    { class: 'music-coach' },
    art(mascot('happy', 'mascot')),
    h('div', { class: 'music-talk', role: 'status', 'aria-atomic': 'true' }, title, hint),
    steps,
    controls,
  );
  const sound = action('', toggle);
  header.classList.add('music-head');
  header.lastElementChild.before(sound);
  const events = new AbortController();
  const opts = { signal: events.signal };
  const held = new Map(), voices = new Set();
  let muted = false, blocked = false, disposed = false, slow = false;
  let mode = 'ready', song = null, round = 2, index = 0, pattern = [], cue = null;
  let unlisten = () => {};
  let attempt = 0, frame = 0, waiting = false, ctx = null, output = null;
  let deadline;
  const audible = () => soundOn() && !muted && !blocked;
  const current = () => !disposed && body.isConnected && !document.hidden;
  const beat = () => slow ? .84 : .54;
  const clearCue = () => {
    cue?.classList.remove('cue-key');
    cue = null;
  };
  function light(note) {
    clearCue();
    cue = keys.get(note);
    cue?.classList.add('cue-key');
  }
  function soundLabel() {
    sound.disabled = !soundOn();
    sound.textContent = !soundOn() ? 'Sound off' : blocked ? 'Retry' : muted ? 'Muted' : 'Sound';
    sound.classList.toggle('quiet', !audible());
    if (!blocked && soundOn()) sound.prepend(svg(icons.speaker));
  }
  function silence(v) {
    v.src.onended = null;
    v.src.disconnect();
    try {
      v.src.stop();
    } catch (err) {
      // Some engines reject a second stop after the voice has ended.
      if (err.name !== 'InvalidStateError') throw err;
    }
    voices.delete(v);
  }
  function cancel() {
    unlisten();
    attempt++;
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    waiting = false;
    clearCue();
    for (const k of keys.values()) k.classList.remove('playing-key');
    held.clear();
    output?.disconnect();
    output = null;
    for (const v of voices) silence(v);
  }
  function stop() {
    cancel();
    mode = learn && song ? 'turn' : 'ready';
    index = 0;
    render();
  }
  function interrupt() {
    if (disposed) return;
    if (mode === 'demo' || waiting || held.size || voices.size) blocked = soundOn() && !muted;
    stop();
  }
  function contextChanged() {
    if (!current()) return;
    if (!waiting && ctx.state !== 'running') interrupt();
  }
  function toggle() {
    if (!current() || !soundOn()) return;
    if (blocked) {
      blocked = false;
      stop();
      enable(() => render());
      return;
    }
    muted = !muted;
    stop();
  }
  // unlockAudio returns before resume settles on iOS. Only the latest gesture may start a demo.
  function enable(ready) {
    if (!current() || !audible() || waiting) return;
    if (!ctx || ctx.state !== 'running') {
      unlockAudio();
      const shared = audioContext();
      if (ctx !== shared) {
        ctx?.removeEventListener('statechange', contextChanged);
        ctx = shared;
        ctx?.addEventListener('statechange', contextChanged, opts);
      }
    }
    if (!ctx || ctx.state === 'closed') {
      blocked = true;
      stop();
      return;
    }
    if (ctx.state === 'running') {
      ready();
      return;
    }
    waiting = true;
    const ticket = attempt;
    const done = () => {
      if (ticket !== attempt || !waiting) return;
      unlisten();
      waiting = false;
      clearTimeout(deadline);
      if (!current() || !audible()) return;
      if (ctx.state === 'running') ready();
      else {
        blocked = true;
        stop();
      }
    };
    const check = () => {
      if (ctx.state === 'running') done();
    };
    ctx.addEventListener('statechange', check, opts);
    unlisten = () => ctx.removeEventListener('statechange', check);
    deadline = globalThis.setTimeout(done, 1500);
    check();
  }
  function play(note, when, duration) {
    if (!output) {
      output = ctx.createGain();
      output.connect(buses.sfx);
    }
    if (voices.size >= 4) {
      const oldest = voices.values().next().value;
      silence(oldest);
    }
    const v = voice(ctx, output, note, when, duration);
    voices.add(v);
    v.src.onended = () => {
      voices.delete(v);
      v.src.disconnect();
    };
    return v;
  }
  function newPhrase() {
    pattern = drums
      ? ['clap', 'boom', 'clap', 'clap']
      : Array.from({ length: round }, () => [0, 2, 4, 7, 9][Math.floor(Math.random() * 5)]);
  }
  function demo() {
    if (!current() || !pattern.length || copy && !audible()) return;
    cancel();
    mode = 'demo';
    index = 0;
    render();
    const ticket = attempt;
    const run = () => {
      const live = audible();
      const clock = () => live ? ctx.currentTime : performance.now() / 1000;
      let next = clock() + .045, onset = next, scheduled = 0;
      const update = () => {
        if (ticket !== attempt || disposed) return;
        if (!current() || live && (!audible() || ctx.state !== 'running')) {
          interrupt();
          return;
        }
        const now = clock();
        if (scheduled < pattern.length && next <= now + .09) {
          const n = pattern[scheduled], duration = beat() * (song ? song.notes[scheduled][1] : 1);
          // Never compress missed beats into a burst when a frame stalls.
          onset = Math.max(now, next);
          if (live) play(n, onset, duration * .92);
          next = onset + duration;
          scheduled++;
        }
        // Separate repeated flashes before the following sound is scheduled.
        if (scheduled > 0 && now >= onset && index < scheduled) {
          index = scheduled;
          light(pattern[index - 1]);
          progress();
        }
        if (now > next - .14 || now < onset) clearCue();
        if (scheduled === pattern.length && now >= next) {
          clearCue();
          index = 0;
          mode = 'turn';
          render();
          return;
        }
        frame = requestAnimationFrame(update);
      };
      update();
    };
    if (audible()) enable(run);
    else run();
  }
  function progress() {
    if (learn || !pattern.length) return;
    steps.replaceChildren(...pattern.map((_, i) => h('i', { class: i < index ? 'filled' : '' })));
  }
  function render() {
    if (disposed) return;
    soundLabel();
    clearCue();
    if (learn && !song) return;
    const visual = !audible();
    const hearing = mode === 'demo', done = mode === 'done';
    const speak = (a, b) => {
      title.textContent = a;
      hint.textContent = b;
    };
    const buttons = [];
    const add = (label, fn, main = false) =>
      buttons.push(action(label, (e) => {
        if (current() && controls.contains(e.currentTarget)) fn();
      }, main));
    progress();
    if (learn) add('Songs', list);
    if (copy && visual) {
      speak(
        !soundOn() ? 'Sound is off in Grown-ups.' : blocked ? 'Sound paused' : 'Turn sound on to listen',
        !soundOn()
          ? 'You can still play the picture keys.'
          : blocked
          ? 'Tap Retry, then hear Pip again.'
          : 'Tap Muted, then hear Pip again.',
      );
    } else if (done) {
      speak(
        drums ? 'Nice tapping!' : copy ? 'You copied Pip!' : 'You played it!',
        learn ? song.title : 'Try another turn.',
      );
      if (copy) {
        add('Next', () => {
          round = Math.min(4, round + 1);
          newPhrase();
          demo();
        }, true);
      }
      add('Again', () => {
        if (learn) stop();
        else demo();
      }, !copy);
    } else if (hearing) {
      speak(
        visual ? 'Watch Pip' : 'Listen to Pip',
        drums ? 'Watch the pads light up.' : 'Watch the keys light up.',
      );
      add('Stop', stop, true);
    } else if (copy || drums || learn) {
      if (mode === 'turn') {
        if (copy) speak('Your turn!', 'Play the notes you heard.');
        if (drums) speak('Your turn!', 'Tap the glowing pad.');
        if (learn) {
          const n = pattern[index];
          speak(
            song.title,
            'Tap ' + names[n] + ' · ' + pictures[n] + ' (' + (index + 1) + ' of ' + pattern.length + ')',
          );
        }
        if (!copy) light(pattern[index]);
      } else {
        speak(
          drums ? 'Copy my beat' : 'Copy Pip’s tune',
          drums ? 'Try the pads or follow Pip.' : 'Listen first, then play it back.',
        );
      }
      add(
        visual
          ? (drums ? 'See the beat' : 'Watch')
          : mode === 'ready'
          ? (drums ? 'Hear the beat' : 'Hear Pip')
          : 'Hear again',
        demo,
        true,
      );
      if (!drums) {
        add(slow ? 'Usual speed' : 'Slower', () => {
          slow = !slow;
          demo();
        });
      }
    } else {
      speak(
        visual ? 'Play with lights!' : 'Tap any key!',
        !soundOn()
          ? 'Sound is off in Grown-ups.'
          : blocked
          ? 'Tap Retry to try sound again.'
          : 'Try two together.',
      );
    }
    controls.replaceChildren(...buttons);
  }
  function list() {
    cancel();
    song = null;
    pattern = [];
    mode = 'ready';
    index = 0;
    header.querySelector('h1').textContent = 'Songs';
    const options = songs.map((s, i) =>
      h(
        'button',
        {
          class: 'music-song',
          onClick: () => {
            if (!current()) return;
            song = s;
            pattern = s.notes.map((pair) => pair[0]);
            mode = 'turn';
            header.querySelector('h1').textContent = 'Play along';
            body.replaceChildren(board, coach);
            render();
            header.querySelector('h1').focus();
          },
        },
        art([items.star(), items.muffin(), items.shell()][i]),
        s.title,
        svg(icons.play),
      )
    );
    body.replaceChildren(
      h(
        'div',
        { class: 'workshop-panel song-menu' },
        h('h2', {}, 'Choose a song'),
        h('p', {}, 'Follow the glowing key.'),
        options,
      ),
    );
    header.querySelector('h1').focus();
    soundLabel();
  }
  function press(id, note) {
    if (!current() || mode === 'demo' || held.has(id) || [...held.values()].some((v) => v.note === note)) return;
    keys.get(note).classList.add('playing-key');
    held.set(id, { note });
    if (audible()) {
      enable(() => {
        for (const v of held.values()) if (!v.playing) v.playing = play(v.note, ctx.currentTime, drums ? .28 : .9);
      });
    }
    if (mode !== 'turn' || copy && !audible()) return;
    if (note !== pattern[index]) {
      if (copy) index = 0;
      hint.textContent = copy
        ? 'Try again from the start.'
        : drums
        ? 'Try the glowing pad.'
        : 'Try the glowing key.';
      progress();
      return;
    }
    index++;
    if (index === pattern.length) mode = 'done';
    render();
  }
  function lift(id) {
    const heldKey = held.get(id);
    if (!heldKey) return;
    keys.get(heldKey.note).classList.remove('playing-key');
    if (!drums) heldKey.playing?.release();
    held.delete(id);
  }
  for (const [note, key] of keys) {
    key.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !current()) return;
      try {
        key.setPointerCapture(e.pointerId);
      } catch (error) {
        // WebKit can cancel the contact before capture. Never leave a key held.
        if (error.name === 'NotFoundError') return;
        throw error;
      }
      press(e.pointerId, note);
    }, opts);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      key.addEventListener(name, (e) => lift(e.pointerId), opts);
    }
    key.addEventListener('keydown', (e) => {
      if (!['Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      if (!e.repeat) press(e.code, note);
    }, opts);
    key.addEventListener('keyup', (e) => lift(e.code), opts);
    key.addEventListener('blur', () => {
      lift('Enter');
      lift('Space');
    }, opts);
    key.addEventListener('click', (e) => {
      if (e.detail === 0) {
        press('assist', note);
        lift('assist');
      }
    }, opts);
  }
  function leaveView() {
    if (!disposed) stop();
  }
  globalThis.addEventListener('blur', leaveView, opts);
  globalThis.addEventListener('pagehide', leaveView, opts);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leaveView();
  }, opts);
  if (copy || drums) newPhrase();
  if (learn) list();
  else {
    body.append(board, coach);
    render();
  }
  return () => {
    disposed = true;
    cancel();
    events.abort();
  };
}
