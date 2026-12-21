const $ = (id) => document.getElementById(id);
const labels = { valid_action: '首次有效行动', failure: '发生失败', retry: '开始重试', explanation: '因果解释评分' };
const eventButtons = [...document.querySelectorAll('[data-event]')];
let startedAt = null;
let startedWallTime = null;
let events = [];
let explanationCorrect = null;
let finished = null;
let timer;
const rubricLabels = ['找到关键证据', '解释因果关系', '选择适当处置', '用同工况复测验证'];
const rubrics = [...document.querySelectorAll('.rubric')];
for (const rubric of rubrics) {
  rubricLabels.forEach((label, index) => {
    const row = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.item = PCWorldStudy.ASSESSMENT_ITEMS[index];
    row.append(input, ' ' + label);
    rubric.append(row);
  });
}
function assessment(rubric) { return [...rubric.querySelectorAll('input')].map((input) => input.checked); }

function elapsed() { return startedAt === null ? 0 : Math.round(performance.now() - startedAt); }
function status(message) { $('status').textContent = message; }
function render() {
  const active = startedAt !== null && finished === null;
  const has = (type) => events.some((event) => event.type === type);
  for (const button of eventButtons) {
    const type = button.dataset.event;
    button.disabled = !active || (type === 'valid_action' ? has(type) : type === 'failure' ? !has('valid_action') : !has('failure'));
  }
  for (const id of ['phase', 'code', 'generate', 'consent', 'start']) $(id).disabled = active || Boolean(finished);
  $('pre-assessment').hidden = $('phase').value !== 'baseline';
  $('pre-assessment').disabled = !$('consent').checked || active || Boolean(finished);
  $('post-assessment').disabled = !active || $('outcome').value === 'abandoned';
  for (const id of ['outcome', 'intent', 'finish']) $(id).disabled = !active;
  $('independent').disabled = !active || $('outcome').value === 'abandoned';
  $('explanation').disabled = !active || !has('valid_action') || has('explanation');
  $('record-explanation').disabled = $('explanation').disabled || !$('explanation').value;
  $('undo').disabled = !active || !events.length;
  $('export').disabled = !finished;
  $('reset').disabled = !finished;
  $('events').replaceChildren(...events.map((event) => {
    const li = document.createElement('li');
    li.textContent = labels[event.type] + ' · ' + (event.atMs / 1000).toFixed(1) + ' 秒';
    return li;
  }));
}
function tick() {
  const seconds = Math.floor(elapsed() / 1000);
  $('clock').textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
function record(type) {
  events.push({ type, atMs: elapsed() });
  render();
}
$('generate').addEventListener('click', () => {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  $('code').value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
});
$('code').addEventListener('input', () => { $('code').value = $('code').value.toUpperCase(); });
$('phase').addEventListener('change', render);
$('consent').addEventListener('change', render);
$('start').addEventListener('click', () => {
  if (!$('consent').checked || !/^[A-F0-9]{8}$/.test($('code').value)) {
    status('请填写 8 位匿名编号并确认参与者同意。');
    return;
  }
  if ($('phase').value === 'baseline' && !$('pre-confirmed').checked) {
    status('请先完成首次试玩前测评分。');
    return;
  }
  startedAt = performance.now();
  startedWallTime = new Date().toISOString();
  timer = setInterval(tick, 250);
  status('计时已开始。');
  render();
});
for (const button of eventButtons) button.addEventListener('click', () => record(button.dataset.event));
$('explanation').addEventListener('change', render);
$('record-explanation').addEventListener('click', () => {
  explanationCorrect = $('explanation').value === 'true';
  record('explanation');
});
$('undo').addEventListener('click', () => {
  const removed = events.pop();
  if (removed?.type === 'explanation') { explanationCorrect = null; $('explanation').value = ''; }
  render();
});
$('outcome').addEventListener('change', render);
$('finish').addEventListener('click', () => {
  const phase = $('phase').value;
  const outcome = $('outcome').value;
  if (outcome === 'completed' && !$('post-confirmed').checked) {
    status('请先完成任务结束后测评分。');
    return;
  }
  const session = { schemaVersion: 2, participantCode: $('code').value, phase,
    taskId: PCWorldStudy.TASKS[phase], consent: true, startedAt: startedWallTime, events: [...events], durationMs: elapsed(),
    outcome, explanationCorrect, independent: outcome === 'completed' && $('independent').value !== '' ? $('independent').value === 'true' : null,
    replayIntent: $('intent').value, preAssessment: phase === 'baseline' ? assessment(rubrics[0]) : null,
    postAssessment: outcome === 'completed' ? assessment(rubrics[1]) : null };
  try { PCWorldStudy.validateSession(session); }
  catch (error) { status('请检查记录与结束选项。' + error.message); return; }
  finished = session;
  clearInterval(timer);
  tick();
  status('记录已结束，请导出 JSON。');
  render();
});
$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(finished, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pcworld-study-' + finished.participantCode + '-' + finished.phase + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('已请求下载，请确认文件已保存。');
});
$('reset').addEventListener('click', () => {
  if (!confirm('请先确认 JSON 已保存。清除当前页面的记录吗？')) return;
  startedAt = null; startedWallTime = null; events = []; explanationCorrect = null; finished = null;
  $('code').value = ''; $('consent').checked = false; $('explanation').value = '';
  $('independent').value = ''; $('intent').value = ''; $('outcome').value = 'completed';
  $('pre-confirmed').checked = false; $('post-confirmed').checked = false;
  for (const rubric of rubrics) for (const input of rubric.querySelectorAll('input')) input.checked = false;
  $('clock').textContent = '00:00';
  status('可以开始下一次记录。');
  render();
});
window.addEventListener('beforeunload', (event) => {
  if (startedAt !== null) { event.preventDefault(); event.returnValue = ''; }
});
render();
