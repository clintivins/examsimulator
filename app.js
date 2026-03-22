/* =====================================================
   AWS AIF-C01 Exam Simulator — app.js
   ===================================================== */

// ─── Question Bank ─────────────────────────────────────
// QUESTION_BANK_DATA is loaded from question_data_embed.js
// 102 questions: 58 Real Exam + 44 Practice Exam
let QUESTION_BANK = typeof QUESTION_BANK_DATA !== 'undefined' ? QUESTION_BANK_DATA : [];

// ─── State ─────────────────────────────────────────────
const state = {
  config: {
    source: 'all',        // 'all' | 'real' | 'practice'
    order: 'sequential',  // 'sequential' | 'random'
    batchSize: 20,
    rangeFrom: 1,         // 1-indexed within the current pool
    rangeTo: 254          // updated when source changes
  },
  exam: {
    questions: [],
    currentIndex: 0,
    answers: {},
    startTime: null,
    elapsed: 0,
    timerInterval: null
  },
  history: []
};

// ─── DOM refs ───────────────────────────────────────────
const screens = {
  home: document.getElementById('screen-home'),
  exam: document.getElementById('screen-exam'),
  results: document.getElementById('screen-results')
};

// ─── Init ───────────────────────────────────────────────
function init() {
  setupParticles();
  loadHistory();
  updateStats();
  bindHomeEvents();
  bindExamEvents();
  bindResultsEvents();
}

// ─── Particle Background ────────────────────────────────
function setupParticles() {
  const container = document.getElementById('particles-container');
  if (!container) return;
  for (let i = 0; i < 35; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 3 + 1;
    const x = Math.random() * 100;
    const dur = Math.random() * 15 + 10;
    const delay = Math.random() * 20;
    p.style.cssText = `
      left: ${x}%;
      width: ${size}px;
      height: ${size}px;
      animation-duration: ${dur}s;
      animation-delay: -${delay}s;
      opacity: ${Math.random() * 0.5 + 0.1};
      background: ${Math.random() > 0.5 ? '#FF9900' : '#1A73E8'};
    `;
    container.appendChild(p);
  }
}

// ─── History ────────────────────────────────────────────
function loadHistory() {
  try {
    state.history = JSON.parse(localStorage.getItem('aif_history') || '[]');
  } catch { state.history = []; }
  renderHistory();
}

function saveHistory() {
  localStorage.setItem('aif_history', JSON.stringify(state.history));
}

function renderHistory() {
  const section = document.getElementById('history-section');
  const list = document.getElementById('history-list');
  if (!state.history.length) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  list.innerHTML = state.history.slice(-8).reverse().map(h => {
    const pct = Math.round((h.correct / h.total) * 100);
    const cls = pct >= 70 ? 'pass' : pct >= 50 ? 'warn' : 'fail';
    const d = new Date(h.timestamp);
    const dateStr = d.toLocaleDateString('en-GB', {day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
    return `
      <div class="history-item">
        <div class="history-item-info">
          <span class="history-item-desc">${h.total} Questions · ${h.source}${h.rangeLabel || ''} · ${h.order}</span>
          <span class="history-item-date">${dateStr} · ⏱ ${formatTime(h.timeTaken)}</span>
        </div>
        <span class="history-item-score ${cls}">${pct}%</span>
      </div>`;
  }).join('');
}

function updateStats() {
  document.getElementById('stat-attempts').textContent = state.history.length;
  const realCount = QUESTION_BANK.filter(q => q.section === 'Real Exam').length;
  const practiceCount = QUESTION_BANK.filter(q => q.section === 'Practice Exam').length;
  document.getElementById('stat-total').textContent = QUESTION_BANK.length || 254;
  document.getElementById('stat-real').textContent = realCount || 189;
  document.getElementById('stat-practice').textContent = practiceCount || 65;
}

// ─── Home Screen Events ─────────────────────────────────
function bindHomeEvents() {
  // Source toggle
  document.getElementById('source-toggle').addEventListener('click', e => {
    const btn = e.target.closest('.toggle-btn');
    if (!btn) return;
    document.querySelectorAll('#source-toggle .toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.config.source = btn.dataset.value;
    updateBatchMax();
  });

  // Order toggle — show/hide range panel
  document.getElementById('order-toggle').addEventListener('click', e => {
    const btn = e.target.closest('.toggle-btn');
    if (!btn) return;
    document.querySelectorAll('#order-toggle .toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.config.order = btn.dataset.value;
    const isSequential = state.config.order === 'sequential';
    document.getElementById('range-group').classList.toggle('hidden', !isSequential);
  });

  // Batch slider
  const slider = document.getElementById('batch-slider');
  slider.addEventListener('input', () => {
    state.config.batchSize = parseInt(slider.value);
    document.getElementById('batch-display').textContent = slider.value;
    updatePresetHighlight();
  });

  // Preset buttons
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = parseInt(btn.dataset.val);
      const pool = getPool();
      const capped = Math.min(val, pool.length);
      slider.value = Math.min(val, parseInt(slider.max));
      state.config.batchSize = capped;
      document.getElementById('batch-display').textContent = capped;
      updatePresetHighlight();
    });
  });

  // Start button
  document.getElementById('btn-start').addEventListener('click', startExam);

  // Clear history
  document.getElementById('btn-clear-history').addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
    updateStats();
  });

  // ── Range inputs ──────────────────────────────────────
  const rangeFrom = document.getElementById('range-from');
  const rangeTo   = document.getElementById('range-to');
  const rangeInfo = document.getElementById('range-info');

  function applyRange() {
    const pool = getBasePool();  // un-ranged pool
    let f = Math.max(1, parseInt(rangeFrom.value) || 1);
    let t = Math.min(pool.length, parseInt(rangeTo.value) || pool.length);
    if (f > t) f = t;
    rangeFrom.value = f;
    rangeTo.value   = t;
    state.config.rangeFrom = f;
    state.config.rangeTo   = t;
    const count = t - f + 1;
    rangeInfo.textContent = `${count} question${count !== 1 ? 's' : ''} in range`;
    // Update batch slider max
    const slider = document.getElementById('batch-slider');
    slider.max = count;
    if (parseInt(slider.value) > count) {
      slider.value = count;
      state.config.batchSize = count;
      document.getElementById('batch-display').textContent = count;
    }
    // Highlight matching preset if any
    document.querySelectorAll('.range-preset-btn').forEach(b => {
      b.classList.toggle('active',
        parseInt(b.dataset.from) === f && parseInt(b.dataset.to) === t);
    });
  }

  rangeFrom.addEventListener('change', applyRange);
  rangeTo.addEventListener('change', applyRange);
  rangeFrom.addEventListener('blur', applyRange);
  rangeTo.addEventListener('blur', applyRange);

  // Range quick-select presets
  document.querySelectorAll('.range-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      rangeFrom.value = btn.dataset.from;
      rangeTo.value   = btn.dataset.to;
      applyRange();
    });
  });

  // Reset range to full
  document.getElementById('range-reset').addEventListener('click', () => {
    const pool = getBasePool();
    rangeFrom.value = 1;
    rangeTo.value   = pool.length;
    applyRange();
  });

  // When source changes, reset range to match new pool
  const origSourceHandler = document.getElementById('source-toggle');
  origSourceHandler.addEventListener('click', () => {
    setTimeout(() => {
      const pool = getBasePool();
      // Clamp existing range to new pool size
      const newMax = pool.length;
      rangeFrom.value = Math.min(parseInt(rangeFrom.value) || 1, newMax);
      rangeTo.value   = Math.min(parseInt(rangeTo.value)   || newMax, newMax);
      // Also update max attribute
      rangeFrom.max = newMax;
      rangeTo.max   = newMax;
      applyRange();
    }, 0);
  });

  // Init range display
  applyRange();
}

function updateBatchMax() {
  const pool = getPool();
  const slider = document.getElementById('batch-slider');
  slider.max = pool.length;
  if (parseInt(slider.value) > pool.length) {
    slider.value = pool.length;
    state.config.batchSize = pool.length;
    document.getElementById('batch-display').textContent = pool.length;
  }
  updatePresetHighlight();
}

function updatePresetHighlight() {
  const val = parseInt(document.getElementById('batch-slider').value);
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.val) === val);
  });
}

/** Base pool: filtered by source only (no range applied) */
function getBasePool() {
  const { source } = state.config;
  if (source === 'real')     return QUESTION_BANK.filter(q => q.section === 'Real Exam');
  if (source === 'practice') return QUESTION_BANK.filter(q => q.section === 'Practice Exam');
  return [...QUESTION_BANK];
}

/** Active pool: base pool sliced to the configured range */
function getPool() {
  const base = getBasePool();
  const from = (state.config.rangeFrom || 1) - 1;        // convert to 0-index
  const to   = (state.config.rangeTo   || base.length);   // inclusive → exclusive
  return base.slice(from, to);
}

// ─── Start Exam ─────────────────────────────────────────
function startExam() {
  let pool = getPool();
  if (!pool.length) { alert('No questions available!'); return; }

  const batchSize = Math.min(state.config.batchSize, pool.length);

  if (state.config.order === 'random') {
    pool = shuffleArray([...pool]);
  }

  state.exam.questions = pool.slice(0, batchSize);
  state.exam.currentIndex = 0;
  state.exam.answers = {};
  state.exam.startTime = Date.now();
  state.exam.elapsed = 0;

  // Timer
  clearInterval(state.exam.timerInterval);
  state.exam.timerInterval = setInterval(() => {
    state.exam.elapsed = Math.floor((Date.now() - state.exam.startTime) / 1000);
    document.getElementById('timer-display').textContent = formatTime(state.exam.elapsed);
  }, 1000);

  showScreen('exam');
  renderQuestion();
}

// ─── Exam Events ────────────────────────────────────────
function bindExamEvents() {
  document.getElementById('btn-back-home').addEventListener('click', () => {
    if (confirm('Exit exam? Your progress will be lost.')) {
      clearInterval(state.exam.timerInterval);
      showScreen('home');
    }
  });

  document.getElementById('btn-submit').addEventListener('click', submitAnswer);
  document.getElementById('btn-next').addEventListener('click', nextQuestion);
}

// ─── Render Question ────────────────────────────────────
function renderQuestion() {
  const q = state.exam.questions[state.exam.currentIndex];
  const idx = state.exam.currentIndex;
  const total = state.exam.questions.length;
  const isMulti = q.correct && q.correct.includes(',');

  // Header
  document.getElementById('current-q-num').textContent = idx + 1;
  document.getElementById('total-q-num').textContent = total;
  document.getElementById('exam-section-tag').textContent = q.section;
  document.getElementById('progress-fill').style.width = `${((idx) / total) * 100}%`;

  // Card
  document.getElementById('q-badge').textContent = `Q${q.id}`;
  document.getElementById('q-multi-badge').style.display = isMulti ? 'inline-flex' : 'none';
  document.getElementById('q-text').textContent = q.question;

  // Options
  const optionsList = document.getElementById('options-list');
  optionsList.innerHTML = '';
  const letters = Object.keys(q.options);

  letters.forEach(letter => {
    const item = document.createElement('div');
    item.className = 'option-item';
    item.dataset.letter = letter;
    item.innerHTML = `
      <div class="option-letter">${letter}</div>
      <div class="option-text">${q.options[letter]}</div>
    `;
    item.addEventListener('click', () => toggleOption(item, isMulti));
    optionsList.appendChild(item);
  });

  // Reset feedback & buttons
  const feedback = document.getElementById('answer-feedback');
  feedback.style.display = 'none';
  feedback.className = 'answer-feedback';
  document.getElementById('btn-submit').style.display = 'flex';
  document.getElementById('btn-submit').disabled = true;
  document.getElementById('btn-next').style.display = 'none';

  // Mini map
  renderMiniMap();

  // Card animation
  const card = document.getElementById('question-card');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
}

function toggleOption(item, isMulti) {
  if (item.classList.contains('disabled')) return;

  const optionsList = document.getElementById('options-list');
  const letter = item.dataset.letter;

  if (!isMulti) {
    // Single select
    optionsList.querySelectorAll('.option-item').forEach(el => el.classList.remove('selected'));
    item.classList.add('selected');
  } else {
    // Multi select
    item.classList.toggle('selected');
  }

  const selected = optionsList.querySelectorAll('.option-item.selected');
  document.getElementById('btn-submit').disabled = selected.length === 0;
}

// ─── Submit Answer ───────────────────────────────────────
function submitAnswer() {
  const q = state.exam.questions[state.exam.currentIndex];
  const optionsList = document.getElementById('options-list');
  const selectedItems = optionsList.querySelectorAll('.option-item.selected');

  if (!selectedItems.length) return;

  const selectedLetters = Array.from(selectedItems).map(el => el.dataset.letter).sort();
  const correctLetters = q.correct.split(',').map(l => l.trim()).sort();

  const isCorrect = selectedLetters.join(',') === correctLetters.join(',');

  // Store answer
  state.exam.answers[q.globalId] = {
    selected: selectedLetters,
    correct: correctLetters,
    isCorrect
  };

  // Disable all options
  optionsList.querySelectorAll('.option-item').forEach(el => {
    el.classList.add('disabled');
    const letter = el.dataset.letter;
    if (correctLetters.includes(letter)) {
      el.classList.add('correct-ans');
      el.classList.remove('selected');
    } else if (selectedLetters.includes(letter)) {
      el.classList.add('wrong-ans');
    }
  });

  // Show feedback
  const feedback = document.getElementById('answer-feedback');
  feedback.style.display = 'flex';
  feedback.className = `answer-feedback ${isCorrect ? 'correct' : 'wrong'}`;
  document.getElementById('feedback-icon').textContent = isCorrect ? '✓' : '✗';
  document.getElementById('feedback-title').textContent = isCorrect ? 'Correct!' : 'Incorrect';

  const optionTexts = correctLetters.map(l => `${l}: ${q.options[l] || ''}`).join('; ');
  document.getElementById('feedback-answer').textContent = `Correct Answer: ${correctLetters.join(', ')}`;
  document.getElementById('feedback-explanation').textContent = q.explanation || '';
  document.getElementById('feedback-explanation').style.display = q.explanation ? 'block' : 'none';

  // Buttons
  document.getElementById('btn-submit').style.display = 'none';
  const isLast = state.exam.currentIndex >= state.exam.questions.length - 1;
  const nextBtn = document.getElementById('btn-next');
  nextBtn.style.display = 'flex';
  nextBtn.textContent = isLast ? 'See Results →' : 'Next Question →';

  // Update mini map
  renderMiniMap();
}

// ─── Next Question ────────────────────────────────────────
function nextQuestion() {
  state.exam.currentIndex++;
  if (state.exam.currentIndex >= state.exam.questions.length) {
    finishExam();
  } else {
    renderQuestion();
  }
}

// ─── Mini Map ─────────────────────────────────────────────
function renderMiniMap() {
  const container = document.getElementById('mini-map-dots');
  container.innerHTML = '';
  state.exam.questions.forEach((q, i) => {
    const dot = document.createElement('div');
    dot.className = 'mini-dot';
    dot.textContent = i + 1;
    const ans = state.exam.answers[q.globalId];
    if (i === state.exam.currentIndex) dot.classList.add('current');
    else if (ans) dot.classList.add(ans.isCorrect ? 'correct' : 'wrong');
    dot.addEventListener('click', () => {/* read-only nav */});
    container.appendChild(dot);
  });
}

// ─── Finish Exam ──────────────────────────────────────────
function finishExam() {
  clearInterval(state.exam.timerInterval);
  const elapsed = state.exam.elapsed;

  const total = state.exam.questions.length;
  const correct = Object.values(state.exam.answers).filter(a => a.isCorrect).length;
  const wrong = total - correct;
  const pct = Math.round((correct / total) * 100);

  // Save to history
  const isFullRange = state.config.rangeFrom === 1 &&
    state.config.rangeTo >= getBasePool().length;
  const rangeLabel = isFullRange ? '' :
    ` · Q${state.config.rangeFrom}–${state.config.rangeTo}`;
  const histEntry = {
    timestamp: Date.now(),
    total,
    correct,
    pct,
    timeTaken: elapsed,
    source: state.config.source,
    order: state.config.order,
    rangeLabel
  };
  state.history.push(histEntry);
  saveHistory();

  // Populate results screen
  document.getElementById('score-pct').textContent = `${pct}%`;
  document.getElementById('res-correct').textContent = correct;
  document.getElementById('res-wrong').textContent = wrong;
  document.getElementById('res-time').textContent = formatTime(elapsed);
  document.getElementById('res-avg').textContent = `${elapsed > 0 ? Math.round(elapsed / total) : 0}s`;

  // Ring animation
  const ring = document.getElementById('ring-fill');
  const circumference = 502;
  setTimeout(() => {
    ring.style.strokeDashoffset = circumference - (circumference * pct / 100);
  }, 300);

  // Ring gradient
  const svg = ring.closest('svg');
  const ns = 'http://www.w3.org/2000/svg';
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS(ns, 'defs');
    svg.appendChild(defs);
  }
  defs.innerHTML = `
    <linearGradient id="ringGradient" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" style="stop-color:${pct >= 70 ? '#10B981' : pct >= 50 ? '#F59E0B' : '#EF4444'}" />
      <stop offset="100%" style="stop-color:${pct >= 70 ? '#34D399' : pct >= 50 ? '#FCD34D' : '#F87171'}" />
    </linearGradient>`;
  ring.style.stroke = `url(#ringGradient)`;

  // Verdict
  let verdictTitle, verdictSub, verdictClass;
  if (pct >= 82) {
    verdictTitle = '🎯 Excellent!';
    verdictSub = `Outstanding performance. You scored ${pct}% — well above the passing threshold. AWS certification ready!`;
    verdictClass = 'pass';
  } else if (pct >= 70) {
    verdictTitle = '✅ Pass!';
    verdictSub = `You scored ${pct}% — above the 70% threshold. Keep practicing to build more confidence.`;
    verdictClass = 'pass';
  } else if (pct >= 50) {
    verdictTitle = '⚠️ Almost There';
    verdictSub = `You scored ${pct}%. You need 70% to pass. Review the incorrect answers and try again.`;
    verdictClass = 'warn';
  } else {
    verdictTitle = '📚 Keep Studying';
    verdictSub = `You scored ${pct}%. Review the material and focus on the topics you missed.`;
    verdictClass = 'fail';
  }

  const vt = document.getElementById('verdict-title');
  vt.textContent = verdictTitle;
  vt.className = `verdict-title ${verdictClass}`;
  document.getElementById('verdict-sub').textContent = verdictSub;

  // Confetti for passing
  if (pct >= 70) {
    launchConfetti();
  }

  // Clear review
  document.getElementById('review-section').style.display = 'none';

  showScreen('results');
}

// ─── Results Events ───────────────────────────────────────
function bindResultsEvents() {
  document.getElementById('btn-results-home').addEventListener('click', () => {
    showScreen('home');
    loadHistory();
    updateStats();
  });

  document.getElementById('btn-results-review').addEventListener('click', () => {
    const reviewSection = document.getElementById('review-section');
    if (reviewSection.style.display === 'none') {
      populateReview('all');
      reviewSection.style.display = 'block';
      reviewSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      reviewSection.style.display = 'none';
    }
  });

  document.getElementById('btn-results-retry').addEventListener('click', () => {
    startExam();
  });

  // Review filter buttons
  document.querySelectorAll('.review-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.review-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      populateReview(btn.dataset.filter);
    });
  });
}

function populateReview(filter) {
  const list = document.getElementById('review-list');
  list.innerHTML = '';

  const items = state.exam.questions.map(q => ({
    q,
    ans: state.exam.answers[q.globalId]
  })).filter(({ ans }) => {
    if (!ans) return false;
    if (filter === 'correct') return ans.isCorrect;
    if (filter === 'wrong') return !ans.isCorrect;
    return true;
  });

  if (!items.length) {
    list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:20px">No questions to show</p>';
    return;
  }

  items.forEach(({ q, ans }) => {
    const cls = ans.isCorrect ? 'review-correct' : 'review-wrong';
    const statusText = ans.isCorrect ? '✓ Correct' : '✗ Incorrect';

    const optText = (letters) => letters.map(l => `${l}: ${q.options[l] || ''}`).join(', ');

    const item = document.createElement('div');
    item.className = `review-item ${cls}`;
    item.innerHTML = `
      <div class="review-item-header">
        <span class="review-status-badge">${statusText}</span>
        <span style="font-size:12px;color:var(--text-muted);font-family:'JetBrains Mono',monospace">Q${q.id}</span>
      </div>
      <p class="review-q-text">${q.question}</p>
      <div class="review-answers">
        <div class="review-your-ans">Your answer: <strong>${ans.selected.join(', ')}</strong> — ${optText(ans.selected)}</div>
        ${!ans.isCorrect ? `<div class="review-correct-ans">Correct: <strong>${ans.correct.join(', ')}</strong> — ${optText(ans.correct)}</div>` : ''}
      </div>
      ${q.explanation ? `<div class="review-exp">💡 ${q.explanation}</div>` : ''}
    `;
    list.appendChild(item);
  });
}

// ─── Confetti ─────────────────────────────────────────────
function launchConfetti() {
  const canvas = document.createElement('canvas');
  canvas.id = 'confetti-canvas';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const particles = [];
  const colors = ['#FF9900', '#FF6B35', '#FFD166', '#10B981', '#34D399', '#60A5FA', '#F472B6'];
  for (let i = 0; i < 120; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: -10 - Math.random() * 200,
      w: Math.random() * 10 + 5,
      h: Math.random() * 5 + 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      angle: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 4,
      vy: Math.random() * 3 + 2,
      vx: (Math.random() - 0.5) * 3,
      opacity: 1
    });
  }

  let frame = 0;
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.y += p.vy;
      p.x += p.vx;
      p.angle += p.rotSpeed;
      if (frame > 120) p.opacity = Math.max(0, p.opacity - 0.015);
      ctx.save();
      ctx.globalAlpha = p.opacity;
      ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
      ctx.rotate((p.angle * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    frame++;
    if (frame < 200) requestAnimationFrame(animate);
    else canvas.remove();
  }
  requestAnimationFrame(animate);
}

// ─── Utility ──────────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach(s => {
    s.classList.remove('active');
    s.style.display = '';
  });
  const target = screens[name];
  target.classList.add('active');
  window.scrollTo(0, 0);
}

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

// ─── Bootstrap ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  init();
  const slider = document.getElementById('batch-slider');
  const bankSize = QUESTION_BANK.length || 254;
  slider.max = bankSize;
  // Update the 'All' preset button label
  document.querySelectorAll('.preset-btn').forEach(btn => {
    if (btn.dataset.val === '102') {
      btn.dataset.val = bankSize;
      btn.textContent = 'All';
    }
  });
});
