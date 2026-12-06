function findTimerParameters(clock, target, maxTicks) {
  let best;
  let smallestError = Infinity;

  for (let divider = 1; divider <= 65536; divider++) {
    const idealTicks = clock / divider / target;
    const lowerTicks = Math.max(2, Math.min(maxTicks, Math.floor(idealTicks)));
    const upperTicks = Math.max(2, Math.min(maxTicks, Math.ceil(idealTicks)));

    // The closest frequency comes from one of the two adjacent counter periods.
    for (const ticks of lowerTicks === upperTicks ? [lowerTicks] : [upperTicks, lowerTicks]) {
      const frequency = clock / (divider * ticks);
      const error = Math.abs(frequency - target);
      if (error < smallestError) {
        smallestError = error;
        best = {prescaler: divider - 1, reload: ticks - 1, frequency};
      }
    }

    // At equal error, a smaller prescaler gives finer duty-cycle resolution.
    if (smallestError === 0) break;
  }

  return best;
}

const pwmForm = document.getElementById('pwm-form');
const pwmResult = document.getElementById('pwm-result');
const pwmError = document.getElementById('pwm-error');
const pwmNumber = new Intl.NumberFormat('zh-CN', {maximumSignificantDigits: 10});

function updateTimerParameters() {
  const clock = pwmForm.elements.clock.valueAsNumber * 1000000;
  const target = pwmForm.elements.frequency.valueAsNumber;
  const maxTicks = 2 ** Number(pwmForm.elements.counterBits.value);
  const minFrequency = clock / (65536 * maxTicks);
  const maxFrequency = clock / 2;

  let problem = '';
  if (!Number.isFinite(clock) || clock <= 0 || !Number.isFinite(target) || target <= 0) {
    problem = '请输入大于 0 的定时器时钟和目标频率。';
  } else if (target < minFrequency || target > maxFrequency) {
    problem = `该时钟和位宽支持 ${pwmNumber.format(minFrequency)} 至 ${pwmNumber.format(maxFrequency)} Hz（ARR ≥ 1）。`;
  }

  pwmError.textContent = problem;
  pwmError.hidden = !problem;
  pwmResult.hidden = Boolean(problem);
  if (problem) return;

  const parameters = findTimerParameters(clock, target, maxTicks);
  const relativeError = (parameters.frequency - target) / target * 100;

  pwmResult.querySelector('[data-result="prescaler"]').textContent = parameters.prescaler;
  pwmResult.querySelector('[data-result="reload"]').textContent = parameters.reload;
  pwmResult.querySelector('[data-result="frequency"]').textContent = `${pwmNumber.format(parameters.frequency)} Hz`;
  pwmResult.querySelector('[data-result="error"]').textContent = `${pwmNumber.format(relativeError || 0)}%`;
}

pwmForm.addEventListener('submit', event => {
  event.preventDefault();
  updateTimerParameters();
});
updateTimerParameters();
