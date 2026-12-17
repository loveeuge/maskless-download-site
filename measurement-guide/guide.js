(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  // Keep the compatible storage schema so saved measurements survive doc updates.
  const key = 'maskless-215-scale-guide-v1';
  const numericInputs = [...document.querySelectorAll('.numeric')];
  const fieldIds = [...numericInputs.map(e => e.id), 'lens-note', 'fit-layer'];
  const checks = [...document.querySelectorAll('[data-check]')];
  const state = { mode: 'direct', x: null, y: null, rawX: null, rawY: null, valid: false };
  const layers = { '1': { width: 1717, height: 1717 }, '3': { width: 291.732775, height: 66.967206 }, '4': { width: 439.907, height: 106.132 } };
  const fmt = (n, digits = 3) => Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: digits }) : '—';
  const nval = element => element.value.trim() === '' ? null : Number(element.value.trim());
  let toastTimer;

  function fitResultNumbers() {
    for (const id of ['result-x', 'result-y']) {
      const el = $(id);
      el.style.fontSize = '';
      el.style.whiteSpace = 'nowrap';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 1 && size > 16) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    }
  }

  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4300);
  }
  function persist() {
    const fields = Object.fromEntries(fieldIds.map(id => [id, $(id).value]));
    try { localStorage.setItem(key, JSON.stringify({ fields, mode: state.mode, checks: checks.filter(e => e.checked).map(e => e.dataset.check) })); } catch (_) { /* Local storage may be unavailable for local documents. */ }
  }
  function restore() {
    try {
      const data = JSON.parse(localStorage.getItem(key) || 'null');
      if (!data || typeof data !== 'object') return;
      for (const id of fieldIds) if (typeof data.fields?.[id] === 'string' && data.fields[id].length <= 200) $(id).value = data.fields[id];
      if (data.mode === 'camera') state.mode = 'camera';
      for (const input of checks) input.checked = Array.isArray(data.checks) && data.checks.includes(input.dataset.check);
    } catch (_) { /* Invalid local data never blocks the guide. */ }
  }
  function read(id, options = {}) {
    const input = $(id);
    const value = nval(input);
    const blank = value === null;
    const valid = (blank && options.optional) || (value !== null && Number.isFinite(value) && (options.signed || value > 0));
    input.setAttribute('aria-invalid', String(!valid));
    if (!valid) throw new Error(options.message || '간격과 실제 길이는 0보다 큰 숫자로 입력하세요. 소수점은 점(.)을 사용합니다.');
    return value;
  }
  function directAxis(axis, gap) {
    const values = [1, 2, 3].map(index => read(`length-${axis}-${index}`, { optional: true })).filter(value => value !== null);
    if (!values.length) throw new Error('X와 Y의 실제 길이를 각각 한 번 이상 입력하세요.');
    const average = values.reduce((a, b) => a + b, 0) / values.length;
    const spanPercent = values.length > 1 ? (Math.max(...values) - Math.min(...values)) / average * 100 : null;
    return { scale: average / gap, count: values.length, spanPercent };
  }
  function cameraScales(gapX, gapY) {
    const cx = read('ref-um-x') / read('ref-px-x');
    const cy = read('ref-um-y') / read('ref-px-y');
    const dx1 = read('camera-x-dx', { signed: true });
    const dy1 = read('camera-x-dy', { signed: true });
    const dx2 = read('camera-y-dx', { signed: true });
    const dy2 = read('camera-y-dy', { signed: true });
    const lx = Math.hypot(dx1 * cx, dy1 * cy);
    const ly = Math.hypot(dx2 * cx, dy2 * cy);
    if (!(lx > 0 && ly > 0)) throw new Error('각 DLP 축의 두 중심은 서로 다른 카메라 좌표여야 합니다. Δx와 Δy가 모두 0이면 길이를 계산할 수 없습니다.');
    $('camera-derived').textContent = `카메라 X ${fmt(cx, 6)} / Y ${fmt(cy, 6)} µm/camera px → 실제 길이 X ${fmt(lx)} / Y ${fmt(ly)} µm`;
    return [lx / gapX, ly / gapY];
  }
  function renderFit() {
    const layer = layers[$('fit-layer').value] || layers['1'];
    $('layer-size').textContent = `${fmt(layer.width)} × ${fmt(layer.height)} µm`;
    if (!state.valid) {
      $('field-size').textContent = '유효한 배율을 먼저 계산하세요';
      $('fit-status').textContent = '계산값 없음';
      $('fit-status').dataset.state = 'invalid';
      for (const id of ['fit-frame', 'fit-pattern']) $(id).setAttribute('width', '0');
      return;
    }
    const width = state.x * 1920;
    const height = state.y * 1080;
    $('field-size').textContent = `${fmt(width)} × ${fmt(height)} µm`;
    const totalWidth = Math.max(width, layer.width), totalHeight = Math.max(height, layer.height);
    const scale = Math.min(500 / totalWidth, 230 / totalHeight);
    const draw = (id, w, h) => {
      const el = $(id);
      for (const [name, value] of Object.entries({ x: 280 - w * scale / 2, y: 140 - h * scale / 2, width: w * scale, height: h * scale })) el.setAttribute(name, value.toFixed(3));
    };
    draw('fit-frame', width, height);
    draw('fit-pattern', layer.width, layer.height);
    const fit = width >= layer.width && height >= layer.height;
    $('fit-status').dataset.state = fit ? 'fit' : 'crop';
    $('fit-status').textContent = fit ? '외곽 크기는 프레임 안에 들어옵니다. 미세 패턴과 실제 광학 치수는 별도로 확인하세요.' : `일부가 잘립니다. ${width < layer.width ? `가로 범위 ${fmt(width)} µm < 설계 ${fmt(layer.width)} µm. ` : ''}${height < layer.height ? `세로 범위 ${fmt(height)} µm < 설계 ${fmt(layer.height)} µm.` : ''}`;
  }
  function calculate() {
    for (const input of numericInputs) input.removeAttribute('aria-invalid');
    try {
      const gapX = read('gap-x'), gapY = read('gap-y');
      let x, y;
      if (state.mode === 'direct') {
        const ax = directAxis('x', gapX), ay = directAxis('y', gapY);
        x = ax.scale; y = ay.scale;
        const describe = (name, axis) => `${name}: ${axis.count}회${axis.spanPercent === null ? ' · 반복 측정 권장' : ` · 범위/평균 ${fmt(axis.spanPercent, 3)}%`}`;
        $('spread-info').textContent = `${describe('X', ax)} / ${describe('Y', ay)}. 허용오차는 장비·공정 기준으로 판단합니다.`;
      } else {
        [x, y] = cameraScales(gapX, gapY);
        $('spread-info').textContent = '기준자 길이와 원본 카메라 좌표로 환산한 1회 값입니다. 다른 길이와 위치에서도 확인하세요.';
      }
      if (![x, y].every(v => Number.isFinite(v) && v >= 0.000001 && v <= 1000000)) throw new Error('계산값이 프로그램 입력 범위 0.000001~1000000 µm/px를 벗어났습니다. 단위와 픽셀 수를 확인하세요.');
      state.rawX = x; state.rawY = y;
      state.x = Number(x.toFixed(6)); state.y = Number(y.toFixed(6)); state.valid = true;
      for (const axis of ['x', 'y']) {
        $(`result-${axis}`).textContent = state[axis].toFixed(6);
        $(`save-${axis}`).textContent = state[axis].toFixed(6);
      }
      $('calc-error').hidden = true;
      $('copy-scales').disabled = false;
      $('download-record').disabled = false;
    } catch (error) {
      state.valid = false; state.x = null; state.y = null;
      $('calc-error').textContent = error.message;
      $('calc-error').hidden = false;
      for (const axis of ['x', 'y']) { $(`result-${axis}`).textContent = '—'; $(`save-${axis}`).textContent = '측정값 확인 필요'; }
      $('spread-info').textContent = '유효하지 않은 값은 프로그램에 입력하지 마세요.';
      $('camera-derived').textContent = '';
      $('copy-scales').disabled = true;
      $('download-record').disabled = true;
    }
    renderFit();
    requestAnimationFrame(fitResultNumbers);
  }
  function setMode(mode, save = true) {
    state.mode = mode;
    $('mode-direct').setAttribute('aria-pressed', String(mode === 'direct'));
    $('mode-camera').setAttribute('aria-pressed', String(mode === 'camera'));
    $('direct-panel').hidden = mode !== 'direct';
    $('camera-panel').hidden = mode !== 'camera';
    calculate();
    if (save) persist();
  }
  function updateChecklist() {
    const count = checks.filter(e => e.checked).length;
    $('check-progress').textContent = `${count} / ${checks.length} 확인`;
    $('check-state').textContent = count === checks.length ? '8개 항목을 기록했습니다. 실제 상태 확인과 Start는 장비 프로그램에서 별도로 진행합니다. 이 체크는 안전 인증이 아닙니다.' : '체크는 작업 기록입니다. 이 설명서는 실제 장비 상태를 검사하거나 Start를 실행하지 않습니다.';
  }
  function downloadJson(data, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  restore();
  const patternDownload = document.querySelector('a[href="assets/dlp_1920x1080_9point_raw.png"]');
  if (patternDownload && typeof window.MASKLESS_CALIBRATION_PATTERN === 'string') {
    patternDownload.href = window.MASKLESS_CALIBRATION_PATTERN;
    patternDownload.download = 'dlp_1920x1080_9point_raw.png';
  }
  const metadataDownload = document.querySelector('a[href="assets/calibration_pattern_metadata.json"]');
  if (metadataDownload && window.MASKLESS_CALIBRATION_METADATA) {
    metadataDownload.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(window.MASKLESS_CALIBRATION_METADATA, null, 2));
    metadataDownload.download = 'calibration_pattern_metadata.json';
  }
  setMode(state.mode, false);
  updateChecklist();
  for (const input of numericInputs) input.addEventListener('input', () => { calculate(); persist(); });
  $('lens-note').addEventListener('input', persist);
  $('fit-layer').addEventListener('change', () => { renderFit(); persist(); });
  $('mode-direct').addEventListener('click', () => setMode('direct'));
  $('mode-camera').addEventListener('click', () => setMode('camera'));
  for (const input of checks) input.addEventListener('change', () => { updateChecklist(); persist(); });
  $('copy-scales').addEventListener('click', async () => {
    if (!state.valid) return;
    const text = `um/px X: ${state.x.toFixed(6)}\num/px Y: ${state.y.toFixed(6)}`;
    try { await navigator.clipboard.writeText(text); toast('X/Y 배율을 복사했습니다. 현재 렌즈의 Save Scale에 직접 입력하세요.'); }
    catch (_) { toast('브라우저에서 복사를 허용하지 않습니다. 표시된 X/Y 숫자를 선택해 복사하세요.'); }
  });
  $('download-record').addEventListener('click', () => {
    if (!state.valid) return;
    const date = new Date();
    const record = {
      record_type: 'measurement_notes_not_a_maskless_import_profile', program_version: '2.1.7',
      recorded_at_kst: date.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
      optical_conditions: $('lens-note').value, method: state.mode,
      measurements: Object.fromEntries(numericInputs.map(e => [e.id, e.value])),
      raw_um_per_dlp_px: { x: state.rawX, y: state.rawY },
      application_um_per_dlp_px: { x: state.x, y: state.y },
      output_frame_um: { width: state.x * 1920, height: state.y * 1080 },
      hardware_verified: false,
    };
    const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(date).replaceAll('-', '');
    downloadJson(record, `maskless_scale_measurement_${stamp}.json`);
  });
  const counts = { 1: 437, 3: 4, 4: 2 };
  for (const button of document.querySelectorAll('[data-shot]')) button.addEventListener('click', () => {
    const layer = button.dataset.shot;
    for (const other of document.querySelectorAll('[data-shot]')) other.setAttribute('aria-pressed', String(other === button));
    $('layer-shot').src = `assets/layer_${layer}_preview.png`;
    $('layer-shot').alt = `Layer ${layer}, 유효 도형 ${counts[layer]}개의 실제 GDS Import Settings 화면`;
  });
  $('open-shot').addEventListener('click', () => {
    $('dialog-image').src = $('layer-shot').src;
    $('dialog-image').alt = $('layer-shot').alt;
    $('dialog-title').textContent = $('layer-shot').alt;
    $('shot-dialog').showModal();
  });
  $('close-shot').addEventListener('click', () => $('shot-dialog').close());
  $('shot-dialog').addEventListener('click', e => {
    const rect = $('shot-dialog').getBoundingClientRect();
    if (e.target === $('shot-dialog') && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) $('shot-dialog').close();
  });
  $('print-guide').addEventListener('click', () => window.print());
  window.addEventListener('resize', fitResultNumbers);
  $('chapter-select').addEventListener('change', e => { location.hash = e.target.value; });
  const chapters = [...document.querySelectorAll('section.chapter:not(.extra)')];
  const observer = new IntersectionObserver(entries => {
    const entering = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!entering) return;
    for (const anchor of document.querySelectorAll('#chapter-nav a')) {
      const active = anchor.hash === `#${entering.target.id}`;
      anchor.classList.toggle('active', active);
      if (active) anchor.setAttribute('aria-current', 'location'); else anchor.removeAttribute('aria-current');
    }
    $('chapter-select').value = entering.target.id;
  }, { rootMargin: '-90px 0px -65% 0px', threshold: 0 });
  for (const chapter of chapters) observer.observe(chapter);
  if (window.lucide) window.lucide.createIcons({ attrs: { 'stroke-width': 1.7 } });
})();
