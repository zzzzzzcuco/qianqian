const STORAGE_KEY = 'xiaogou-asset-data';
const ARCHIVES_KEY = 'xiaogou-audit-archives';
const SUCCESS_DIARY_KEY = 'successDiary';

const AUDIT_STATUS = { IDLE: 'idle', OVER: 'over', OK: 'ok' };

const defaultState = {
  excludeFixedAssets: true,
  monthlyLimit: 10000,           // 月度红线
  auditStatus: AUDIT_STATUS.IDLE, // 未开始 | 超标 | 达标
  monthlySnapshots: {},         // { "YYYY-MM": number } 每月1号快照
  manualLastMonthStart: null,    // 无快照时用户输入的「上月起始金额」
  monthlyInflowCurrent: 0,      // 本月已知流入（审计时填写）
  liquidAssets: [
    { id: 'l1', name: '现金', amount: 0 },
    { id: 'l2', name: '支付宝', amount: 0 },
    { id: 'l3', name: '微信', amount: 0 },
  ],
  fixedAssets: [
    { id: 'f1', name: '公积金', amount: 0 },
  ],
  investmentAssets: [
    { id: 'i1', name: '基金', amount: 0 },
    { id: 'i2', name: '股票', amount: 0 },
  ],
  receivables: [],
  liabilities: [],
  reservePool: [],
};

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        excludeFixedAssets: parsed.excludeFixedAssets ?? true,
        monthlyLimit: parsed.monthlyLimit ?? 10000,
        auditStatus: parsed.auditStatus ?? AUDIT_STATUS.IDLE,
        monthlySnapshots: parsed.monthlySnapshots ?? {},
        manualLastMonthStart: parsed.manualLastMonthStart ?? null,
        monthlyInflowCurrent: parsed.monthlyInflowCurrent ?? 0,
        liquidAssets: parsed.liquidAssets ?? defaultState.liquidAssets,
        fixedAssets: parsed.fixedAssets ?? defaultState.fixedAssets,
        investmentAssets: parsed.investmentAssets ?? defaultState.investmentAssets,
        receivables: parsed.receivables ?? [],
        liabilities: parsed.liabilities ?? [],
        reservePool: (parsed.reservePool ?? []).map(r => ({
          ...r,
          reservedAmount: r.reservedAmount ?? 0,
        })),
      };
    }
  } catch (_) {}
  const s = JSON.parse(JSON.stringify(defaultState));
  s.excludeFixedAssets = true;
  return s;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function sumItems(items) {
  return items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
}

function totalAssets() {
  return (
    sumItems(state.liquidAssets) +
    sumItems(state.fixedAssets) +
    sumItems(state.investmentAssets) +
    sumItems(state.receivables) -
    sumItems(state.liabilities)
  );
}

function reservePoolTotal() {
  return state.reservePool.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
}

// 总资产（Gross Worth）：始终 = 流动资金 + 固定资产 + 投资理财 + 应收款 - 负债
function grossWorth() {
  return totalAssets();
}

// 显示净值（Displayed Net Worth）：根据「包含固定资产」开关
// 开关关闭（不包含固定资产）：(流动+投资+应收-负债) - 预留池
// 开关开启（包含固定资产）：总资产 - 预留池
function displayedNetWorth(includeFixed) {
  const reserveTotal = reservePoolTotal();
  if (includeFixed) {
    return grossWorth() - reserveTotal;
  }
  const liquid = sumItems(state.liquidAssets);
  const investment = sumItems(state.investmentAssets);
  const receivables = sumItems(state.receivables);
  const liabilities = sumItems(state.liabilities);
  return liquid + investment + receivables - liabilities - reserveTotal;
}

// 当前流动净值（用于审计实耗计算）
function currentLiquidNet() {
  const liquid = sumItems(state.liquidAssets);
  const investment = sumItems(state.investmentAssets);
  const receivables = sumItems(state.receivables);
  const liabilities = sumItems(state.liabilities);
  return liquid + investment + receivables - liabilities - reservePoolTotal();
}

function getLastMonthKey() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// 实耗 = (上月1号快照 - 当前流动净值) + 本月已知流入；无快照时用 manualLastMonthStart
function calculateActualSpending() {
  const lastMonthStart = state.monthlySnapshots[getLastMonthKey()] ?? state.manualLastMonthStart ?? 0;
  const currentNet = currentLiquidNet();
  const inflow = Number(state.monthlyInflowCurrent) || 0;
  return Math.max(0, lastMonthStart - currentNet + inflow);
}

// 当月录入且金额 > 5k 的细项（用于大额录入）
function getBigItemsThisMonth() {
  const now = new Date();
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth();
  const categories = ['liquidAssets', 'fixedAssets', 'investmentAssets', 'receivables', 'liabilities'];
  const result = [];
  categories.forEach(cat => {
    (state[cat] || []).forEach(item => {
      const amount = Math.abs(Number(item.amount) || 0);
      const created = item.createdAt ? new Date(item.createdAt) : null;
      if (amount >= 5000 && created && created.getFullYear() === thisYear && created.getMonth() === thisMonth) {
        result.push({ ...item, category: cat, amount });
      }
    });
  });
  return result;
}

function loadArchives() {
  try {
    const raw = localStorage.getItem(ARCHIVES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) { return []; }
}

function saveArchives(archives) {
  try {
    localStorage.setItem(ARCHIVES_KEY, JSON.stringify(archives));
  } catch (_) {}
}

function formatMoney(n) {
  return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function loadSuccessDiary() {
  try {
    const raw = localStorage.getItem(SUCCESS_DIARY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function saveSuccessDiary(entries) {
  try {
    localStorage.setItem(SUCCESS_DIARY_KEY, JSON.stringify(entries));
  } catch (_) {}
}

function getTodayDiaryCount() {
  const list = loadSuccessDiary();
  const today = new Date().toDateString();
  return list.filter(e => new Date(e.timestamp).toDateString() === today).length;
}

let diaryPendingImage = null;

function getCategoryKey(category) {
  const map = {
    liquidAssets: 'sum-liquid',
    fixedAssets: 'sum-fixed',
    investmentAssets: 'sum-investment',
    receivables: 'sum-receivables',
    liabilities: 'sum-liabilities',
  };
  return map[category];
}

function getCategoryItems(category) {
  return state[category] || [];
}

function renderCategorySum(category) {
  const el = document.getElementById(getCategoryKey(category));
  if (el) el.textContent = formatMoney(sumItems(getCategoryItems(category)));
}

function updatePerspectiveUI() {
  const includeFixed = document.getElementById('includeFixed').checked;
  state.excludeFixedAssets = !includeFixed;
  saveState();
  const fixedAccordion = document.getElementById('fixedAssetsAccordion');
  const emotionalCopy = document.getElementById('emotionalCopy');
  if (fixedAccordion) {
    fixedAccordion.classList.toggle('exclude-active', state.excludeFixedAssets);
  }
  if (emotionalCopy) {
    emotionalCopy.hidden = !state.excludeFixedAssets;
    emotionalCopy.setAttribute('aria-hidden', !state.excludeFixedAssets);
  }
  renderAllSums();
}

function renderAllSums() {
  ['liquidAssets', 'fixedAssets', 'investmentAssets', 'receivables', 'liabilities'].forEach(renderCategorySum);
  document.getElementById('totalAssets').textContent = formatMoney(grossWorth());
  const includeFixed = document.getElementById('includeFixed').checked;
  document.getElementById('availableNet').textContent = formatMoney(displayedNetWorth(includeFixed));
  const reserveTotal = state.reservePool.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
  document.getElementById('reservePoolTotal').textContent = formatMoney(reserveTotal);
}

function renderItemList(category) {
  const list = document.querySelector(`.item-list[data-category="${category}"]`);
  if (!list) return;
  const items = getCategoryItems(category);
  list.innerHTML = items
    .map(
      (item) => `
    <li class="item-row" data-id="${item.id}">
      <span class="item-name">${escapeHtml(item.name)}</span>
      <span class="item-amount">${formatMoney(item.amount)}</span>
      <button type="button" class="item-delete" aria-label="删除" data-category="${category}" data-id="${item.id}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M6 18L18 6"/></svg>
      </button>
    </li>
  `
    )
    .join('');

  list.querySelectorAll('.item-delete').forEach((btn) => {
    btn.addEventListener('click', () => deleteItem(btn.dataset.category, btn.dataset.id));
  });

  list.querySelectorAll('.item-row').forEach((row) => {
    row.addEventListener('dblclick', () => {
      openEditItemModal(row.dataset.id, category);
    });
  });
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function openAddItemModal(category) {
  currentCategory = category;
  currentItemId = null;
  document.getElementById('modalTitle').textContent = '新增细项';
  document.getElementById('itemName').value = '';
  document.getElementById('itemAmount').value = '';
  document.getElementById('modal').setAttribute('aria-hidden', 'false');
  document.getElementById('itemName').focus();
}

function openEditItemModal(itemId, category) {
  currentCategory = category;
  currentItemId = itemId;
  const items = getCategoryItems(category);
  const item = items.find((i) => i.id === itemId);
  if (!item) return;
  document.getElementById('modalTitle').textContent = '编辑细项';
  document.getElementById('itemName').value = item.name;
  document.getElementById('itemAmount').value = item.amount;
  document.getElementById('modal').setAttribute('aria-hidden', 'false');
  document.getElementById('itemName').focus();
}

let currentCategory = null;
let currentItemId = null;

function deleteItem(category, id) {
  state[category] = state[category].filter((i) => i.id !== id);
  saveState();
  renderItemList(category);
  renderAllSums();
}

function submitItemForm(e) {
  e.preventDefault();
  const name = document.getElementById('itemName').value.trim();
  const amount = parseFloat(document.getElementById('itemAmount').value) || 0;
  if (!name) return;

  if (currentItemId) {
    const item = state[currentCategory].find((i) => i.id === currentItemId);
    if (item) {
      item.name = name;
      item.amount = amount;
    }
  } else {
    state[currentCategory].push({ id: uid(), name, amount, createdAt: new Date().toISOString() });
  }

  saveState();
  renderItemList(currentCategory);
  renderAllSums();
  document.getElementById('modal').setAttribute('aria-hidden', 'true');
  currentCategory = null;
  currentItemId = null;
}

function renderReservePool() {
  const container = document.getElementById('reserveList');
  container.innerHTML = state.reservePool
    .map(
      (r) => {
        const total = Number(r.totalAmount) || 0;
        const reserved = Number(r.reservedAmount) || 0;
        const pct = total > 0 ? Math.min(100, (reserved / total) * 100) : 0;
        const nextDate = r.nextDate ? new Date(r.nextDate).toLocaleDateString('zh-CN') : '-';
        return `
      <div class="reserve-card" data-id="${r.id}">
        <div class="reserve-card-header">
          <span class="reserve-card-name">${escapeHtml(r.name)}</span>
          <button type="button" class="reserve-delete" aria-label="删除" data-id="${r.id}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M6 18L18 6"/></svg>
          </button>
        </div>
        <div class="reserve-meta">
          总金额 ${formatMoney(total)} · 周期 ${r.periodMonths || 1} 月 · 下次支付 ${nextDate}
        </div>
        <div class="reserve-level">
          <label class="reserve-level-label">
            <span>已预留</span>
            <input type="number" class="reserve-reserved-input" value="${reserved}" step="0.01" min="0" data-id="${r.id}" />
          </label>
        </div>
        <div class="reserve-bar-wrap">
          <div class="reserve-bar" style="width:${pct}%"></div>
        </div>
      </div>
    `;
      }
    )
    .join('');

  container.querySelectorAll('.reserve-delete').forEach((btn) => {
    btn.addEventListener('click', () => deleteReserve(btn.dataset.id));
  });

  container.querySelectorAll('.reserve-reserved-input').forEach((input) => {
    input.addEventListener('change', () => {
      const id = input.dataset.id;
      const r = state.reservePool.find((x) => x.id === id);
      if (r) {
        r.reservedAmount = parseFloat(input.value) || 0;
        saveState();
        renderReservePool();
      }
    });
  });
}

function deleteReserve(id) {
  state.reservePool = state.reservePool.filter((r) => r.id !== id);
  saveState();
  renderReservePool();
  renderAllSums();
}

function openReserveModal() {
  document.getElementById('reserveModalTitle').textContent = '新增预留项';
  document.getElementById('reserveName').value = '';
  document.getElementById('reserveAmount').value = '';
  document.getElementById('reservePeriod').value = '1';
  const next = new Date();
  next.setMonth(next.getMonth() + 1);
  document.getElementById('reserveNextDate').value = next.toISOString().slice(0, 10);
  document.getElementById('reserveModal').setAttribute('aria-hidden', 'false');
}

function submitReserveForm(e) {
  e.preventDefault();
  const name = document.getElementById('reserveName').value.trim();
  const totalAmount = parseFloat(document.getElementById('reserveAmount').value) || 0;
  const periodMonths = parseInt(document.getElementById('reservePeriod').value, 10) || 1;
  const nextDate = document.getElementById('reserveNextDate').value;
  if (!name || !nextDate) return;

  state.reservePool.push({
    id: uid(),
    name,
    totalAmount,
    periodMonths,
    nextDate,
    reservedAmount: 0,
  });
  saveState();
  renderReservePool();
  renderAllSums();
  document.getElementById('reserveModal').setAttribute('aria-hidden', 'true');
}

function isNearAuditDay() {
  const d = new Date().getDate();
  return d >= 10 && d <= 18;
}

function renderAuditTrigger() {
  const el = document.getElementById('auditTrigger');
  const textEl = document.getElementById('auditTriggerText');
  if (!el || !textEl) return;
  textEl.textContent = isNearAuditDay()
    ? '汪！15号审计日将至，准备好面对真实了吗？'
    : '每月15号，做一次月度审计，看清实耗与红线。';
}

function openAuditModal() {
  const lastKey = getLastMonthKey();
  const hasSnapshot = state.monthlySnapshots[lastKey] != null;
  const row = document.getElementById('auditLastMonthRow');
  if (row) row.style.display = hasSnapshot ? 'none' : 'block';
  const lastInput = document.getElementById('auditLastMonthStart');
  const inflowInput = document.getElementById('auditMonthInflow');
  if (lastInput) lastInput.value = hasSnapshot ? '' : (state.manualLastMonthStart ?? '');
  if (inflowInput) inflowInput.value = state.monthlyInflowCurrent ?? '';
  updateAuditStep1();
  document.getElementById('auditStep1').hidden = false;
  document.getElementById('auditStep2Over').hidden = true;
  document.getElementById('auditStep2Ok').hidden = true;
  document.getElementById('auditModal').setAttribute('aria-hidden', 'false');
}

function updateAuditStep1() {
  const lastKey = getLastMonthKey();
  const hasSnapshot = state.monthlySnapshots[lastKey] != null;
  const lastInput = document.getElementById('auditLastMonthStart');
  const inflowInput = document.getElementById('auditMonthInflow');
  if (!hasSnapshot && lastInput) state.manualLastMonthStart = parseFloat(lastInput.value) || null;
  if (inflowInput) state.monthlyInflowCurrent = parseFloat(inflowInput.value) || 0;
  const actual = calculateActualSpending();
  const limit = Number(state.monthlyLimit) || 10000;
  const isOver = actual > limit;
  const hint = document.getElementById('auditStep1Hint');
  if (hint) hint.textContent = isOver ? '本月实耗已超过红线，点击继续查看详情。' : '本月在红线内，点击继续写下成功日记。';
  const spendingEl = document.getElementById('auditActualSpending');
  if (spendingEl) spendingEl.textContent = formatMoney(actual);
  const fill = document.getElementById('auditProgressFill');
  if (fill) fill.style.width = Math.min(100, (actual / limit) * 100) + '%';
  const limitEl = document.getElementById('auditProgressLimit');
  if (limitEl) limitEl.textContent = '红线 ' + formatMoney(limit);
}

function goAuditStep2() {
  const lastInput = document.getElementById('auditLastMonthStart');
  const inflowInput = document.getElementById('auditMonthInflow');
  if (lastInput) state.manualLastMonthStart = parseFloat(lastInput.value) || null;
  if (inflowInput) state.monthlyInflowCurrent = parseFloat(inflowInput.value) || 0;
  const actual = calculateActualSpending();
  const limit = Number(state.monthlyLimit) || 10000;
  const isOver = actual > limit;
  state.auditStatus = isOver ? AUDIT_STATUS.OVER : AUDIT_STATUS.OK;
  saveState();
  document.getElementById('auditStep1').hidden = true;
  if (isOver) {
    document.getElementById('auditStep2Over').hidden = false;
    document.getElementById('auditStep2Ok').hidden = true;
    const list = document.getElementById('auditBigItemsList');
    const big = getBigItemsThisMonth();
    list.innerHTML = big.length
      ? big.map(b => `<div class="audit-big-item"><strong>${formatMoney(b.amount)}</strong>${escapeHtml(b.name)}（可补全档案馆：图片+备注）</div>`).join('')
      : '<p class="audit-step-hint">本月暂无录入 &gt;5k 的细项。</p>';
    document.getElementById('auditDefense').value = '';
  } else {
    document.getElementById('auditStep2Over').hidden = true;
    document.getElementById('auditStep2Ok').hidden = false;
    document.getElementById('auditSuccessDiary').value = '';
  }
}

function submitAudit() {
  const isOver = state.auditStatus === AUDIT_STATUS.OVER;
  const archives = loadArchives();
  const entry = {
    id: uid(),
    month: new Date().toISOString().slice(0, 7),
    date: new Date().toISOString(),
    isOver,
    actualSpending: calculateActualSpending(),
    monthlyLimit: state.monthlyLimit,
  };
  if (isOver) {
    const big = getBigItemsThisMonth();
    entry.bigItems = big.map(b => ({ id: uid(), name: b.name, amount: b.amount, category: b.category, note: '', image: null }));
    entry.defense = (document.getElementById('auditDefense') && document.getElementById('auditDefense').value) || '';
  } else {
    entry.successDiary = (document.getElementById('auditSuccessDiary') && document.getElementById('auditSuccessDiary').value) || '';
  }
  archives.push(entry);
  saveArchives(archives);
  const thisKey = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0');
  state.monthlySnapshots[thisKey] = currentLiquidNet();
  saveState();
  document.getElementById('auditModal').setAttribute('aria-hidden', 'true');
}

function renderDiaryDots() {
  const count = getTodayDiaryCount();
  const dots = document.querySelectorAll('.diary-dots .dot');
  dots.forEach((dot, i) => dot.classList.toggle('filled', i < count));
  const dotsWrap = document.getElementById('diaryDots');
  if (dotsWrap) dotsWrap.setAttribute('aria-label', `今日已记 ${count}/5 条`);
}

function groupDiaryByDate(entries) {
  const groups = {};
  entries.forEach(e => {
    const key = new Date(e.timestamp).toDateString();
    if (!groups[key]) groups[key] = [];
    groups[key].push(e);
  });
  return Object.keys(groups)
    .sort((a, b) => new Date(b) - new Date(a))
    .map(date => ({ date, entries: groups[date] }));
}

const NOTE_COLORS = ['note-pink', 'note-blue', 'note-green'];

function renderDiaryTimeline() {
  const list = loadSuccessDiary().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const container = document.getElementById('diaryTimeline');
  if (!container) return;
  const groups = groupDiaryByDate(list);
  container.innerHTML = groups
    .map(({ date, entries }) => {
      const dateStr = new Date(date).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', year: 'numeric' });
      const isToday = date === new Date().toDateString();
      const dayTitle = isToday ? '今日成就集锦' : dateStr;
      const notesHtml = entries
        .map((e, i) => {
          const rotate = (i % 3) === 0 ? -1 : (i % 3) === 1 ? 1 : -0.5;
          const color = NOTE_COLORS[i % NOTE_COLORS.length];
          const imgHtml = e.image && String(e.image).startsWith('data:image')
            ? `<img class="diary-note-image" src="${e.image}" alt="" />`
            : '';
          const timeStr = new Date(e.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
          return `<article class="diary-note ${color}" style="--note-rotate: ${rotate}deg" data-id="${escapeHtml(e.id)}">
            ${imgHtml}
            <p class="diary-note-text">${escapeHtml(e.content || '')}</p>
            <p class="diary-note-time">${timeStr}</p>
          </article>`;
        })
        .join('');
      return `<section class="diary-day-group"><h3 class="diary-day-title">${escapeHtml(dayTitle)}</h3><div class="diary-notes">${notesHtml}</div></section>`;
    })
    .join('');
}

function triggerDiaryCelebration() {
  const el = document.getElementById('diaryCelebration');
  const confettiEl = document.getElementById('diaryConfetti');
  if (!el || !confettiEl) return;
  const colors = ['#c4a89a', '#9ba88d', '#8b9aab', '#d4c4b0'];
  confettiEl.innerHTML = '';
  for (let i = 0; i < 24; i++) {
    const s = document.createElement('span');
    s.style.left = Math.random() * 100 + '%';
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = Math.random() * 0.5 + 's';
    s.style.setProperty('--dx', (Math.random() - 0.5) * 100 + 'px');
    confettiEl.appendChild(s);
  }
  el.hidden = false;
  el.setAttribute('aria-hidden', 'false');
  setTimeout(() => {
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
  }, 2500);
}

function submitDiaryEntry() {
  const input = document.getElementById('diaryInput');
  const content = (input && input.value && input.value.trim()) || '';
  if (!content) return;
  const entries = loadSuccessDiary();
  const todayCountBefore = entries.filter(e => new Date(e.timestamp).toDateString() === new Date().toDateString()).length;
  const entry = {
    id: uid(),
    content: content.trim(),
    image: diaryPendingImage || null,
    timestamp: new Date().toISOString(),
    mood: null,
  };
  entries.unshift(entry);
  saveSuccessDiary(entries);
  diaryPendingImage = null;
  if (input) input.value = '';
  renderDiaryDots();
  renderDiaryTimeline();
  const todayCountAfter = getTodayDiaryCount();
  if (todayCountBefore < 5 && todayCountAfter >= 5) triggerDiaryCelebration();
}

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const panelId = btn.dataset.panel;
      document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', b === btn);
      });
      document.querySelectorAll('.tab-panel').forEach(p => {
        const isActive = p.id === panelId;
        p.classList.toggle('active', isActive);
        p.hidden = !isActive;
      });
      if (panelId === 'panel-diary') {
        renderDiaryDots();
        renderDiaryTimeline();
      }
    });
  });
}

function initAccordion() {
  document.querySelectorAll('.accordion-header').forEach((btn) => {
    btn.addEventListener('click', () => {
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      const panelId = btn.getAttribute('aria-controls');
      const panel = document.getElementById(panelId);
      btn.setAttribute('aria-expanded', !expanded);
      panel.hidden = expanded;
    });
  });
}

function init() {
  ['liquidAssets', 'fixedAssets', 'investmentAssets', 'receivables', 'liabilities'].forEach(renderItemList);
  renderReservePool();
  renderAllSums();

  document.querySelectorAll('.add-item').forEach((btn) => {
    const category = btn.closest('.accordion').dataset.category;
    btn.addEventListener('click', () => openAddItemModal(category));
  });

  document.getElementById('itemForm').addEventListener('submit', submitItemForm);
  document.querySelector('.btn-cancel').addEventListener('click', () => {
    document.getElementById('modal').setAttribute('aria-hidden', 'true');
    currentCategory = null;
    currentItemId = null;
  });

  document.getElementById('includeFixed').checked = !state.excludeFixedAssets;
  updatePerspectiveUI();
  document.getElementById('includeFixed').addEventListener('change', updatePerspectiveUI);

  document.querySelector('.add-reserve').addEventListener('click', openReserveModal);
  document.getElementById('reserveForm').addEventListener('submit', submitReserveForm);
  document.querySelector('.btn-cancel-reserve').addEventListener('click', () => {
    document.getElementById('reserveModal').setAttribute('aria-hidden', 'true');
  });

  document.getElementById('modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') e.target.setAttribute('aria-hidden', 'true');
  });
  document.getElementById('reserveModal').addEventListener('click', (e) => {
    if (e.target.id === 'reserveModal') e.target.setAttribute('aria-hidden', 'true');
  });

  renderAuditTrigger();
  document.getElementById('startAuditBtn').addEventListener('click', openAuditModal);
  document.getElementById('auditBtnNext').addEventListener('click', () => { updateAuditStep1(); goAuditStep2(); });
  document.getElementById('btnSubmitAuditOver').addEventListener('click', submitAudit);
  document.getElementById('btnSubmitAuditOk').addEventListener('click', submitAudit);
  document.querySelector('.btn-cancel-audit').addEventListener('click', () => document.getElementById('auditModal').setAttribute('aria-hidden', 'true'));
  document.getElementById('auditModal').addEventListener('click', (e) => { if (e.target.id === 'auditModal') e.target.setAttribute('aria-hidden', 'true'); });
  document.getElementById('auditLastMonthStart').addEventListener('input', updateAuditStep1);
  document.getElementById('auditMonthInflow').addEventListener('input', updateAuditStep1);

  initTabs();
  renderDiaryDots();
  renderDiaryTimeline();
  document.getElementById('diarySubmit').addEventListener('click', submitDiaryEntry);
  document.getElementById('diaryInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitDiaryEntry(); }
  });
  document.getElementById('diaryImageInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => { diaryPendingImage = reader.result; };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  initAccordion();
}

init();
