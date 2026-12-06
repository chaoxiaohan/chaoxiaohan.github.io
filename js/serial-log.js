function makeSerialLog() {
  const log = document.getElementById('serial-rx');
  const mode = document.getElementById('serial-rx-mode');
  const showTime = document.getElementById('serial-time');
  const autoScroll = document.getElementById('serial-scroll');
  const pause = document.getElementById('serial-pause');
  const save = document.getElementById('serial-save');
  const clear = document.getElementById('serial-clear');
  const note = document.getElementById('serial-log-note');
  const rx = document.getElementById('serial-rx-count');
  const tx = document.getElementById('serial-tx-count');
  const records = [];
  let buffered = 0;
  let receiveCount = 0;
  let sendCount = 0;
  let truncated = false;
  let paused = false;
  let frame;

  function formatLog() {
    return records.map(record => {
      let value = record.text;
      if (mode.value === 'hex') {
        if (record.hex === undefined) {
          record.hex = Array.from(record.bytes, byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
        }
        value = record.hex;
      }
      if (!value) return '';
      if (showTime.checked) return `[${record.time}] ${value}${value.endsWith('\n') ? '' : '\n'}`;
      return mode.value === 'hex' ? value + ' ' : value;
    }).join('');
  }

  function refresh() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      rx.textContent = receiveCount.toLocaleString('zh-CN');
      tx.textContent = sendCount.toLocaleString('zh-CN');
      save.disabled = clear.disabled = records.length === 0;
      note.hidden = !truncated;
      if (paused) return;
      const scroll = log.scrollTop;
      log.value = formatLog();
      log.scrollTop = autoScroll.checked ? log.scrollHeight : scroll;
    });
  }

  function receive(bytes, text) {
    receiveCount += bytes.length;
    if (!bytes.length && !text) return;
    const limit = 65536;
    if (bytes.length > limit) {
      bytes = bytes.slice(-limit);
      text = new TextDecoder().decode(bytes);
      truncated = true;
    }
    const now = new Date();
    const time = now.toTimeString().slice(0, 8) + '.' + String(now.getMilliseconds()).padStart(3, '0');
    records.push({bytes, text, time});
    buffered += bytes.length;
    while (buffered > limit || records.length > 4096) {
      buffered -= records.shift().bytes.length;
      truncated = true;
    }
    refresh();
  }

  function sent(bytes) {
    sendCount += bytes;
    refresh();
  }

  for (const control of [mode, showTime, autoScroll]) control.addEventListener('change', refresh);
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? '恢复显示' : '暂停';
    pause.setAttribute('aria-pressed', String(paused));
    refresh();
  });
  clear.addEventListener('click', () => {
    records.length = 0;
    buffered = 0;
    truncated = false;
    log.value = '';
    refresh();
  });
  document.getElementById('serial-reset-count').addEventListener('click', () => {
    receiveCount = sendCount = 0;
    refresh();
  });
  save.addEventListener('click', () => {
    const file = new Blob([formatLog()], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'serial-' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {receive, sent};
}
