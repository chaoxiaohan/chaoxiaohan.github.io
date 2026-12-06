const serialWaveData = (() => {
  function number(text) {
    const value = text.trim();
    return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN;
  }

  class Series {
    constructor(name, capacity = 12000) {
      this.name = name;
      this.capacity = capacity;
      this.buffer = [];
      this.offset = 0;
      this.count = 0;
      this.names = [];
      this.visible = [];
    }

    append(values, time, sample = this.count + 1) {
      while (this.names.length < values.length) {
        this.names.push('CH' + this.names.length);
        this.visible.push(true);
      }
      const row = {sample, time, values};
      if (this.buffer.length < this.capacity) {
        this.buffer.push(row);
      } else {
        this.buffer[this.offset] = row;
        this.offset = (this.offset + 1) % this.capacity;
      }
      this.count = sample;
    }

    rows() {
      return this.buffer.slice(this.offset).concat(this.buffer.slice(0, this.offset));
    }
  }

  function fireWater(onFrame, onSkip) {
    let pending = '';
    let oversized = false;

    function feed(text) {
      const fragments = text.split('\n');
      fragments.forEach((part, index) => {
        const complete = index < fragments.length - 1;
        if (!oversized) {
          pending += part;
          if (pending.length > 4096) {
            pending = '';
            oversized = true;
          }
        }
        if (!complete) return;
        const line = pending.trim();
        if (oversized) {
          onSkip();
        } else if (line) {
          const split = line.lastIndexOf(':');
          const name = line.slice(0, Math.max(0, split)).trim().slice(0, 64) || '默认';
          const values = line.slice(split + 1).split(',').map(number);
          if (name.toLowerCase() === 'image' || values.length > 16 || values.some(value => !Number.isFinite(value))) {
            onSkip();
          } else {
            onFrame(name, values);
          }
        }
        pending = '';
        oversized = false;
      });
    }

    return {feed, reset() { pending = ''; oversized = false; }};
  }

  function csvCells(line) {
    const fields = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && quoted && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === ',' && !quoted) {
        fields.push(field);
        field = '';
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('CSV 引号未闭合。');
    fields.push(field);
    return fields;
  }

  function importCsv(source, name) {
    const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
    if (!lines.length) throw new Error('CSV 没有数据。');
    const first = csvCells(lines[0]);
    const withHeader = first.some(cell => !Number.isFinite(number(cell)));
    const recorded = withHeader && first[0] === 'sample' && first[1] === 'received_ms';
    const channels = first.length - (recorded ? 2 : 0);
    if (channels < 1 || channels > 16) throw new Error('CSV 需要 1–16 列数值通道。');
    const series = new Series(name);
    if (withHeader) {
      series.names = first.slice(recorded ? 2 : 0).map((cell, i) => cell.trim().slice(0, 48) || 'CH' + i);
      series.visible = series.names.map(() => true);
    }

    for (let i = withHeader ? 1 : 0; i < lines.length; i++) {
      const cells = csvCells(lines[i]);
      const sample = recorded ? number(cells[0]) : series.count + 1;
      const time = recorded && cells[1] ? number(cells[1]) : null;
      const samples = cells.slice(recorded ? 2 : 0);
      const values = samples.map(cell => cell.trim() ? number(cell) : null);
      if (samples.length !== channels || !Number.isSafeInteger(sample) || sample <= series.count ||
          (time !== null && !Number.isFinite(time)) || values.some(value => value !== null && !Number.isFinite(value))) {
        throw new Error(`CSV 第 ${i + 1} 行的数据无效。`);
      }
      series.append(values, time, sample);
    }
    if (!series.buffer.length) throw new Error('CSV 没有样本。');
    return series;
  }

  function exportCsv(series) {
    const names = series.names.map(name => {
      const safe = /^[\s=+@-]/.test(name) ? "'" + name : name;
      return '"' + safe.replace(/"/g, '""') + '"';
    });
    const lines = ['sample,received_ms,' + names.join(',')];
    for (const row of series.rows()) {
      const cells = names.map((_, i) => row.values[i] ?? '');
      lines.push([row.sample, row.time ?? '', ...cells].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  return {Series, fireWater, importCsv, exportCsv};
})();
