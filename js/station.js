(() => {
  if (!window.anime) return;
  const { animate, createTimeline, stagger } = window.anime;
  const root = document.documentElement;
  const hero = document.querySelector('.station');
  const scene = hero.querySelector('.station-scene');
  const sky = hero.querySelector('.station-sky');
  const ctx = sky.getContext('2d');
  const signal = hero.querySelector('.station-signal').getContext('2d');
  const motion = hero.querySelector('.station-motion');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = () => root.getAttribute('theme') === 'dark';
  let paused = reduce.matches || localStorage.getItem('stationPaused') === 'true';
  let visible = false;
  let w = hero.clientWidth, h = hero.clientHeight, frame, lastTime, entrance;
  let t = 0, energy = 0;
  const aim = { x: 0, y: 0 };
  const drift = { x: 0, y: 0 };
  const sparks = [];
  const trail = [];
  const scatter = Array.from({length: 70}, () => ({
    x: Math.random(), y: Math.random(), speed: .5 + Math.random(),
    phase: Math.random() * 6.28, size: 3 + Math.random() * 6
  }));

  const tide = animate('.station-tide i', {
    x: ['-6%', '6%'], duration: (_, i) => 7400 + i * 2500,
    alternate: true, loop: true, ease: 'inOutSine', autoplay: false
  });
  const lights = animate('.station-lamp', {
    opacity: [.3, 1], scale: [.85, 1.22], duration: 1650, alternate: true,
    loop: true, ease: 'inOutSine', autoplay: false
  });
  const petal = new Path2D('M0 0 Q-1 -7 6 -5 L5 -3 L8 -4 Q8 2 0 0');
  function drawPetal(x, y, size, angle, flip) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size / 6, flip * size / 6);
    ctx.fillStyle = dark() ? '#ffabdb' : '#ff8fb2';
    ctx.fill(petal);
    ctx.strokeStyle = '#fff9';
    ctx.lineWidth = .8;
    ctx.stroke(petal);
    ctx.restore();
  }

  function drawWave() {
    signal.clearRect(0, 0, 300, 72);
    signal.lineWidth = 4;
    signal.strokeStyle = dark() ? '#ff9ccc' : '#e73779';
    signal.beginPath();
    for (let i = 0; i <= 300; i++) {
      const envelope = Math.sin(Math.PI * i / 300) ** 4;
      const y = 36 + envelope * (23 + 6 * Math.sin(t * 3) + energy * 5) *
        Math.sin(i * (.132 + aim.x * .045) - t * 5);
      signal.lineTo(i, y);
    }
    signal.stroke();
    signal.beginPath();
    signal.arc(294, 36, 6, 0, 2 * Math.PI);
    signal.fillStyle = signal.strokeStyle;
    signal.fill();
  }

  function drawSky(dt) {
    ctx.clearRect(0, 0, w, h);
    if (!w || !h) return;
    const night = dark();
    if (night) {
      ctx.fillStyle = '#ffffef';
      for (const star of scatter) {
        const x = star.x * w, y = star.y * h * .62;
        const r = (1 + Math.sin(t * star.speed * 2 + star.phase)) * 1.45;
        ctx.globalAlpha = r / 3;
        ctx.fillRect(x - r, y, r * 2, 1);
        ctx.fillRect(x, y - r, 1, r * 2);
      }
      const pass = (t + 6) % 9;
      if (pass < 1.3) {
        const x = w * .8 - pass * 390, y = h * .09 + pass * 150;
        const tail = ctx.createLinearGradient(x, y, x + 130, y - 50);
        tail.addColorStop(0, '#fff');
        tail.addColorStop(1, '#a6e2ff00');
        ctx.strokeStyle = tail;
        ctx.globalAlpha = Math.sin(pass * Math.PI / 1.3);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 130, y - 50);
        ctx.stroke();
      }
    }
    for (let i = 0; i < Math.min(46, w / 29 + 6); i++) {
      const p = scatter[i];
      const x = ((p.x * w + t * 30 * p.speed + w) % (w + 90)) - 45;
      const y = (p.y * h + t * 31 * p.speed) % (h + 50) - 25;
      ctx.globalAlpha = .35 + p.size * .05;
      drawPetal(x + Math.sin(t + p.phase) * 26, y, p.size, t * p.speed + p.phase, Math.cos(t * 2 + p.phase));
    }
    // Short right-angle traces follow the pointer like copper tracks.
    ctx.strokeStyle = night ? '#78faff' : '#196d9c';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      ctx.globalAlpha = Math.max(0, 1 - (t - a.t) * 2) * .75;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, 2 * Math.PI);
      ctx.stroke();
    }
    while (trail.length && t - trail[0].t > .5) trail.shift();
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += dt * 290;
      p.life -= dt;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, p.life * 2);
      drawPetal(p.x, p.y, 10, p.life * 6, Math.sin(p.x * .05));
    }
    ctx.globalAlpha = 1;
    drawWave();
  }

  function tick(now) {
    const dt = Math.min(.05, (now - lastTime) / 1000);
    lastTime = now;
    t += dt;
    energy = Math.max(0, energy - dt);
    drift.x += (aim.x - drift.x) * dt * 4;
    drift.y += (aim.y - drift.y) * dt * 4;
    scene.style.translate = (-drift.x * 13) + 'px ' + (Math.min(5, scrollY * .025) - drift.y * 5) + 'px';
    drawSky(dt);
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    motion.hidden = false;
    motion.title = paused ? '播放动效' : '暂停动效';
    motion.setAttribute('aria-label', motion.title);
    motion.setAttribute('aria-pressed', String(paused));
    if (paused || !visible || document.hidden) {
      tide.pause();
      lights.pause();
      if (paused) {
        entrance?.complete();
        trail.length = sparks.length = 0;
        scene.style.translate = '';
        drawSky(0);
      }
      return;
    }
    tide.play();
    lights.play();
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
  motion.addEventListener('click', () => document.querySelector('#site-motion').click());
  document.addEventListener('station-motion', event => {
    paused = event.detail;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(hero);
  new ResizeObserver(() => {
    w = hero.clientWidth;
    h = hero.clientHeight;
    const ratio = Math.min(2, devicePixelRatio);
    sky.width = w * ratio;
    sky.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (w && h) drawSky(0);
  }).observe(hero);

  hero.addEventListener('pointermove', event => {
    if (paused || event.pointerType !== 'mouse') return;
    const x = event.clientX, y = event.clientY - hero.getBoundingClientRect().top;
    aim.x = x / w * 2 - 1;
    aim.y = y / h * 2 - 1;
    const last = trail.at(-1);
    if (!last || Math.hypot(x - last.x, y - last.y) > 33) trail.push({x, y, t});
    if (trail.length > 10) trail.shift();
  });
  hero.addEventListener('pointerleave', () => { aim.x = aim.y = 0; });
  hero.addEventListener('click', event => {
    if (paused || event.target.closest('a,button')) return;
    const train = scene.getBoundingClientRect();
    const rx = (event.clientX - train.left) / train.width;
    const ry = (event.clientY - train.top) / train.height;
    if (rx > .59 && rx < .82 && ry > .32 && ry < .86) {
      for (const lamp of hero.querySelectorAll('.station-lamp')) {
        const ring = document.createElement('i');
        ring.style.cssText = 'position:absolute;inset:34%;border-radius:50%;border:2px solid #fff7b9';
        lamp.append(ring);
        animate(ring, {scale: [1, 5], opacity: [1, 0], duration: 850, ease: 'outCubic',
          onComplete: () => ring.remove()});
      }
    }
    energy = 1;
    for (let i = 0; i < 24 && sparks.length < 96; i++) {
      sparks.push({x: event.clientX, y: event.clientY - hero.getBoundingClientRect().top,
        vx: Math.random() * 380 - 190, vy: Math.random() * 350 - 280, life: .65 + Math.random()});
    }
    animate('#station-title span', {y: [0, -10, 0], duration: 450, delay: stagger(38), ease: 'outQuad'});
  });

  new MutationObserver(() => drawSky(0)).observe(root, {attributes: true, attributeFilter: ['theme']});

  if (!paused) {
    entrance = createTimeline()
      .add('#navbar', {opacity: [0, 1], y: [-45, 0], duration: 620, ease: 'outQuart'}, 0)
      .add('#station-title span', {opacity: [0, 1], y: [28, 0], rotate: [-7, 0], delay: stagger(62), duration: 730, ease: 'outBack'}, 100)
      .add('.station-motto, .station-links a', {opacity: [0, 1], y: [18, 0], duration: 600, delay: stagger(85), ease: 'outQuart'}, 520)
      .add('.station-course', {opacity: [0, 1], y: [32, 0], duration: 710, delay: stagger(105), ease: 'outQuart'}, 570);
  }
  for (const card of document.querySelectorAll('.station-course')) {
    const art = card.querySelector('.station-course-art');
    card.addEventListener('pointerenter', () => {
      if (!paused) animate(art, {y: -7, rotate: -5, scale: 1.1, duration: 510, ease: 'outBack'});
    });
    card.addEventListener('pointermove', e => {
      if (paused || e.pointerType !== 'mouse') return;
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      card.style.setProperty('--x', x + 'px');
      card.style.setProperty('--y', y + 'px');
      card.style.rotate = ((.5 - y / rect.height) * 2) + ' ' + ((x / rect.width - .5) * 2) + ' 0 4deg';
    });
    card.addEventListener('pointerleave', () => {
      card.style.rotate = '';
      if (!paused) animate(art, {y: 0, rotate: 0, scale: 1, duration: 440, ease: 'outQuad'});
    });
  }
  for (const el of document.querySelectorAll('.info-card .avatar img')) {
    el.addEventListener('pointerenter', () => {
      if (paused) return;
      animate(el, {rotate: [0, -5, 4, -2, 0], scale: [1, 1.08, 1], duration: 760, ease: 'inOutSine'});
    });
  }
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      reveal.unobserve(entry.target);
      if (!paused) animate(entry.target, {opacity: [.15, 1], y: [26, 0], duration: 700, ease: 'outQuart'});
    }
  });
  document.querySelectorAll('.station-home article, .station-home .widget').forEach(el => reveal.observe(el));
})();
