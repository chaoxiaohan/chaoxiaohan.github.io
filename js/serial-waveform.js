function makeSerialWaveform() {
  const byId = id => document.getElementById(id);
  const panel = byId('serial-wave-panel');
  const streamSelect = byId('wave-stream');
  const mount = byId('wave-chart');
  const follow = byId('wave-follow');
  const message = byId('wave-message');
  const capture = byId('wave-capture');
  const stats = byId('wave-stats');
  const yMode = byId('wave-y');
  const colors = ['#bc417e', '#1c8aab', '#d07721', '#3a9b62', '#8868d5', '#c3434b', '#6e8b2f', '#3771cc',
    '#a4702c', '#008a7c', '#893673', '#6378a8', '#c45938', '#7e71a1', '#54744e', '#297d93'];
  const groups = new Map();
  const start = performance.now();
  let accepted = 0;
  let skipped = 0;
  let selected;
  let enabled = false;
  let chart;
  let chartKey;
  let tableKey;
  let statCells = [];
  let rows = [];
  let range;
  let cursors = [null, null];
  let nextCursor = 0;
  let updating = false;
  let dragging = false;
  let timer;

  function schedule() {
    if (panel.hidden || dragging || timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!panel.hidden && !dragging) render();
    }, 60);
  }

  function select(key) {
    selected = key;
    streamSelect.value = key;
    follow.checked = true;
    range = undefined;
    clearCursors();
  }

  function addGroup(key, series) {
    const existing = Array.from(streamSelect.options).find(option => option.value === key);
    if (existing) {
      existing.textContent = series.name;
    } else {
      if (!groups.size) streamSelect.replaceChildren();
      streamSelect.add(new Option(series.name, key));
    }
    groups.set(key, series);
    streamSelect.disabled = false;
    if (selected === undefined) select(key);
  }

  const parser = serialWaveData.fireWater((name, values) => {
    const key = 'live:' + name;
    if (!groups.has(key)) {
      if (Array.from(groups.keys()).filter(key => key.startsWith('live:')).length >= 8) {
        skipped++;
        schedule();
        return;
      }
      addGroup(key, new serialWaveData.Series(name));
    }
    groups.get(key).append(values, Math.round((performance.now() - start) * 1000) / 1000);
    accepted++;
    schedule();
  }, () => { skipped++; schedule(); });

  function format(number) {
    return Number.isFinite(number) ? String(Number(number.toPrecision(6))) : '—';
  }

  function clearCursors() {
    cursors = [null, null];
    nextCursor = 0;
    schedule();
  }

  function clampRange(requested, first, last) {
    if (first === last) return {min: first - 0.5, max: first + 0.5};
    const span = Math.max(1, Math.min(last - first, requested.max - requested.min));
    const min = Math.max(first, Math.min(last - span, requested.min));
    return {min, max: min + span};
  }

  function currentRange() {
    const first = rows[0].sample;
    const last = rows[rows.length - 1].sample;
    if (follow.checked || !range) {
      range = {min: last - Number(byId('wave-window').value) + 1, max: last};
    }
    return clampRange(range, first, last);
  }

  function pan(direction) {
    if (!rows.length || !range) return;
    follow.checked = false;
    const shift = (range.max - range.min) * 0.65 * direction;
    range = {min: range.min + shift, max: range.max + shift};
    schedule();
  }

  function drawCursors(plot) {
    const {ctx, bbox} = plot;
    ctx.save();
    ctx.lineWidth = devicePixelRatio;
    ctx.setLineDash([5 * devicePixelRatio, 4 * devicePixelRatio]);
    ctx.font = 12 * devicePixelRatio + 'px sans-serif';
    cursors.forEach((cursor, index) => {
      if (!cursor) return;
      const x = plot.valToPos(cursor.sample, 'x', true);
      if (x < bbox.left || x > bbox.left + bbox.width) return;
      ctx.strokeStyle = ctx.fillStyle = index === 0 ? '#bf4c86' : '#218aac';
      ctx.beginPath();
      ctx.moveTo(x, bbox.top);
      ctx.lineTo(x, bbox.top + bbox.height);
      ctx.stroke();
      ctx.fillText(index === 0 ? 'A' : 'B', x + 4 * devicePixelRatio, bbox.top + 14 * devicePixelRatio);
    });
    ctx.restore();
  }

  function newChart(series, data) {
    const dark = document.documentElement.getAttribute('theme') === 'dark';
    const axis = dark ? '#d4c4d0' : '#625461';
    const grid = {stroke: dark ? '#49404a' : '#eae1e8'};
    chart?.destroy();
    chart = new uPlot({
      width: Math.max(220, mount.clientWidth),
      height: 310,
      legend: {show: false},
      scales: {x: {time: false}},
      axes: [{label: '样本序号', stroke: axis, grid}, {stroke: axis, grid}],
      series: [{label: '样本'}, ...series.names.map((name, i) => ({
        label: name, stroke: colors[i], width: 1.5, show: series.visible[i], points: {show: false}
      }))],
      cursor: {drag: {x: true, y: false, dist: 6}},
      hooks: {
        draw: [drawCursors],
        setScale: [(plot, scale) => {
          if (scale !== 'x' || updating) return;
          follow.checked = false;
          range = {min: plot.scales.x.min, max: plot.scales.x.max};
          schedule();
        }]
      }
    }, data, mount);

    let press;
    chart.over.addEventListener('pointerdown', event => {
      press = event.clientX;
      dragging = true;
    });
    chart.over.addEventListener('click', event => {
      if (press !== undefined && Math.abs(event.clientX - press) >= 6) return;
      const offset = event.clientX - chart.over.getBoundingClientRect().left;
      const sample = rows[chart.posToIdx(offset)];
      if (!sample) return;
      cursors[nextCursor] = sample;
      nextCursor = 1 - nextCursor;
      schedule();
    });
  }

  function makeStatsTable(series) {
    statCells = [];
    stats.replaceChildren();
    series.names.forEach((name, index) => {
      const row = stats.insertRow();
      const label = row.insertCell();
      const show = document.createElement('input');
      const title = document.createElement('input');
      show.type = 'checkbox';
      show.checked = series.visible[index];
      show.style.accentColor = colors[index];
      show.setAttribute('aria-label', '显示 CH' + index);
      title.type = 'text';
      title.value = name;
      title.maxLength = 48;
      title.setAttribute('aria-label', 'CH' + index + ' 名称');
      show.addEventListener('change', () => {
        series.visible[index] = show.checked;
        schedule();
      });
      title.addEventListener('change', () => {
        series.names[index] = title.value.trim() || 'CH' + index;
        title.value = series.names[index];
        schedule();
      });
      label.append(show, title);
      statCells.push(Array.from({length: 8}, () => row.insertCell()));
    });
  }

  function statistics(windowRows, index) {
    let count = 0;
    let minimum = Infinity;
    let maximum = -Infinity;
    let sum = 0;
    let squares = 0;
    for (const row of windowRows) {
      const value = row.values[index];
      if (!Number.isFinite(value)) continue;
      count++;
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
      sum += value;
      squares += value ** 2;
    }
    return {minimum, maximum, mean: sum / count, spread: maximum - minimum, rms: Math.sqrt(squares / count)};
  }

  function verticalRange(summaries, series) {
    const manual = yMode.value === 'manual';
    const min = byId('wave-y-min').valueAsNumber;
    const max = byId('wave-y-max').valueAsNumber;
    const valid = Number.isFinite(max - min) && max > min;
    byId('wave-limits').hidden = !manual;
    byId('wave-y-error').hidden = !manual || valid;
    if (manual && valid) return {min, max};

    const entries = summaries.filter((item, i) => series.visible[i] && Number.isFinite(item.minimum));
    if (!entries.length) return {min: -1, max: 1};
    const bottom = Math.min(...entries.map(item => item.minimum));
    const top = Math.max(...entries.map(item => item.maximum));
    const padding = (top - bottom || Math.max(1, Math.abs(top))) * 0.06;
    return {min: bottom - padding, max: top + padding};
  }

  function markerReadout() {
    const [a, b] = cursors;
    const entries = [];
    if (a) entries.push('A 样本 ' + a.sample);
    if (b) entries.push('B 样本 ' + b.sample);
    if (a && b) {
      entries.push('Δ ' + (b.sample - a.sample) + ' 点');
      if (a.time !== null && b.time !== null) entries.push('接收间隔 ' + format(b.time - a.time) + ' ms');
    }
    byId('wave-cursors').textContent = entries.join(' · ') || '拖选区域可放大。点击两点设定 A、B 游标。';
  }

  function render() {
    if (typeof uPlot !== 'function') {
      message.textContent = '绘图组件未加载，请刷新页面。';
      return;
    }
    const series = groups.get(selected);
    rows = series?.rows() || [];
    const hasSamples = rows.length > 0;
    for (const id of ['wave-export', 'wave-reset', 'wave-overview', 'wave-back', 'wave-forward']) {
      byId(id).disabled = !hasSamples;
    }
    stats.closest('.wave-statistics').hidden = !hasSamples;
    byId('wave-count').textContent = `串口有效 ${accepted} 帧 · 忽略 ${skipped} 帧 · 当前保留 ${rows.length} 点`;
    markerReadout();
    if (!hasSamples) {
      chart?.destroy();
      chart = null;
      chartKey = null;
      mount.textContent = '等待数值帧，或打开示例波形。';
      return;
    }
    const key = selected + ':' + series.names.length;
    if (tableKey !== key) {
      makeStatsTable(series);
      tableKey = key;
    }
    range = currentRange();
    const windowRows = rows.filter(row => row.sample >= range.min && row.sample <= range.max);
    const summaries = series.names.map((_, index) => statistics(windowRows, index));
    const data = [rows.map(row => row.sample), ...series.names.map((_, index) => rows.map(row => row.values[index] ?? null))];
    const yRange = verticalRange(summaries, series);
    const nextChartKey = key + JSON.stringify(series.names) + document.documentElement.getAttribute('theme');
    updating = true;
    try {
      if (chartKey !== nextChartKey) {
        mount.textContent = '';
        newChart(series, data);
        chartKey = nextChartKey;
      }
      chart.batch(() => {
        const width = Math.max(220, mount.clientWidth);
        if (chart.width !== width) chart.setSize({width, height: 310});
        chart.setData(data, false);
        series.visible.forEach((show, i) => {
          if (chart.series[i + 1].show !== show) chart.setSeries(i + 1, {show});
        });
        chart.setScale('x', range);
        chart.setScale('y', yRange);
      });
    } finally {
      updating = false;
    }

    const [a, b] = cursors;
    summaries.forEach((item, index) => {
      const from = a?.values[index];
      const to = b?.values[index];
      const stats = [from, to, Number.isFinite(from) && Number.isFinite(to) ? to - from : null,
        item.minimum, item.maximum, item.mean, item.spread, item.rms];
      stats.forEach((value, column) => { statCells[index][column].textContent = format(value); });
    });
  }

  function setView(wave) {
    panel.hidden = !wave;
    byId('serial-log-panel').hidden = wave;
    byId('serial-view-log').setAttribute('aria-pressed', String(!wave));
    byId('serial-view-wave').setAttribute('aria-pressed', String(wave));
    if (wave) schedule();
  }

  byId('serial-view-log').addEventListener('click', () => setView(false));
  byId('serial-view-wave').addEventListener('click', () => setView(true));
  byId('wave-wide').addEventListener('click', event => {
    const wide = panel.closest('.serial-workbench').classList.toggle('wave-wide');
    event.currentTarget.setAttribute('aria-pressed', String(wide));
    event.currentTarget.textContent = wide ? '并排' : '宽屏';
    schedule();
  });
  capture.addEventListener('click', () => {
    enabled = !enabled;
    parser.reset();
    capture.textContent = enabled ? '停止采集' : '开始采集';
    capture.setAttribute('aria-pressed', String(enabled));
    message.textContent = enabled ? '正在采集 FireWater 数值帧。' : '已停止采集。';
    schedule();
  });
  streamSelect.addEventListener('change', () => select(streamSelect.value));
  follow.addEventListener('change', schedule);
  byId('wave-window').addEventListener('change', () => {
    follow.checked = true;
    schedule();
  });
  yMode.addEventListener('change', () => {
    byId('wave-limits').hidden = yMode.value !== 'manual';
    schedule();
  });
  byId('wave-y-min').addEventListener('input', schedule);
  byId('wave-y-max').addEventListener('input', schedule);
  byId('wave-back').addEventListener('click', () => pan(-1));
  byId('wave-forward').addEventListener('click', () => pan(1));
  byId('wave-overview').addEventListener('click', () => {
    if (!rows.length) return;
    follow.checked = false;
    range = {min: rows[0].sample, max: rows[rows.length - 1].sample};
    schedule();
  });
  byId('wave-clear-cursors').addEventListener('click', clearCursors);
  byId('wave-reset').addEventListener('click', () => {
    const series = groups.get(selected);
    if (!series) return;
    series.buffer.length = 0;
    series.offset = series.count = 0;
    select(selected);
    message.textContent = '已清空当前数据流。';
  });

  byId('wave-demo').addEventListener('click', () => {
    if (!groups.get('demo')?.buffer.length) {
      const demo = new serialWaveData.Series('示例 · 三路信号');
      demo.names = ['正弦波', '调幅波', '阶跃'];
      demo.visible = [true, true, true];
      for (let i = 0; i < 900; i++) {
        const t = i / 32;
        demo.append([Math.sin(t), Math.sin(t * 2.2) * (0.4 + 0.25 * Math.cos(t / 3)),
          Math.floor(i / 50) % 2 * 0.5 - 0.25], i * 5);
      }
      addGroup('demo', demo);
      tableKey = chartKey = null;
    }
    select('demo');
    message.textContent = '正在查看示例数据。';
  });

  const fileInput = byId('wave-file');
  byId('wave-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('请先将 CSV 拆分成不超过 10 MB 的文件。');
      const series = serialWaveData.importCsv(await file.text(), 'CSV · ' + file.name);
      addGroup('csv', series);
      tableKey = chartKey = null;
      select('csv');
      message.textContent = '已导入 ' + series.buffer.length + ' 点，可通过缩放和游标回看。';
    } catch (problem) {
      message.textContent = problem.message;
    }
  });

  byId('wave-export').addEventListener('click', () => {
    const series = groups.get(selected);
    if (!series?.buffer.length) return;
    const file = new Blob([serialWaveData.exportCsv(series)], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'waveform-' + new Date().toISOString().replace(/[:.]/g, '-') + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  for (const event of ['pointerup', 'pointercancel']) {
    window.addEventListener(event, () => {
      if (!dragging) return;
      dragging = false;
      schedule();
    });
  }
  new ResizeObserver(schedule).observe(panel.closest('.serial-workbench'));
  new MutationObserver(schedule).observe(document.documentElement, {attributeFilter: ['theme']});
  return {receive(text) { if (enabled && text) parser.feed(text); }, reset: parser.reset};
}
