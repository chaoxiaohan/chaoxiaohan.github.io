(() => {
  const portfolio = document.querySelector('.bio-portfolio');
  const filters = portfolio.querySelector('.portfolio-filter');
  const items = [...portfolio.querySelectorAll('.project-item')];
  const more = portfolio.querySelector('.project-more');
  const motion = () => window.anime && !document.body.classList.contains('motion-off');
  let expanded = false;
  let category = '全部';

  function showWorks(animate = true) {
    const matches = items.filter(item => category === '全部' || item.dataset.category === category);
    const shown = expanded ? matches : matches.slice(0, 6);
    const entering = shown.filter(item => item.hidden);
    for (const item of items) item.hidden = !shown.includes(item);
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === category));
    }
    more.hidden = matches.length <= 6;
    more.setAttribute('aria-expanded', String(expanded));
    more.textContent = expanded ? '收起作品 ↑' : '展开其余 ' + (matches.length - 6) + ' 个作品 ↓';
    if (animate && entering.length && motion()) {
      anime.animate(entering, {opacity:[.3,1], y:[14,0], delay:anime.stagger(40), duration:480, ease:'outQuart'});
    }
  }
  filters.hidden = false;
  filters.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    category = button.dataset.category;
    expanded = false;
    showWorks();
  });
  more.addEventListener('click', () => {
    expanded = !expanded;
    showWorks();
    if (!expanded) portfolio.scrollIntoView({behavior:motion() ? 'smooth' : 'instant'});
  });
  showWorks(false);

  const card = document.querySelector('.bio-calendar');
  const profile = card.dataset.profile;
  const picker = card.querySelector('select');
  const refresh = card.querySelector('.calendar-refresh');
  const status = card.querySelector('.calendar-status');
  const summary = card.querySelector('.calendar-summary');
  const grid = card.querySelector('.calendar-days');
  const months = card.querySelector('.calendar-months');
  const scroll = card.querySelector('.calendar-scroll');
  const tip = card.querySelector('.calendar-tip');
  const snapshot = JSON.parse(document.getElementById('calendar-snapshot').textContent);
  const dayMs = 86400000;
  const cacheKey = 'github-calendar:' + profile;
  let lastFetch = 0;
  let currentPeriod = 'last';
  let currentDays = [];

  function dateAt(start, index) {
    return new Date(Date.parse(start) + index * dayMs).toISOString().slice(0, 10);
  }

  function validate(days) {
    if (!Array.isArray(days) || !days.length || days.length > 371) return false;
    return days.every(({date,count,level}, i) =>
      typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      date === dateAt(days[0].date, i) && Number.isSafeInteger(count) && count >= 0 &&
      Number.isInteger(level) && level >= 0 && level <= 4);
  }

  function showTip(el) {
    if (!el?.dataset.date) return;
    tip.textContent = el.getAttribute('aria-label');
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const parent = tip.parentNode.getBoundingClientRect();
    const left = r.left - parent.left + (r.width - tip.offsetWidth) / 2;
    tip.style.left = Math.max(0, Math.min(left, parent.width - tip.offsetWidth)) + 'px';
    tip.style.top = r.top - parent.top - tip.offsetHeight - 7 + 'px';
  }
  grid.addEventListener('pointerover', e => showTip(e.target));
  grid.addEventListener('focusin', e => showTip(e.target));
  grid.addEventListener('click', e => showTip(e.target));
  grid.addEventListener('pointerleave', () => tip.hidden = true);
  grid.addEventListener('focusout', () => tip.hidden = true);
  scroll.addEventListener('scroll', () => tip.hidden = true);
  window.addEventListener('resize', () => tip.hidden = true);
  grid.addEventListener('keydown', event => {
    const moves = {ArrowLeft:-7, ArrowRight:7, ArrowUp:-1, ArrowDown:1};
    if (event.key === 'Escape') tip.hidden = true;
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = grid.children[Number(event.target.dataset.index) + moves[event.key]];
    if (next) {
      event.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  });

  function draw(days, period) {
    if (currentPeriod === period && JSON.stringify(days) === JSON.stringify(currentDays)) return;
    currentDays = days;
    currentPeriod = period;
    tip.hidden = true;
    const offset = new Date(days[0].date).getUTCDay();
    const weeks = Math.ceil((days.length + offset) / 7);
    card.style.setProperty('--weeks', weeks);
    const cells = document.createDocumentFragment();
    months.replaceChildren();
    let total = 0, active = 0, streak = 0, longest = 0;
    days.forEach(({date, count, level}, i) => {
      total += count;
      if (count > 0) active++;
      streak = count ? streak + 1 : 0;
      longest = Math.max(longest, streak);
      const week = Math.floor((i + offset) / 7);
      if ((i === 0 || date.endsWith('-01')) && weeks - week >= 2 &&
          (i !== 0 || Number(date.slice(8)) <= 10)) {
        const month = document.createElement('span');
        month.textContent = Number(date.slice(5,7)) + '月';
        month.style.gridColumn = String(week + 1);
        months.append(month);
      }
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.tabIndex = i === days.length - 1 ? 0 : -1;
      cell.dataset.index = i;
      cell.dataset.level = level;
      cell.dataset.date = date;
      cell.setAttribute('aria-label', date + ' · ' + count + ' 次贡献');
      if (i === 0) cell.style.gridRowStart = String(offset + 1);
      cells.append(cell);
    });
    grid.replaceChildren(cells);
    summary.replaceChildren();
    for (const [label,value,unit] of [['',total,'次贡献'],['活跃',active,'天'],['最长连续',longest,'天']]) {
      const metric = document.createElement('span');
      const number = document.createElement('b');
      number.textContent = value.toLocaleString('zh-CN');
      metric.append(label ? label + ' ' : '', number, ' ' + unit);
      summary.append(metric);
    }
    scroll.scrollLeft = scroll.scrollWidth;
  }

  function init() {
    let days = snapshot.counts.map((count,i) => ({
      date: dateAt(snapshot.start,i), count, level:Number(snapshot.levels[i])
    }));
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey));
      if (validate(cached) && cached.length >= 365 && cached.at(-1).date >= days.at(-1).date) days = cached;
    } catch { /* The bundled public snapshot also works without local storage. */ }
    draw(days,'last');
    for (let y = new Date().getFullYear(); y >= 2024; y--) picker.add(new Option(y+' 年',String(y)));
    card.querySelector('.calendar-controls').hidden = false;
    status.textContent = '本地记录截至 ' + days.at(-1).date;
  }

  async function update(manual = false) {
    if (refresh.disabled) return;
    lastFetch = Date.now();
    const period = picker.value;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    refresh.disabled = picker.disabled = true;
    status.textContent = '正在更新贡献记录…';
    try {
      // Cache bypass is reserved for a deliberate press of the refresh button.
      const url = 'https://github-contributions-api.jogruber.de/v4/' + encodeURIComponent(profile) + '?y=' + period;
      const response = await fetch(url, {
        signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer',
        headers:manual ? {'Cache-Control':'no-cache'} : {}
      });
      if (!response.ok) throw new Error('Service unavailable');
      const data = await response.json();
      // Calendar-year responses include empty days all the way through December.
      const today = new Date().toLocaleDateString('sv-SE');
      const days = data.contributions.filter(d => d.date <= today).sort((a,b) => a.date.localeCompare(b.date));
      if (!validate(days) || (period === 'last' && days.length < 365) ||
          (period !== 'last' && !days.every(d => d.date.startsWith(period+'-')))) throw new Error('Incomplete calendar');
      if (period === 'last') {
        if (currentPeriod === 'last' && days.at(-1).date < currentDays.at(-1).date) throw new Error('Stale calendar');
        try { localStorage.setItem(cacheKey, JSON.stringify(days)); } catch { /* Optional cache */ }
      }
      draw(days, period);
      status.textContent = '截至 ' + days.at(-1).date + ' · ' +
        new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) + ' 获取 · 可能有缓存';
    } catch {
      picker.value = currentPeriod;
      status.textContent = '暂时无法更新，显示截至 ' + currentDays.at(-1).date + ' 的记录';
    } finally {
      clearTimeout(timeout);
      refresh.disabled = picker.disabled = false;
    }
  }

  init();
  refresh.addEventListener('click', () => update(true));
  picker.addEventListener('change', () => update());
  function autoUpdate() {
    if (!document.hidden && picker.value === 'last' && Date.now() - lastFetch >= 15 * 60000) update();
  }
  document.addEventListener('visibilitychange', autoUpdate);
  window.setInterval(autoUpdate, 15 * 60000);
  update();
})();
