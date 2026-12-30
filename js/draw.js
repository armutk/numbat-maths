import { h, svg } from './ui.js';
import { items, mascot, STICKERS } from './art.js';
import { lessons } from './drawing-steps.js';

const paints = [
  ['Red', 'apple', '#e74448'],
  ['Orange', 'fish', '#f37625'],
  ['Yellow', 'banana', '#ffc51d'],
  ['Green', 'ball', '#209762'],
  ['Blue', 'sock', '#378eeb'],
  ['Purple', 'grape', '#8b60dc'],
];
const stamps = ['Flower', 'Star', 'Fish', 'Teddy', 'Shell', 'Car'];
const award = 'Koala';
const W = 1024, H = 768, inset = 84;
const widths = [8, 19, 36];

function diagram(paths, dots = false) {
  const lines = paths.map(([, d], i) => '<path d="' + d + '" stroke="' + (dots ? '#514b73' : paints[i][2]) + '"/>')
    .join('');
  return svg(
    '<svg aria-hidden="true" viewBox="0 0 1024 768" fill="none" stroke-width="' + (dots ? 16 : 29) +
      '" stroke-linecap="round" stroke-linejoin="round" ' + (dots ? 'stroke-dasharray="0.1 36"' : '') + '>' +
      lines + '</svg>',
    dots ? 'trace-guide' : 'step-art',
  );
}
function paint(ctx, mark) {
  if (mark.clear) {
    ctx.clearRect(0, 0, W, H);
    return;
  }
  if (mark.image) {
    ctx.drawImage(mark.image, mark.x - inset, mark.y - inset, inset * 2, inset * 2);
    return;
  }
  ctx.strokeStyle = mark.colour;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = mark.width;
  ctx.beginPath();
  for (const [x, y, move] of mark.points) {
    if (move) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + .001, y);
    } else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export function openStudio(root, header) {
  const history = [], images = new Map(), pending = new Set();
  let lesson = '',
    step = 0,
    hidden = false,
    colour = 0,
    size = 1,
    stamping = false,
    stamp = stamps[0],
    earned = false,
    placing = false;
  let owner = null, line = null, broken = false, disposed = false, preview = '', revision = 0;
  const title = header.querySelector('h1');
  const paper = h('canvas', {
    width: W,
    height: H,
    tabindex: 0,
    'aria-label': 'Drawing paper. Arrows move. Space draws or stamps. Escape stops.',
  });
  const ctx = paper.getContext('2d');
  const cursor = h('i', { class: 'brush-cursor', hidden: true });
  let kx = W / 2, ky = H / 2;
  const guide = h('div', { class: 'draw-guide' });
  const sheet = h('div', { class: 'draw-sheet' }, guide, paper, cursor);
  const tray = h('div', { class: 'draw-tray' }),
    coach = h('div', { class: 'draw-coach' }),
    steps = h('div', { class: 'draw-steps' });
  const note = h('small', { role: 'status' }),
    dialog = h('dialog', { class: 'draw-dialog', 'aria-labelledby': 'draw-question' });
  const btn = (label, fn, kind = 'ghost') =>
    h('button', {
      class: 'btn btn-' + kind,
      onClick: () => {
        if (!disposed) {
          stop();
          fn();
        }
      },
    }, label);
  const save = btn('Save', showSave, 'yellow'), undo = btn('Undo', undoMark), clear = btn('Clear', confirmClear);
  const finish = btn('Finish', celebrate, 'yellow');
  const choose = btn('Lessons', showLessons);
  header.append(choose, save);
  const bar = h('div', { class: 'draw-bar' }, undo, clear, steps);
  root.append(tray, h('div', { class: 'draw-board' }, coach, sheet, bar, note), dialog);
  const listen = new AbortController();
  function on(el, type, handler) {
    el.addEventListener(type, handler, { signal: listen.signal });
  }
  function stop() {
    const id = owner;
    line = null;
    owner = null;
    broken = false;
    if (typeof id === 'number' && paper.hasPointerCapture(id)) paper.releasePointerCapture(id);
  }
  function close() {
    revision++;
    if (preview) URL.revokeObjectURL(preview);
    preview = '';
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }
  on(dialog, 'cancel', (e) => {
    e.preventDefault();
    close();
  });
  function ask(text, ...parts) {
    close();
    dialog.append(h('h2', { id: 'draw-question' }, text), ...parts);
    dialog.showModal();
  }
  const keep = () => btn('Keep drawing', close, 'yellow');
  function leave(action) {
    if (disposed) return;
    stop();
    if (!history.length) {
      action();
      return;
    }
    ask(
      'Leave this picture?',
      h('p', {}, 'Only a picture you save to your device will stay.'),
      keep(),
      btn('Leave picture', () => {
        close();
        action();
      }),
    );
  }
  function confirmClear() {
    ask(
      'Clear the paper?',
      h('p', {}, 'You can use Undo to bring the picture back.'),
      keep(),
      btn('Clear page', () => {
        close();
        history.push({ clear: true });
        ctx.clearRect(0, 0, W, H);
        placing = false;
        tools();
        update();
      }),
    );
  }
  function update() {
    const empty = !history.length || history.at(-1).clear;
    undo.disabled = !history.length;
    clear.disabled = save.disabled = finish.disabled = !!empty;
    note.textContent = placing ? 'Tap the paper to place your koala.' : 'Save a copy before closing the app.';
  }
  function replay() {
    // Rebuild separately so a failed image cannot wipe the current drawing.
    const buffer = h('canvas', { width: W, height: H });
    const next = buffer.getContext('2d');
    try {
      for (const mark of history) paint(next, mark);
      ctx.save();
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(buffer, 0, 0);
    } catch {
      note.textContent = 'Couldn’t redraw the page. Try again.';
      return false;
    } finally {
      ctx.restore();
    }
    update();
    return true;
  }
  function undoMark() {
    const removed = history.pop();
    if (!replay()) {
      history.push(removed);
      return;
    }
    if (removed?.award) {
      placing = true;
      tools();
      update();
    }
  }
  function showSave() {
    const holder = h('div', { class: 'draw-export' }, 'Making your picture…');
    ask('Your picture', holder, keep());
    const id = revision;
    const failed = () => {
      if (id !== revision || disposed) return;
      holder.replaceChildren(
        h('p', { role: 'alert' }, 'Couldn’t make a PNG. Your drawing is still here.'),
        btn('Retry', showSave),
      );
    };
    try {
      const out = h('canvas', { width: W, height: H });
      const dest = out.getContext('2d');
      dest.fillStyle = 'white';
      dest.fillRect(0, 0, W, H);
      // Only ink, never the trace, header or keyboard cursor.
      dest.drawImage(paper, 0, 0);
      out.toBlob((blob) => {
        if (disposed || id !== revision) return;
        if (!blob) {
          failed();
          return;
        }
        try {
          preview = URL.createObjectURL(blob);
          const img = h('img', { alt: 'Your picture', src: preview, onError: failed });
          holder.replaceChildren(
            img,
            h('p', {}, 'Save the PNG or touch and hold the picture.'),
            h('a', { class: 'btn btn-yellow', download: 'my-picture.png', href: preview }, 'Save PNG'),
          );
        } catch {
          failed();
        }
      }, 'image/png');
    } catch {
      failed();
    }
  }
  function celebrate() {
    const placed = history.findIndex((m) => m.award);
    if (placed !== -1) {
      if (history.slice(placed + 1).some((m) => m.clear)) {
        ask('You cleared your koala.', h('p', {}, 'Tap Undo until your koala comes back.'), keep());
        return;
      }
      ask('Your koala is on the page!', keep(), btn('Save', showSave));
      return;
    }
    earned = true;
    const place = btn('Place sticker', () => {
      close();
      placing = true;
      update();
    });
    place.disabled = !images.has(award);
    ask(
      'You earned a koala!',
      svg(STICKERS[0].svg, 'draw-prize'),
      h('p', {}, 'Add it to this picture.'),
      place,
      keep(),
    );
    if (place.disabled) {
      const retry = btn('Retry', async () => {
        await decode(award);
        place.disabled = !images.has(award);
        retry.hidden = !place.disabled;
      });
      dialog.append(retry);
    }
  }
  async function decode(name) {
    if (disposed || images.has(name) || pending.has(name)) return;
    pending.add(name);
    const markup = name === award ? STICKERS[0].svg : items[name.toLowerCase()]();
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(markup.replace('<svg ', '<svg width="384" height="384" '));
    try {
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty stamp');
      if (!disposed) images.set(name, img);
    } catch {
      if (!disposed) note.textContent = 'A sticker needs another try.';
    } finally {
      pending.delete(name);
      if (!disposed && stamping) tools();
    }
  }
  function tools() {
    const options = h('div', { class: 'draw-options' });
    const names = stamping ? stamps : paints.map((p) => p[0]);
    names.forEach((name, i) => {
      const active = !placing && (stamping ? stamp === name : colour === i);
      const b = h('button', {
        'aria-label': stamping ? name + ' stamp' : name,
        'aria-pressed': String(active),
        style: { '--ring': stamping ? '#ecb56c' : paints[i][2] },
        disabled: stamping && !images.has(name),
        onClick: () => {
          stop();
          placing = false;
          if (stamping) stamp = name;
          else colour = i;
          tools();
          update();
          optionsFocus(i);
        },
      }, svg(items[stamping ? name.toLowerCase() : paints[i][1]]()));
      options.append(b);
    });
    function optionsFocus(i) {
      tray.querySelectorAll('.draw-options button')[i].focus({ preventScroll: true });
    }
    const sizes = h(
      'div',
      { class: 'draw-sizes' },
      ['Thin', 'Medium', 'Thick'].map((label, i) =>
        h('button', {
          'aria-label': label,
          'aria-pressed': String(size === i),
          onClick: () => {
            stop();
            size = i;
            tools();
            tray.querySelectorAll('.draw-sizes button')[i].focus({ preventScroll: true });
          },
        }, h('i', { style: { width: (10 + i * 9) + 'px' } }))
      ),
    );
    const toggle = btn(stamping ? 'Brush' : 'Stamps', () => {
      stamping = !stamping;
      placing = false;
      tools();
      update();
      tray.querySelector('.draw-toggle').focus({ preventScroll: true });
    });
    toggle.classList.add('draw-toggle');
    toggle.prepend(svg(stamping ? items.crayon() : items.flower()));
    tray.replaceChildren(options);
    if (!stamping) tray.append(sizes);
    else if (stamps.some((n) => !images.has(n) && !pending.has(n))) {
      tray.append(btn('Retry', () => stamps.forEach(decode)));
    }
    tray.append(toggle);
  }
  function showLessons() {
    const grid = h('div', { class: 'lesson-grid' });
    for (const [name, paths] of Object.entries(lessons)) {
      const b = btn(name, () => select(name));
      b.prepend(diagram(paths));
      grid.append(b);
    }
    ask('What shall we draw?', grid, btn('Free draw', () => select('')), keep());
  }
  function select(name) {
    close();

    leave(() => {
      history.length = 0;
      lesson = name;
      step = 0;
      hidden = false;
      stamping = false;
      placing = false;
      earned = false;
      cursor.hidden = true;
      title.textContent = lesson || 'Free draw';
      ctx.clearRect(0, 0, W, H);
      update();
      tools();
      instructions();
    });
  }
  function instructions() {
    guide.replaceChildren();
    steps.replaceChildren();
    if (!lesson) {
      coach.replaceChildren(svg(mascot('happy'), 'draw-pip'), h('strong', {}, 'Try a colour or a stamp!'));
      return;
    }
    const paths = lessons[lesson];
    const cues = h(
      'div',
      { class: 'draw-cues' },
      paths.map((_, i) =>
        h('span', { 'aria-current': i === step ? 'step' : null }, diagram(paths.slice(0, i + 1)))
      ),
    );
    const hide = btn(hidden ? 'Show guide' : 'Hide guide', () => {
      hidden = !hidden;
      instructions();
    });
    coach.replaceChildren(
      h(
        'div',
        { 'aria-live': 'polite' },
        h('small', {}, 'Step ' + (step + 1) + ' of ' + paths.length),
        h('strong', {}, paths[step][0]),
      ),
      cues,
      hide,
    );
    if (!hidden) guide.append(diagram([paths[step]], true));
    const back = btn('Back', () => {
      step--;
      instructions();
    });
    back.disabled = step === 0;
    steps.append(
      back,
      step === paths.length - 1 ? finish : btn('Next', () => {
        step++;
        instructions();
      }, 'yellow'),
    );
  }
  function place(name, x, y) {
    const mark = {
      image: images.get(name),
      x: Math.max(inset, Math.min(W - inset, x)),
      y: Math.max(inset, Math.min(H - inset, y)),
      award: name === award,
    };
    try {
      paint(ctx, mark);
    } catch {
      note.textContent = 'Couldn’t place the stamp. Try again.';
      return;
    }
    history.push(mark);
    if (mark.award) {
      placing = false;
      tools();
    }
    update();
  }
  function begin(id, x, y) {
    if (owner !== null || disposed || dialog.open) return;
    if (placing && earned) {
      if (!images.has(award) || history.some((m) => m.award)) return;
      place(award, x, y);
      return;
    }
    if (history.filter((m) => !m.clear && !m.award).length >= 400 || countPoints() >= 80000) {
      full();
      return;
    }
    if (stamping) {
      if (!images.has(stamp)) {
        note.textContent = 'Choose a stamp first.';
        return;
      }
      place(stamp, x, y);
      return;
    }
    owner = id;
    line = { width: widths[size], colour: paints[colour][2], points: [[x, y, true]] };
    history.push(line);
    paint(ctx, line);
    update();
  }
  function countPoints() {
    return history.reduce((n, m) => n + (m.points?.length || 0), 0);
  }
  function full() {
    stop();
    note.textContent = 'Page full. Undo a mark or save and start a new picture.';
  }
  function move(x, y) {
    if (!line) return;
    if (x < 0 || x > W || y < 0 || y > H) {
      broken = true;
      return;
    }
    if (countPoints() >= 80000) {
      full();
      return;
    }
    const prev = line.points.at(-1);
    if (!broken && Math.hypot(x - prev[0], y - prev[1]) < 1) return;
    const next = [x, y, broken];
    line.points.push(next);
    paint(ctx, { ...line, points: broken ? [next] : [[prev[0], prev[1], true], next] });
    broken = false;
  }
  function coords(e) {
    const r = paper.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
  }
  on(paper, 'pointerdown', (e) => {
    if (e.button !== 0 || owner !== null || !e.isPrimary && e.pointerType === 'touch') return;
    const point = coords(e);
    if (!point) return;
    try {
      paper.setPointerCapture(e.pointerId);
    } catch (err) {
      if (err.name === 'NotFoundError') return;
      throw err;
    }
    cursor.hidden = true;
    begin(e.pointerId, point[0], point[1]);
  });
  function follow(e) {
    if (e.pointerId !== owner) return;
    const point = coords(e);
    if (point) move(point[0], point[1]);
    else stop();
  }
  on(paper, 'pointermove', follow);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    on(paper, event, (e) => {
      if (e.pointerId !== owner) return;
      if (event === 'pointerup') follow(e);
      stop();
    });
  }
  on(paper, 'keydown', (e) => {
    if (typeof owner === 'number') return;
    if (e.key === 'Escape') {
      stop();
      cursor.hidden = true;
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) return;
    e.preventDefault();
    if (e.key === ' ') {
      if (e.repeat) return;
      if (line) stop();
      else begin('key', kx, ky);
    } else {
      kx = Math.max(0, Math.min(W, kx + (e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0)));
      ky = Math.max(0, Math.min(H, ky + (e.key === 'ArrowDown' ? 20 : e.key === 'ArrowUp' ? -20 : 0)));
      move(kx, ky);
    }
    cursor.hidden = false;
    cursor.style.left = kx / W * 100 + '%';
    cursor.style.top = ky / H * 100 + '%';
  });
  on(paper, 'blur', () => {
    stop();
    cursor.hidden = true;
  });
  on(window, 'blur', stop);
  on(window, 'pagehide', stop);
  on(document, 'visibilitychange', stop);
  const observer = new ResizeObserver(stop);
  observer.observe(paper);
  tools();
  instructions();
  update();
  for (const name of [...stamps, award]) decode(name);
  return {
    leave,
    release() {
      disposed = true;
      stop();
      close();
      listen.abort();
      observer.disconnect();
      images.clear();
      history.length = 0;
    },
  };
}
