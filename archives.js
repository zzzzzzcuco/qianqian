const ARCHIVES_KEY = 'xiaogou-audit-archives';
const STAMPS = { WORTH: 'worth_it', NECESSARY: 'necessary', IMPULSE: 'impulse' };
const RING_R = 42;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_R;

function loadArchives() {
  try {
    const raw = localStorage.getItem(ARCHIVES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function saveArchives(archives) {
  try {
    localStorage.setItem(ARCHIVES_KEY, JSON.stringify(archives));
  } catch (_) {}
}

// 从 localStorage 的 auditHistory (xiaogou-audit-archives) 提取所有带大额记录的数据
function flattenBigCards(archives) {
  const thisYear = new Date().getFullYear();
  const cards = [];
  archives.forEach(entry => {
    if (!entry.bigItems || !entry.bigItems.length) return;
    const auditDate = entry.date ? new Date(entry.date) : null;
    const isThisYear = !!(auditDate && auditDate.getFullYear() === thisYear);
    entry.bigItems.forEach((item, index) => {
      cards.push({
        auditId: entry.id,
        itemId: item.id || `audit-${entry.id}-${index}`,
        name: item.name,
        amount: item.amount,
        category: item.category,
        note: item.note || '',
        image: item.image || null,
        stamp: item.stamp || null,
        defense: entry.defense || '',
        date: entry.date,
        isThisYear,
      });
    });
  });
  return cards;
}

function formatMoney(n) {
  return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s == null ? '' : s;
  return div.innerHTML;
}

function setStamp(archives, auditId, itemId, stamp) {
  const entry = archives.find(e => e.id === auditId);
  if (!entry || !entry.bigItems) return;
  const index = entry.bigItems.findIndex(
    (b, i) => (b.id && b.id.toString() === itemId) || (!b.id && `audit-${auditId}-${i}` === itemId)
  );
  if (index === -1) return;
  const item = entry.bigItems[index];
  item.stamp = item.stamp === stamp ? null : stamp;
  if (!item.id) item.id = itemId;
}

function renderSummary(cards) {
  const thisYearCards = cards.filter(c => c.isThisYear);
  const totalAmount = thisYearCards.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const line = document.getElementById('summaryLine');
  if (line) {
    line.textContent = `今年已成功捕捉到 ${thisYearCards.length} 笔「大鱼」，共计支出 ¥${formatMoney(totalAmount)}`;
  }
}

function renderRing(cards) {
  const stamped = cards.filter(c => c.stamp && c.isThisYear);
  const worth = stamped.filter(c => c.stamp === STAMPS.WORTH).length;
  const necessary = stamped.filter(c => c.stamp === STAMPS.NECESSARY).length;
  const impulse = stamped.filter(c => c.stamp === STAMPS.IMPULSE).length;
  const total = worth + necessary + impulse;
  const elWorth = document.getElementById('ringWorth');
  const elNecessary = document.getElementById('ringNecessary');
  const elImpulse = document.getElementById('ringImpulse');
  if (!elWorth || !elNecessary || !elImpulse) return;
  if (total === 0) {
    elWorth.setAttribute('stroke-dasharray', '0 264');
    elWorth.setAttribute('stroke-dashoffset', '0');
    elNecessary.setAttribute('stroke-dasharray', '0 264');
    elNecessary.setAttribute('stroke-dashoffset', '0');
    elImpulse.setAttribute('stroke-dasharray', '0 264');
    elImpulse.setAttribute('stroke-dashoffset', '0');
    return;
  }
  const pW = (worth / total) * RING_CIRCUMFERENCE;
  const pN = (necessary / total) * RING_CIRCUMFERENCE;
  const pI = (impulse / total) * RING_CIRCUMFERENCE;
  elWorth.setAttribute('stroke-dasharray', `${pW} ${RING_CIRCUMFERENCE}`);
  elWorth.setAttribute('stroke-dashoffset', '0');
  elNecessary.setAttribute('stroke-dasharray', `${pN} ${RING_CIRCUMFERENCE}`);
  elNecessary.setAttribute('stroke-dashoffset', `-${pW}`);
  elImpulse.setAttribute('stroke-dasharray', `${pI} ${RING_CIRCUMFERENCE}`);
  elImpulse.setAttribute('stroke-dashoffset', `-${pW + pN}`);
}

function renderGallery(cards, archives) {
  const gallery = document.getElementById('gallery');
  if (!gallery) return;
  gallery.innerHTML = cards
    .map((card, i) => {
      const tilt = (i % 5) - 2;
      const imgBlock = card.image
        ? `<img class="polaroid-image" src="${escapeHtml(card.image)}" alt="" />`
        : '<div class="polaroid-placeholder" aria-hidden="true"></div>';
      const worthActive = card.stamp === STAMPS.WORTH ? ' active' : '';
      const necessaryActive = card.stamp === STAMPS.NECESSARY ? ' active' : '';
      const impulseActive = card.stamp === STAMPS.IMPULSE ? ' active' : '';
      return `
        <article class="polaroid" style="--tilt: ${tilt}deg" data-audit-id="${escapeHtml(card.auditId)}" data-item-id="${escapeHtml(card.itemId)}">
          <div class="polaroid-front">
            ${imgBlock}
            <p class="polaroid-amount">¥${formatMoney(card.amount)}</p>
            <p class="polaroid-date">${escapeHtml(formatDate(card.date))}</p>
            <p class="polaroid-name">${escapeHtml(card.name)}</p>
          </div>
          <div class="polaroid-back">
            <p class="polaroid-defense">${escapeHtml(card.defense)}</p>
            <div class="polaroid-stamps">
              <button type="button" class="stamp-btn worth${worthActive}" data-stamp="${STAMPS.WORTH}" title="值得的投资">🟢 值得的投资</button>
              <button type="button" class="stamp-btn necessary${necessaryActive}" data-stamp="${STAMPS.NECESSARY}" title="不得不出的血">🟠 不得不出的血</button>
              <button type="button" class="stamp-btn impulse${impulseActive}" data-stamp="${STAMPS.IMPULSE}" title="一时的头脑风暴">🔘 一时的头脑风暴</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  gallery.querySelectorAll('.stamp-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const polaroid = btn.closest('.polaroid');
      if (!polaroid) return;
      const auditId = polaroid.dataset.auditId;
      const itemId = polaroid.dataset.itemId;
      const stamp = btn.dataset.stamp;
      const archives = loadArchives();
      setStamp(archives, auditId, itemId, stamp);
      saveArchives(archives);
      run();
    });
  });
}

function run() {
  const archives = loadArchives();
  const cards = flattenBigCards(archives);
  renderSummary(cards);
  renderRing(cards);
  renderGallery(cards, archives);
}

run();
