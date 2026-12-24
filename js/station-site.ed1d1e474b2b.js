(() => {
  const root = document.documentElement;
  const nav = document.querySelector('.station-bar');
  const toggle = document.querySelector('#site-motion');
  const theme = document.querySelector('#theme-btn');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const night = () => root.getAttribute('theme') === 'dark';
  let paused = reduce.matches || localStorage.getItem('stationPaused') === 'true';
  const {animate, stagger} = window.anime || {};

  function syncMotion() {
    toggle.hidden = false;
    toggle.title = paused ? '播放动效' : '暂停动效';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.setAttribute('aria-pressed', String(paused));
    document.body.classList.toggle('motion-off', paused);
    document.dispatchEvent(new CustomEvent('station-motion', {detail: paused}));
    if (paused) nav.classList.remove('nav-rest');
  }
  toggle.addEventListener('click', () => {
    paused = !paused;
    localStorage.setItem('stationPaused', String(paused));
    syncMotion();
  });
  reduce.addEventListener('change', () => {
    paused = reduce.matches || localStorage.getItem('stationPaused') === 'true';
    syncMotion();
  });
  syncMotion();

  function switchMode() {
    const mode = night() ? 'light' : 'dark';
    root.setAttribute('theme', mode);
    localStorage.setItem('theme', mode);
  }
  theme.addEventListener('click', () => {
    if (paused || !document.startViewTransition) return switchMode();
    if (root.classList.contains('station-switch')) return;
    const rect = theme.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('station-switch');
    const transition = document.startViewTransition(switchMode);
    transition.ready.then(() => {
      root.animate({clipPath: ['circle(0px at '+x+'px '+y+'px)', 'circle('+r+'px at '+x+'px '+y+'px)']},
        {pseudoElement: '::view-transition-new(root)', duration: 720, easing: 'cubic-bezier(.2,.7,.3,1)'});
    }).catch(() => {});
    transition.finished.finally(() => root.classList.remove('station-switch'));
  });

  const dropdown = nav.querySelector('#nav-dropdown');
  const menu = nav.querySelector('#nav-menu-btn');
  function closeMenu() {
    dropdown.classList.add('hidden');
    menu.setAttribute('aria-expanded', 'false');
  }
  document.addEventListener('click', e => { if (!nav.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !dropdown.classList.contains('hidden')) {
      closeMenu();
      menu.focus();
    }
  });

  const progress = document.querySelector('#reading-progress');
  const article = document.querySelector('.station-post .article-main');
  const toc = document.querySelector('.reading-outline .toc-content');
  const chapters = Array.from(document.querySelectorAll('.reading-outline a[href^="#"]'), link => ({
    link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1)))
  })).filter(item => item.heading);
  let active, previousY = scrollY, scheduled = false;
  function onScroll() {
    scheduled = false;
    if (Math.abs(scrollY - previousY) > 6 || scrollY < 30) {
      nav.classList.toggle('nav-rest', !paused && scrollY > 150 && scrollY > previousY && dropdown.classList.contains('hidden'));
      previousY = scrollY;
    }
    if (!article) return;
    const rect = article.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, -rect.top / Math.max(1, rect.height - innerHeight)));
    progress.style.scale = fraction + ' 1';
    if (!toc || !toc.clientHeight || !chapters.length) return;
    let current = chapters[0].link;
    for (const {link,heading} of chapters) {
      if (heading.getBoundingClientRect().top > 145) break;
      current = link;
    }
    if (fraction >= .999) {
      const destination = chapters.find(({link}) => link.hash === location.hash);
      if (destination && destination.heading.getBoundingClientRect().top > 0) current = destination.link;
    }
    if (active === current) return;
    active?.classList.remove('active');
    active?.removeAttribute('aria-current');
    active = current;
    active.classList.add('active');
    active.setAttribute('aria-current', 'location');
    const item = active.getBoundingClientRect(), bounds = toc.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      toc.scrollBy({top: item.top - bounds.top - bounds.height / 2, behavior: paused ? 'instant' : 'smooth'});
    }
  }
  function schedule() {
    if (!scheduled) requestAnimationFrame(onScroll);
    scheduled = true;
  }
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule);
  if (article) new ResizeObserver(schedule).observe(article);
  window.addEventListener('load', schedule);
  window.addEventListener('hashchange', schedule);
  onScroll();
  document.querySelectorAll('.mobile-reading-links a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => { link.closest('details').open = false; });
  });

  // Preserve each article's original image URL and alt text when its host is unreachable.
  for (const img of document.querySelectorAll('.station-post .article-entry img')) {
    let retry;
    function unavailable() {
      if (!retry) {
        retry = document.createElement('button');
        retry.className = 'image-retry';
        retry.type = 'button';
        retry.textContent = img.alt || '图片暂时无法显示';
        retry.addEventListener('click', () => {
          retry.disabled = true;
          img.src = img.src;
        });
        img.after(retry);
      }
      retry.disabled = false;
      img.hidden = true;
      schedule();
    }
    img.addEventListener('error', unavailable);
    img.addEventListener('load', () => {
      retry?.remove();
      retry = null;
      img.hidden = false;
      schedule();
    });
    if (img.complete && !img.naturalWidth) unavailable();
  }

  if (animate) {
    for (const form of document.querySelectorAll('.tool-calculator, .pwm-form')) {
      form.addEventListener('submit', () => requestAnimationFrame(() => {
        if (paused) return;
        const values = form.parentElement.querySelectorAll('.tool-results:not([hidden]) dd, .pwm-result:not([hidden]) dd');
        if (values.length) animate(values,{y:[6,0],opacity:[.5,1],delay:stagger(45),duration:400,ease:'outQuart'});
      }));
    }
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (paused) continue;
        if (target.matches('.archive-article-link')) {
          animate(target.querySelector('.line'), {'--draw': [0, 1], duration: 600, ease: 'outQuad'});
          animate(target.querySelector('.title'), {x: [-12,0], opacity: [.3,1], duration: 510, ease: 'outCubic'});
        } else {
          animate(target, {y: [19,0], opacity: [.24,1], duration: 610, ease: 'outQuart'});
        }
      }
    }, {rootMargin:'0px 0px -12px'});
    document.querySelectorAll('.station-interior :is(.article-header,.article-entry h2,.article-entry h3,.widget,.bio-card,.series-section,.tool-page > h1,.archive-article-link)').forEach(el => observer.observe(el));
    const cards = document.querySelectorAll('.lab-card');
    if (!paused && cards.length) animate(cards, {y:[28,0],opacity:[0,1],duration:650,delay:stagger(85),ease:'outQuart'});
    for (const el of document.querySelectorAll('#vivia-logo,.bio-cover img,.bio-skills li,.lab-icon,.station-interior .avatar img')) {
      el.addEventListener('pointerenter', () => {
        if (paused) return;
        if (el.id === 'vivia-logo') animate(el, {rotate:[-15,345],duration:780,ease:'outBack'});
        else animate(el, {rotate:[0,-5,4,0],scale:[1,1.08,1],duration:530,ease:'outCubic'});
      });
    }
    for (const el of document.querySelectorAll('.station-links a,.lab-enter,.info-card .link-btn,.bio-cover nav a,.tool-action,.pwm-form button')) {
      el.addEventListener('pointermove', event => {
        if (paused || event.pointerType !== 'mouse' || el.disabled) return;
        const rect = el.getBoundingClientRect();
        el.style.translate = (event.clientX - rect.left - rect.width/2)*.09+'px '+(event.clientY - rect.top - rect.height/2)*.16+'px';
      });
      el.addEventListener('pointerleave', () => { el.style.translate = ''; });
    }
    document.addEventListener('pointerdown', e => {
      const button = e.target.closest('.station-links a, .tool-action, .pwm-form button, .lab-card a, .main-nav-link, .link-btn, .copy-code-button, .taxonomy-tags a');
      if (paused || !button || button.disabled) return;
      const ring = document.createElement('i');
      ring.className = 'tap-ring';
      ring.style.left = e.clientX+'px';
      ring.style.top = e.clientY+'px';
      document.body.append(ring);
      animate(ring, {scale:[.1,3.5],opacity:[.9,0],duration:530,ease:'outCubic',onComplete:()=>ring.remove()});
    });
  }

  const meters = Array.from(document.querySelectorAll('.lab-illustration canvas'), canvas => {
    const card = canvas.closest('.lab-card');
    const style = getComputedStyle(card);
    return {canvas,card,ctx:canvas.getContext('2d'),kind:card.dataset.tool,
      ink:style.getPropertyValue('--accent'),tint:style.getPropertyValue('--tint'),time:0};
  });
  if (!meters.length) return;

  // All scope traces are illustrative and independent of the actual serial connection.
  function paint({canvas,ctx,kind,time:t,ink,tint}) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const color = night() ? tint : ink;
    ctx.clearRect(0,0,w,h);
    ctx.lineWidth = 2.5;
    ctx.lineCap = ctx.lineJoin = 'round';
    function line(points, stroke, width = 2.5) {
      ctx.beginPath();
      for (const [x,y] of points) ctx.lineTo(x,y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function dot(x,y,r,fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fill();
    }
    function plot(f, stroke, step = 2) {
      const points = [];
      for (let x = -step; x <= w+step; x += step) points.push([x,f(x)]);
      line(points,stroke);
    }
    if (kind === 'serial-terminal') {
      ctx.shadowBlur = 13;
      const signal = x => h*(.45+.19*Math.sin(x/29-t*2)+.054*Math.sin(x/9-t*4));
      ctx.shadowColor = '#39eacf';
      plot(signal,'#76ffdf');
      ctx.shadowColor = '#ff81bd';
      plot(x=>h*(.64+.09*Math.sin(x/22-t*2+.8)+.04*Math.cos(x/11-t*1.2)),'#ff94c6');
      ctx.shadowBlur = 0;
      const x = (t*.12%1)*w;
      line([[x,0],[x,h]],'#acf7ff59',1);
      dot(x,signal(x),5,'#fff');
      return;
    }
    if (kind === 'pcb-trace') {
      for (let i=0;i<4;i++) {
        const y = 21+18*i, a = w*.27 + i*21, end = w*(.94-i*.055);
        const nodes = [[24+i*16,y],[a,y],[a+34,y+34],[end,y+34]];
        line(nodes,color,3.4);
        for (const [x,b] of [nodes[0],nodes[3]]) { dot(x,b,6,color); dot(x,b,2,'#ddfff9'); }
        const x = nodes[0][0]+(end-nodes[0][0])*((t*.35+i*.23)%1);
        dot(x,y+Math.max(0,Math.min(x-a,34)),4,'#ffbe4d');
      }
    } else if (kind === 'base-converter') {
      ctx.font = 'bold 19px monospace';
      ctx.textAlign = 'center';
      for (let i=0;i<3;i++) {
        for (let j=0;j<Math.floor(w/25);j++) {
          const k = Math.floor(t*3+j*1.6+i*3.7);
          ctx.globalAlpha = i===1 ? 1 : .4;
          ctx.fillStyle = color;
          ctx.fillText(String((k+j)%2),w/2+(j-(Math.floor(w/25)-1)/2)*25,h/2+5+(i-1)*28);
        }
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'adc-calculator') {
      const f = x => h*(.48 + .26*Math.sin(x/38-t*1.6));
      ctx.globalAlpha = .4;
      plot(f,color);
      ctx.globalAlpha = 1;
      const steps=[];
      for (let x=0;x<w+16;x+=16) {
        const y=Math.round(f(x)/8)*8;
        steps.push([x,y],[x+16,y]);
        dot(x,y,3,color);
      }
      line(steps,color);
    } else {
      const points=[];
      for (let x=-15;x<w;x+=108) {
        const end=x+54+26*Math.sin(t*1.8);
        points.push([x,h*.68],[x,h*.26],[end,h*.26],[end,h*.68],[x+108,h*.68]);
        ctx.fillStyle=color;
        ctx.globalAlpha=.11;
        ctx.fillRect(x,h*.26,end-x,h*.42);
        ctx.globalAlpha=1;
      }
      line(points,color,3);
    }
  }
  let frame, last=0;
  function render(now) {
    const delta=Math.min(.05,(now-last)/1000);
    if (delta >= .03 || paused) {
      for (const meter of meters) {
        if (!meter.visible) continue;
        if (!paused) meter.time += delta*(meter.card.matches(':hover') ? 1.75 : 1);
        paint(meter);
      }
      last=now;
    }
    if (!paused && !document.hidden && meters.some(m=>m.visible)) frame=requestAnimationFrame(render);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    last=0;
    render(performance.now());
  }
  const visible = new IntersectionObserver(entries=>{
    for (const entry of entries) meters.find(m=>m.canvas===entry.target).visible=entry.isIntersecting;
    refresh();
  });
  const resize = new ResizeObserver(entries=>{
    const dpr=Math.min(2,devicePixelRatio);
    for (const {target} of entries) {
      target.width=target.clientWidth*dpr;
      target.height=target.clientHeight*dpr;
      target.getContext('2d').setTransform(dpr,0,0,dpr,0,0);
    }
    refresh();
  });
  meters.forEach(({canvas})=>{visible.observe(canvas);resize.observe(canvas);});
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('station-motion',refresh);
  new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['theme']});
})();
