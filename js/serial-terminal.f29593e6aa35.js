(() => {
  const serial = window.isSecureContext ? navigator.serial : undefined;
  const connectForm = document.getElementById('serial-connect');
  const settings = document.getElementById('serial-settings');
  const openButton = document.getElementById('serial-open');
  const closeButton = document.getElementById('serial-close');
  const sendForm = document.getElementById('serial-send');
  const sendButton = document.getElementById('serial-write');
  const receiveLog = makeSerialLog();
  const waveform = makeSerialWaveform();
  const status = document.getElementById('serial-status');
  const state = document.getElementById('serial-state');
  const repeatButton = document.getElementById('serial-repeat');
  const interval = document.getElementById('serial-interval');
  const preview = document.getElementById('serial-preview');
  const historySelect = document.getElementById('serial-history');
  const history = [];
  let active;
  let repeating;
  let changingPort = false;

  function updateControls() {
    openButton.disabled = !serial || changingPort || Boolean(active);
    settings.disabled = openButton.disabled;
    closeButton.disabled = changingPort || !active;
    const busy = changingPort || !active || Boolean(active.writer);
    sendButton.disabled = busy || Boolean(repeating);
    repeatButton.disabled = !repeating && busy;
    interval.disabled = Boolean(repeating);
    repeatButton.textContent = repeating ? '停止定时发送' : '定时发送';
    repeatButton.setAttribute('aria-pressed', String(Boolean(repeating)));
    state.dataset.state = changingPort ? 'busy' : active ? 'open' : 'idle';
    state.textContent = changingPort ? '连接处理中' : active ? '已连接' : '未连接';
  }

  async function read(connection) {
    const decoder = new TextDecoder();
    const {port} = connection;
    while (active === connection && port.readable) {
      const stream = port.readable;
      let reader;
      try {
        reader = stream.getReader();
        connection.reader = reader;
        while (active === connection) {
          const {value, done} = await reader.read();
          if (done || active !== connection) break;

          const text = decoder.decode(value, {stream: true});
          receiveLog.receive(value, text);
          waveform.receive(text);
        }
        if (active === connection) {
          receiveLog.receive(new Uint8Array(), decoder.decode());
          waveform.reset();
        }
        break;
      } catch (problem) {
        if (active === connection) {
          receiveLog.receive(new Uint8Array(), decoder.decode());
          waveform.reset();
          status.textContent = problem.name === 'NetworkError'
            ? '串口接收中断，请检查设备连接。'
            : `接收异常（${problem.name}）。`;
        }
        // Web Serial supplies a new readable stream after recoverable receive errors.
        if (port.readable === stream) break;
      } finally {
        if (reader) reader.releaseLock();
        connection.reader = null;
      }
    }
  }

  async function close(connection, message) {
    if (!connection || changingPort || active !== connection) return;
    stopRepeating();
    waveform.reset();
    active = null;
    changingPort = true;
    status.textContent = '正在断开串口…';
    updateControls();

    const {port} = connection;
    port.removeEventListener('disconnect', connection.disconnect);
    try {
      await Promise.allSettled([connection.reader?.cancel(), connection.writer?.abort()]);
      await Promise.allSettled([connection.reading, connection.writing]);
      await port.close();
      status.textContent = message;
    } catch (problem) {
      if (port.readable || port.writable) {
        status.textContent = `关闭串口失败（${problem.name}）。`;
        active = connection;
        port.addEventListener('disconnect', connection.disconnect);
        connection.reading = read(connection);
      } else {
        status.textContent = message;
      }
    } finally {
      changingPort = false;
      updateControls();
    }
  }

  connectForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!serial || changingPort || active) return;

    const fields = connectForm.elements;
    const baudRate = fields.baudRate.valueAsNumber;
    const options = {
      baudRate,
      dataBits: Number(fields.dataBits.value),
      stopBits: Number(fields.stopBits.value),
      parity: fields.parity.value,
      flowControl: fields.flowControl.value
    };

    changingPort = true;
    updateControls();
    status.textContent = '正在选择串口…';
    try {
      const port = await serial.requestPort();
      await port.open(options);
      const connection = {port};
      connection.disconnect = () => close(connection, '设备已断开。');
      port.addEventListener('disconnect', connection.disconnect);
      active = connection;
      status.textContent = `已连接 · ${baudRate} baud`;
      connection.reading = read(connection);
    } catch (problem) {
      status.textContent = problem.name === 'NotFoundError'
        ? '未选择串口。'
        : `连接失败（${problem.name}）。请检查串口是否被其他程序占用。`;
    } finally {
      changingPort = false;
      updateControls();
    }
  });

  function lineEnding(fields) {
    return {none: '', lf: '\n', cr: '\r', crlf: '\r\n'}[fields.ending.value];
  }

  function encode(fields) {
    const encoder = new TextEncoder();
    const ending = lineEnding(fields);
    const message = fields.message.value;

    if (fields.mode.value === 'text') return encoder.encode(message + ending);

    const hex = message.replace(/[\s,]+/g, '');
    if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) {
      throw new Error('HEX 格式要求每个字节是两位十六进制字符，例如 01 02 FF。');
    }
    const values = (hex.match(/../g) || []).map(byte => parseInt(byte, 16));
    return Uint8Array.from([...values, ...encoder.encode(ending)]);
  }

  function draft() {
    const fields = sendForm.elements;
    return {message: fields.message.value, mode: fields.mode.value, ending: fields.ending.value};
  }

  function updatePreview() {
    try {
      const fields = sendForm.elements;
      const tail = Array.from(lineEnding(fields), char => char.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(' ');
      preview.textContent = encode(fields).length + ' 字节' + (tail ? ' · 行尾 ' + tail : '');
    } catch {
      preview.textContent = 'HEX 格式无效';
    }
  }

  function remember(entry) {
    if (entry.message.length > 16384) return;
    const previous = history.findIndex(item =>
      item.message === entry.message && item.mode === entry.mode && item.ending === entry.ending);
    if (previous !== -1) history.splice(previous, 1);
    history.unshift(entry);
    history.splice(8);
    const entries = history.map((item, index) => {
      const sample = item.message.trim().replace(/\s+/g, ' ').slice(0, 48) || '仅换行';
      return new Option(`${item.mode === 'hex' ? 'HEX' : '文本'} · ${sample}`, index);
    });
    historySelect.replaceChildren(new Option('选择一条记录', ''), ...entries);
    historySelect.disabled = false;
  }

  historySelect.addEventListener('change', () => {
    if (!historySelect.value) return;
    const entry = history[Number(historySelect.value)];
    const fields = sendForm.elements;
    fields.message.value = entry.message;
    fields.mode.value = entry.mode;
    fields.ending.value = entry.ending;
    historySelect.value = '';
    updatePreview();
  });

  async function write(connection, data) {
    const writer = connection.port.writable?.getWriter();
    if (!writer) throw new Error('串口当前不可写。');
    connection.writer = writer;
    updateControls();
    try {
      connection.writing = writer.write(data);
      await connection.writing;
      receiveLog.sent(data.length);
    } finally {
      writer.releaseLock();
      connection.writer = null;
      connection.writing = null;
      updateControls();
    }
  }

  function payload() {
    const data = encode(sendForm.elements);
    if (!data.length) throw new Error('请填写发送内容或选择换行方式。');
    return data;
  }

  sendForm.addEventListener('input', updatePreview);
  sendForm.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !sendButton.disabled) {
      event.preventDefault();
      sendForm.requestSubmit(sendButton);
    }
  });
  sendForm.addEventListener('submit', async event => {
    event.preventDefault();
    const connection = active;
    if (changingPort || !connection || connection.writer || repeating) return;
    try {
      const data = payload();
      const entry = draft();
      await write(connection, data);
      if (active === connection) {
        remember(entry);
        status.textContent = `已发送 ${data.length} 字节。`;
      }
    } catch (problem) {
      if (active === connection) status.textContent = problem.message || '发送失败。';
    }
  });

  function stopRepeating() {
    if (!repeating) return;
    clearTimeout(repeating.timer);
    repeating = null;
    updateControls();
  }

  repeatButton.addEventListener('click', () => {
    if (repeating) {
      stopRepeating();
      status.textContent = '定时发送已停止。';
      return;
    }
    const connection = active;
    if (changingPort || !connection || connection.writer || !interval.reportValidity()) return;
    try {
      const data = payload();
      const entry = draft();
      const delay = interval.valueAsNumber;
      const run = {remembered: false};
      repeating = run;
      status.textContent = '正在定时发送启动时的内容。';
      updateControls();

      async function tick() {
        if (repeating !== run || active !== connection) return;
        try {
          await write(connection, data);
          if (repeating !== run) return;
          if (!run.remembered) {
            remember(entry);
            run.remembered = true;
          }
          run.timer = setTimeout(tick, delay);
        } catch (problem) {
          if (repeating !== run) return;
          stopRepeating();
          status.textContent = problem.message || '定时发送失败。';
        }
      }

      tick();
    } catch (problem) {
      status.textContent = problem.message || '定时发送失败。';
    }
  });

  closeButton.addEventListener('click', () => close(active, '串口已断开。'));
  if (!serial) status.textContent = '当前环境不支持 Web Serial。请使用桌面 Chrome 或 Edge，并通过 HTTPS 或 localhost 打开。';
  updatePreview();
  updateControls();
})();
