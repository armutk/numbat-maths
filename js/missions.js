import { openStudio } from './draw.js';
import { musicMenu, openGame } from './piano.js';
import { h, svg } from './ui.js';
import { dot, icons, items, mascot } from './art.js';
import { requestCamera } from './camera.js';
import { missionIds, readMissions, writeMission } from './store.js';

const cards = {
  art: {
    title: 'Make a tiny town',
    kit: 'Paper and crayons',
    colour: 'orange',
    badge: 'Art',
    pictures: [icons.home, icons.home, icons.home, items.car()],
    steps: [
      'Draw a winding road.',
      'Give it three different houses.',
      'Draw a park and a path that visits each door.',
    ],
    question: 'Which door is closest to the park?',
  },
  build: {
    title: 'Fold a paper bridge',
    kit: 'Paper, two thin books and a spare sheet',
    colour: 'blue',
    badge: 'Build',
    pictures: [items.block(), items.block(), icons.book, items.ball()],
    steps: [
      'Lay the books flat a hand apart.',
      'Span them with paper.',
      'Add three little scrunched paper balls.',
      'Fold the bridge like a fan and try again.',
    ],
    question: 'Which bridge held more?',
  },
  find: {
    title: 'Find a rainbow',
    kit: 'Paper and crayons',
    colour: 'green',
    badge: 'Find',
    pictures: [items.strawberry(), items.banana(), items.apple(), items.flower()],
    steps: [
      'Stay in the room. Spot four colours without moving anything.',
      'Draw one thing for each.',
      'Sort your pictures from light to dark.',
    ],
    question: 'Which colour was hardest to find?',
  },
  beat: {
    title: 'Make a beat map',
    kit: 'Paper and a pencil',
    colour: 'pink',
    badge: 'Beat',
    pictures: [dot('#ff7ea8'), dot('#4d9eeb'), dot('#ffd23f'), icons.hand],
    steps: [
      'Draw four spaces.',
      'Use a dot for a clap and a line for a rest.',
      'Try it twice.',
      'Change one space and teach someone your beat.',
    ],
    question: 'Which beat would you play again?',
  },
};
const art = (id) =>
  h('div', { class: 'workshop-art ' + id, 'aria-hidden': 'true', html: cards[id].pictures.join('') });
const pip = () => h('div', { class: 'workshop-pip', html: mascot('happy', 'mascot') });
export function workshopLink(onClick) {
  const active = readMissions()?.active;
  return h(
    'button',
    { class: 'workshop-link', onClick },
    h('span', {
      class: 'workshop-crayons',
      'aria-hidden': 'true',
      html: ['#FF8C42', '#3FB984', '#4D9EEB'].map((c) => items.crayon(c)).join(''),
    }),
    h(
      'span',
      {},
      h('b', {}, active ? 'Keep making' : 'Pip’s workshop'),
      h('small', {}, active ? cards[active].title : 'Make, play, draw'),
    ),
    svg(icons.play),
  );
}
export function missionBadges() {
  const saved = readMissions();
  return h(
    'section',
    {},
    h('h2', {}, 'Mission badges ', saved ? saved.earned.length + ' of 4' : 'unavailable'),
    h(
      'div',
      { class: 'sticker-grid mission-badges' },
      ...missionIds.map((id) => {
        const got = saved?.earned.includes(id);
        return h(
          'div',
          { class: got ? 'sticker' : 'sticker is-locked' },
          art(id),
          h('span', {}, got ? cards[id].badge : '?'),
        );
      }),
    ),
  );
}

export function workshop(home, book) {
  const screen = h('div', { class: 'workshop', dataset: { scroll: '1' } });
  let saved = readMissions();
  let current = saved?.active;
  let selected = current || 'art';
  let visitOnly = false;
  let left = false;
  let release = () => {};
  const card = () => cards[selected];
  function button(label, action, primary = false, icon = null) {
    return h(
      'button',
      {
        class: 'btn ' + (primary ? 'btn-yellow' : 'btn-ghost'),
        onClick: (event) => {
          if (!left && screen.contains(event.currentTarget)) action();
        },
      },
      icon ? svg(icon) : null,
      label,
    );
  }
  const actions = (...buttons) => h('div', { class: 'workshop-actions' }, ...buttons);
  function page(title, back, content, label = 'Back', onHome = home) {
    release();
    release = () => {};
    const heading = h('h1', { tabindex: '-1' }, title);
    screen.replaceChildren(
      h(
        'div',
        { class: 'workshop-head' },
        back ? button(label, back, false, icons.back) : null,
        heading,
        button('Home', onHome, false, icons.home),
      ),
      content,
    );
    screen.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }
  const panel = (...parts) => h('div', { class: 'workshop-panel' }, ...parts);
  const steps = () => h('ol', {}, ...card().steps.map((step) => h('li', {}, step)));
  const warning = () => visitOnly ? h('p', { role: 'alert' }, 'This mission is only here for this visit.') : null;
  function hub(focus = '') {
    const project = h(
      'div',
      { class: 'workshop-panel hub-project' },
      art(current || 'art'),
      h('small', {}, current ? (visitOnly ? 'This visit only' : 'Saved mission') : 'Missions'),
      h('h2', {}, current ? cards[current].title : 'Pick a mission'),
      current
        ? button(
          'Keep making',
          () => {
            selected = current;
            away();
          },
          true,
          icons.play,
        )
        : null,
      button(current ? 'All missions' : 'Missions', choose, !current, icons.book),
    );
    const menu = musicMenu((game) => {
      if (left || !screen.contains(menu)) return;
      const body = h('div', { class: 'instrument' });
      page(game, () => hub(game), body, 'Workshop');
      release = openGame(game, body, screen.querySelector('.workshop-head'));
    });
    const draw = h(
      'button',
      {
        class: 'draw-entry',
        'aria-label': 'Draw with Pip',
        onClick: () => {
          if (left || !screen.contains(draw)) return;
          const body = h('div', { class: 'studio' });
          const back = () => hub('draw');
          page('Free draw', () => studio.leave(back), body, 'Workshop', () => studio.leave(home));
          const studio = openStudio(body, screen.querySelector('.workshop-head'));
          release = studio.release;
        },
      },
      h('span', {
        class: 'workshop-crayons',
        html: ['#FF8C42', '#3FB984', '#4D9EEB'].map((c) => items.crayon(c)).join(''),
      }),
      h('span', {}, 'Draw with Pip', h('small', {}, 'Free draw or trace a picture')),
      svg(icons.play),
    );
    page('Pip’s workshop', null, h('div', { class: 'music-hub' }, project, menu, draw));
    if (focus === 'draw') draw.focus({ preventScroll: true });
    else if (focus) menu.querySelector('[data-game="' + focus + '"]').focus({ preventScroll: true });
  }
  function choose() {
    const options = h('div', { class: 'workshop-choices' });
    const sheet = h('section', { class: 'workshop-sheet', 'aria-live': 'polite' });
    function select(id) {
      selected = id;
      for (const choice of options.children) choice.setAttribute('aria-pressed', String(choice.dataset.id === id));
      const c = card();
      sheet.style.setProperty('--trim', 'var(--' + c.colour + ')');
      sheet.style.setProperty('--tint', 'var(--' + c.colour + '-soft)');
      sheet.replaceChildren(
        h('small', {}, 'About 20 minutes each. Take your time.'),
        h('h2', {}, c.title),
        h('p', {}, c.kit),
        steps(),
        actions(pip(), button(current === id ? 'Keep making' : 'Start', begin, true, icons.play)),
      );
    }
    for (const id of missionIds) {
      const c = cards[id];
      options.append(
        h(
          'button',
          {
            dataset: { id },
            style: { '--tint': 'var(--' + c.colour + '-soft)' },
            onClick: () => select(id),
          },
          art(id),
          h('span', {}, h('b', {}, c.title), h('small', {}, c.kit)),
        ),
      );
    }
    select(selected);
    page('Missions', () => hub(), h('div', { class: 'workshop-spread' }, options, sheet), 'Workshop');
  }
  function begin() {
    if (current === selected) return away();
    if (!current) return start();
    page(
      'Switch missions?',
      choose,
      panel(
        art(selected),
        h('h2', {}, card().title),
        h('p', {}, 'This will replace “' + cards[current].title + '”. Your badges will stay.'),
        actions(button('Cancel', choose), button('Switch', start, true)),
      ),
    );
  }
  function changed() {
    saved = readMissions();
    current = saved?.active;
    visitOnly = false;
    selected = current || 'art';
    page(
      'Your missions changed',
      null,
      panel(pip(), h('p', {}, 'Open the latest choices to keep going.'), button('See missions', choose, true)),
    );
  }
  function start() {
    const result = writeMission(selected, 'start', saved?.active);
    if (result === 'stale') return changed();
    visitOnly = result !== 'saved';
    if (!visitOnly) saved = readMissions();
    current = selected;
    away();
  }
  function away() {
    page(
      'Keep making',
      () => hub(),
      h(
        'div',
        { class: 'workshop-panel workshop-away' },
        pip(),
        h('h2', {}, 'Put your iPad down.'),
        warning() || h('p', {}, 'Your mission is saved. Come back when you’re ready.'),
        h('h3', {}, card().title),
        steps(),
        actions(button('All missions', choose), button('I’m back', returned, true)),
      ),
      'Workshop',
    );
  }
  const skip = () => button('Finish without a photo', finish);
  function returned() {
    page(
      'Welcome back!',
      away,
      panel(
        art(selected),
        h('h2', {}, card().question),
        h('h3', {}, card().title),
        warning(),
        h(
          'p',
          {},
          'Show just your work. Keep faces and the room out of the picture. It stays on this iPad until you leave this view.',
        ),
        actions(button('Show Pip', camera, true), skip()),
      ),
    );
  }
  function finish() {
    if (current !== selected) return;
    release();
    const result = writeMission(current, 'finish', saved?.active);
    if (result === 'stale') return changed();
    if (result === 'failed') {
      page(
        'Badge not saved',
        null,
        panel(pip(), h('p', {}, 'I couldn’t save your badge on this iPad.'), button('Try again', finish, true)),
      );
      return;
    }
    const replay = saved?.earned.includes(current);
    current = null;
    page(
      'Mission complete',
      null,
      panel(
        pip(),
        art(selected),
        h('h2', {}, card().title),
        h('p', {}, card().badge + (replay ? ' badge already in your book!' : ' badge earned!')),
        actions(button('Sticker Book', book, true, icons.book), button('Back to maths', home)),
      ),
    );
  }

  let attempt = 0;
  function interrupted() {
    if (!left) returned();
  }
  function watch() {
    const hide = () => {
      if (document.hidden) interrupted();
    };
    document.addEventListener('visibilitychange', hide);
    globalThis.addEventListener('pagehide', interrupted);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      globalThis.removeEventListener('pagehide', interrupted);
    };
  }
  function unavailable() {
    page(
      'Show Pip',
      returned,
      panel(
        pip(),
        h('h2', {}, 'The camera isn’t ready.'),
        h('p', {}, 'You can still get your badge.'),
        actions(button('Try again', camera, true), skip()),
      ),
    );
  }
  async function camera() {
    if (document.hidden) return;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const snap = button('Snap', capture, true);
    snap.disabled = true;
    const hint = h('p', {}, 'Waiting for the camera…');
    page('Show Pip', returned, panel(hint, video, actions(snap, skip())));
    const token = ++attempt;
    const unwatch = watch();
    const timeout = setTimeout(unavailable, 15000);
    let stream;
    function stopWaiting() {
      video.removeEventListener('loadeddata', firstFrame);
      video.removeEventListener('resize', firstFrame);
    }
    function firstFrame() {
      if (token !== attempt || !video.videoWidth || !video.videoHeight || video.readyState < 2) return;
      stopWaiting();
      clearTimeout(timeout);
      hint.textContent = 'Just your work. Keep faces out of the picture.';
      snap.disabled = false;
    }
    release = () => {
      attempt++;
      unwatch();
      stopWaiting();
      clearTimeout(timeout);
      for (const track of stream?.getTracks() || []) {
        track.removeEventListener('ended', unavailable);
        track.stop();
      }
      video.srcObject = null;
    };
    try {
      stream = await requestCamera();
      if (token !== attempt) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      for (const track of stream.getTracks()) track.addEventListener('ended', unavailable);
      video.srcObject = stream;
      await video.play();
      if (token !== attempt) return;
      video.addEventListener('loadeddata', firstFrame);
      video.addEventListener('resize', firstFrame);
      firstFrame();
    } catch {
      if (token === attempt) unavailable();
    }
    function capture() {
      if (token !== attempt || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return unavailable();
      }
      const photo = document.createElement('canvas');
      const scale = Math.min(1, 640 / video.videoWidth, 960 / video.videoHeight);
      photo.width = Math.round(video.videoWidth * scale);
      photo.height = Math.round(video.videoHeight * scale);
      try {
        photo.getContext('2d').drawImage(video, 0, 0, photo.width, photo.height);
      } catch {
        photo.width = photo.height = 0;
        return unavailable();
      }
      page(
        'Your picture',
        returned,
        panel(
          h('p', {}, card().question),
          photo,
          actions(button('Retake', camera), button('Finish', finish, true), skip()),
        ),
      );
      const forget = watch();
      release = () => {
        forget();
        photo.width = photo.height = 0;
      };
    }
  }
  screen._leave = () => {
    left = true;
    release();
  };
  if (current) away();
  else hub();
  return screen;
}
