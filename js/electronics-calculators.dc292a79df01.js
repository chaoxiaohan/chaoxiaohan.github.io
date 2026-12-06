(() => {
  const formatter = new Intl.NumberFormat('zh-CN', {maximumSignificantDigits: 7});

  function amount(value, unit) {
    if (!Number.isFinite(value)) throw new Error('计算结果超出范围，请调整参数。');
    return `${formatter.format(value)} ${unit}`;
  }

  function bindCalculator(id, calculate) {
    const form = document.getElementById(id);
    if (!form) return;
    const error = form.querySelector('[data-error]');
    const results = form.querySelector('[data-results]');

    function run() {
      try {
        if (!form.checkValidity()) throw new Error('请填写有效参数，并检查数值范围。');
        const values = calculate(form.elements);
        Object.entries(values).forEach(([name, value]) => {
          results.querySelector(`[data-result="${name}"]`).textContent = value;
        });
        error.hidden = true;
        results.hidden = false;
      } catch (problem) {
        results.hidden = true;
        error.textContent = problem.message;
        error.hidden = false;
      }
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      run();
    });
    form.addEventListener('input', () => {
      results.hidden = true;
      error.hidden = true;
    });
    run();
  }

  function nextStandardResistor(minimum, series) {
    if (!Number.isFinite(minimum) || minimum <= 0) throw new Error('所需阻值超出计算范围。');
    const e24 = [100, 110, 120, 130, 150, 160, 180, 200, 220, 240, 270, 300,
      330, 360, 390, 430, 470, 510, 560, 620, 680, 750, 820, 910];
    const e96 = [100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130,
      133, 137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174,
      178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232,
      237, 243, 249, 255, 261, 267, 274, 280, 287, 294, 301, 309,
      316, 324, 332, 340, 348, 357, 365, 374, 383, 392, 402, 412,
      422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549,
      562, 576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732,
      750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953, 976];
    const scale = 10 ** Math.floor(Math.log10(minimum));
    const scaledMinimum = minimum / scale * 100;
    const preferred = series === 'E96' ? e96 : e24;
    const value = preferred.find(candidate => candidate >= scaledMinimum * (1 - 4 * Number.EPSILON));
    return ((value ?? 1000) / 100) * scale;
  }

  bindCalculator('adc-design', fields => {
    const input = fields.inputVoltage.valueAsNumber;
    const limit = fields.pinLimit.valueAsNumber;
    const lower = fields.lower.valueAsNumber;
    const tolerance = fields.tolerance.valueAsNumber / 100;
    if (limit <= 0 || input <= limit || lower <= 0 || tolerance >= 1) {
      throw new Error('输入上限须大于 ADC 目标上限，两者与下臂阻值须为正，容差须小于 100%。');
    }

    const minimumUpper = lower * (input / limit - 1) * (1 + tolerance) / (1 - tolerance);
    const upper = nextStandardResistor(minimumUpper, fields.series.value);
    const nominal = input / (1 + upper / lower);
    const maximum = input / (1 + (upper / lower) * (1 - tolerance) / (1 + tolerance));
    return {
      upper: amount(upper, 'kΩ'),
      lower: amount(lower, 'kΩ'),
      nominal: amount(nominal, 'V'),
      maximum: amount(maximum, 'V'),
      impedance: amount(lower / (1 + lower / upper), 'kΩ')
    };
  });

  bindCalculator('adc-read', fields => {
    const upper = fields.upper.valueAsNumber;
    const lower = fields.lower.valueAsNumber;
    const reference = fields.reference.valueAsNumber;
    const code = fields.code.valueAsNumber;
    const maximumCode = 2 ** Number(fields.bits.value) - 1;
    if (lower <= 0 || reference <= 0) throw new Error('下臂阻值和参考电压须大于 0。');
    if (code > maximumCode) throw new Error(`当前位数的原始读数范围为 0 至 ${maximumCode}。`);
    const pin = reference * (code / maximumCode);
    const gain = 1 + upper / lower;
    return {pin: amount(pin, 'V'), input: amount(pin * gain, 'V'), step: amount(reference * gain / maximumCode * 1000, 'mV')};
  });

  bindCalculator('pcb-trace', fields => {
    const length = fields.traceLength.valueAsNumber * (fields.roundTrip.checked ? 2 : 1) / 1000;
    const width = fields.width.valueAsNumber / 1000;
    const thickness = fields.thickness.valueAsNumber / 1000000;
    const current = fields.current.valueAsNumber;
    if (width <= 0 || thickness <= 0) throw new Error('线宽和铜厚须大于 0。');
    const resistivity = 1.724e-8 * (1 + 0.00393 * (fields.temperature.valueAsNumber - 20));
    const resistance = resistivity * length / (width * thickness);
    return {
      resistance: amount(resistance * 1000, 'mΩ'),
      voltage: amount(resistance * current * 1000, 'mV'),
      power: amount(resistance * current ** 2 * 1000, 'mW')
    };
  });

  bindCalculator('base-converter', fields => {
    const base = fields.base.value;
    const input = fields.value.value.replace(/[\s_]/g, '').toLowerCase();
    const negative = input.startsWith('-');
    let digits = input.replace(/^[+-]/, '');
    const prefix = {2: '0b', 8: '0o', 10: '', 16: '0x'}[base];
    if (prefix && digits.startsWith(prefix)) digits = digits.slice(prefix.length);
    const valid = {2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[\da-f]+$/}[base];
    if (!valid.test(digits)) throw new Error('输入含有当前进制不允许的字符。');
    const magnitude = BigInt(prefix + digits);
    const value = negative ? -magnitude : magnitude;
    return {binary: value.toString(2), octal: value.toString(8), decimal: value.toString(10), hex: value.toString(16).toUpperCase()};
  });
})();
