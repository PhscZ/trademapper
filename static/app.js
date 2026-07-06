const viewportEl = document.getElementById('viewport');
const worldEl = document.getElementById('world');
const gridLayerEl = document.getElementById('grid-layer');
const tradeLinesLayer = document.getElementById('trade-lines-layer');
const sellRadiusInput = document.getElementById('sell-radius-input');

const zoomInBtn = document.getElementById('zoom-in');
const zoomOutBtn = document.getElementById('zoom-out');
const zoomResetBtn = document.getElementById('zoom-reset');

const newCityModal = document.getElementById('new-city-modal');
const newCityNameInput = document.getElementById('new-city-name');
const newCityCancel = document.getElementById('new-city-cancel');
const newCityConfirm = document.getElementById('new-city-confirm');

const cityModal = document.getElementById('city-modal');
const cityNameInput = document.getElementById('city-name-input');
const closeCityModalBtn = document.getElementById('close-city-modal');
const deleteCityBtn = document.getElementById('delete-city-btn');
const buyList = document.getElementById('buy-list');
const sellList = document.getElementById('sell-list');
const buyForm = document.getElementById('buy-form');
const sellForm = document.getElementById('sell-form');

let cities = [];
let pendingCoords = null;   // {x, y} world px for a new city
let activeCityId = null;    // city currently open in the trade modal
let sellRadius = parseFloat(sellRadiusInput.value) || 600;

sellRadiusInput.addEventListener('input', () => {
  const v = parseFloat(sellRadiusInput.value);
  if (!isNaN(v) && v > 0) sellRadius = v;
});

const MIN_SCALE = 0.15;
const MAX_SCALE = 4;
const GRID_CELL = 100; // fixed grid spacing in world units (doubled)

// ---------- Camera state ----------

let camera = { x: 0, y: 0, scale: 1 };

function applyCamera() {
  worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
  worldEl.style.setProperty('--pin-scale', (1 / camera.scale).toFixed(4));
  updateGrid();
}

// Grid spacing is fixed at GRID_CELL world units. It simply scales up/down
// visually with the camera zoom, like any other object on the map — no
// snapping or level-switching, so it never jumps or shifts underfoot.
function updateGrid() {
  const screenCell = GRID_CELL * camera.scale;
  const offsetX = mod(camera.x, screenCell);
  const offsetY = mod(camera.y, screenCell);

  gridLayerEl.style.backgroundSize = `${screenCell}px ${screenCell}px`;
  gridLayerEl.style.backgroundPosition = `${offsetX}px ${offsetY}px`;
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function centerCamera() {
  const vw = viewportEl.clientWidth;
  const vh = viewportEl.clientHeight;
  camera.scale = 1;
  camera.x = vw / 2;
  camera.y = vh / 2;
  applyCamera();
}

function clampScale(s) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

function screenToWorld(clientX, clientY) {
  const rect = viewportEl.getBoundingClientRect();
  const x = (clientX - rect.left - camera.x) / camera.scale;
  const y = (clientY - rect.top - camera.y) / camera.scale;
  return { x, y };
}

function zoomAt(clientX, clientY, factor) {
  const rect = viewportEl.getBoundingClientRect();
  const before = screenToWorld(clientX, clientY);
  camera.scale = clampScale(camera.scale * factor);
  // keep the point under the cursor fixed on screen
  camera.x = clientX - rect.left - before.x * camera.scale;
  camera.y = clientY - rect.top - before.y * camera.scale;
  applyCamera();
}

// ---------- Pan + click-to-add handling ----------

let dragState = null; // {startX, startY, camStartX, camStartY, moved}

viewportEl.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  dragState = {
    startX: e.clientX,
    startY: e.clientY,
    camStartX: camera.x,
    camStartY: camera.y,
    moved: false
  };
  viewportEl.classList.add('panning');
});

window.addEventListener('mousemove', (e) => {
  if (!dragState) return;
  const dx = e.clientX - dragState.startX;
  const dy = e.clientY - dragState.startY;
  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragState.moved = true;
  if (dragState.moved) {
    camera.x = dragState.camStartX + dx;
    camera.y = dragState.camStartY + dy;
    applyCamera();
  }
});

window.addEventListener('mouseup', (e) => {
  if (!dragState) return;
  const wasClick = !dragState.moved;
  viewportEl.classList.remove('panning');
  const target = e.target;
  const clickedOnPin = target.closest && target.closest('.city-pin');
  if (wasClick && !clickedOnPin) {
    const world = screenToWorld(e.clientX, e.clientY);
    pendingCoords = { x: world.x, y: world.y };
    openNewCityModal();
  }
  dragState = null;
});

// mouse wheel zoom
viewportEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  zoomAt(e.clientX, e.clientY, factor);
}, { passive: false });

// zoom buttons
zoomInBtn.addEventListener('click', () => {
  const rect = viewportEl.getBoundingClientRect();
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.25);
});
zoomOutBtn.addEventListener('click', () => {
  const rect = viewportEl.getBoundingClientRect();
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / 1.25);
});
zoomResetBtn.addEventListener('click', centerCamera);

window.addEventListener('resize', () => {
  // keep current center point stable-ish on resize
  applyCamera();
});

// ---------- Data loading ----------

async function loadCities() {
  const res = await fetch('/api/cities');
  cities = await res.json();
  renderPins();
}

function findCity(id) {
  return cities.find(c => c.id === id);
}

// ---------- Rendering ----------

function renderPins() {
  worldEl.querySelectorAll('.city-pin').forEach(el => el.remove());

  cities.forEach(city => {
    const pin = document.createElement('div');
    pin.className = 'city-pin';
    pin.style.left = city.x + 'px';
    pin.style.top = city.y + 'px';

    const dot = document.createElement('div');
    dot.className = 'pin-dot';

    const info = document.createElement('div');
    info.className = 'pin-info';

    const label = document.createElement('div');
    label.className = 'pin-label';
    label.textContent = city.name;
    info.appendChild(label);

    const hasBuy = city.buy && city.buy.length > 0;
    const hasSell = city.sell && city.sell.length > 0;
    if (hasBuy || hasSell) {
      const chips = document.createElement('div');
      chips.className = 'pin-chips';
      chips.appendChild(makeChip(city.buy, 'buy', 'Buy', city));
      chips.appendChild(makeChip(city.sell, 'sell', 'Sell', city));
      info.appendChild(chips);
    }

    pin.appendChild(dot);
    pin.appendChild(info);

    pin.addEventListener('mousedown', (e) => e.stopPropagation());
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      openCityModal(city.id);
    });
    pin.addEventListener('mouseenter', () => showTradeLines(city));
    pin.addEventListener('mouseleave', clearTradeLines);

    worldEl.appendChild(pin);
  });
}

function makeChip(items, kind, title, city) {
  const box = document.createElement('div');
  box.className = `chip-box ${kind}`;

  const heading = document.createElement('div');
  heading.className = 'chip-box-title';
  heading.textContent = title;
  box.appendChild(heading);

  const list = document.createElement('ol');
  list.className = 'chip-box-list';

  if (!items || items.length === 0) {
    const li = document.createElement('li');
    li.className = 'chip-empty';
    li.textContent = '\u2014';
    list.appendChild(li);
  } else {
    items.forEach(item => {
      const li = document.createElement('li');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'chip-name';
      nameSpan.textContent = item.name;
      li.appendChild(nameSpan);

      if (item.price) {
        const sep = document.createElement('span');
        sep.className = 'chip-sep';
        sep.textContent = '|';
        li.appendChild(sep);

        const price = document.createElement('span');
        price.className = 'chip-price';
        price.textContent = item.price;
        li.appendChild(price);
      }
      // Hovering a specific good this city wants to buy narrows the trade
      // lines down to just that good's sellers, instead of everything the
      // city buys. Leaving the good (but staying on the pin) reverts to
      // showing all of the city's buy goods again.
      if (kind === 'buy') {
        li.classList.add('chip-hoverable');
        li.addEventListener('mouseenter', (e) => {
          e.stopPropagation();
          showTradeLines(city, item.name);
        });
        li.addEventListener('mouseleave', (e) => {
          e.stopPropagation();
          showTradeLines(city);
        });
      }
      list.appendChild(li);
    });
  }

  box.appendChild(list);
  return box;
}

// ---------- Hover trade lines ----------
// When hovering a city, look at what it wants to BUY (or, if a specific
// good is hovered, just that one good), then find other cities within
// `sellRadius` world units that SELL a matching good, and draw a line to
// each — a quick visual for "where can I source/sell this".

function showTradeLines(hoveredCity, goodFilter) {
  clearTradeLines();
  if (!hoveredCity.buy || hoveredCity.buy.length === 0) return;

  const wantedNames = goodFilter
    ? new Set([goodFilter.trim().toLowerCase()])
    : new Set(hoveredCity.buy.map(i => i.name.trim().toLowerCase()));
  const matches = [];

  cities.forEach(other => {
    if (other.id === hoveredCity.id) return;
    const dx = other.x - hoveredCity.x;
    const dy = other.y - hoveredCity.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > sellRadius) return;
    const sellsWanted = (other.sell || []).some(i => wantedNames.has(i.name.trim().toLowerCase()));
    if (sellsWanted) matches.push(other);
  });

  const svgNS = 'http://www.w3.org/2000/svg';

  // Dashed radius ring around the hovered city, showing the search range.
  const ring = document.createElementNS(svgNS, 'circle');
  ring.setAttribute('cx', hoveredCity.x);
  ring.setAttribute('cy', hoveredCity.y);
  ring.setAttribute('r', sellRadius);
  ring.setAttribute('class', 'radius-ring');
  tradeLinesLayer.appendChild(ring);

  // Thick solid lines to each matching city.
  matches.forEach(match => {
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', hoveredCity.x);
    line.setAttribute('y1', hoveredCity.y);
    line.setAttribute('x2', match.x);
    line.setAttribute('y2', match.y);
    line.setAttribute('class', 'trade-line');
    tradeLinesLayer.appendChild(line);
  });
}

function clearTradeLines() {
  tradeLinesLayer.innerHTML = '';
}

// ---------- New city flow ----------

function openNewCityModal() {
  newCityNameInput.value = '';
  newCityModal.showModal();
  setTimeout(() => newCityNameInput.focus(), 50);
}

function closeNewCityModal() {
  if (newCityModal.open) newCityModal.close();
  pendingCoords = null;
}

newCityCancel.addEventListener('click', closeNewCityModal);

// Click on the backdrop area (outside the dialog's own box) closes it.
// For a <dialog>, a click that lands on the backdrop still targets the
// dialog element itself (not a descendant), so this check is reliable.
newCityModal.addEventListener('click', (e) => {
  if (e.target === newCityModal) closeNewCityModal();
});

// Submitting the form (Enter key or clicking "Found City") creates the city.
document.getElementById('new-city-form').addEventListener('submit', confirmNewCity);

// The dialog's native Escape-to-close still fires a 'close' event; make
// sure our own state (pendingCoords) is cleared then too.
newCityModal.addEventListener('close', () => {
  pendingCoords = null;
});

async function confirmNewCity(e) {
  if (e) e.preventDefault();
  if (!pendingCoords) return;
  const name = newCityNameInput.value.trim() || 'Unnamed';
  const res = await fetch('/api/cities', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, x: pendingCoords.x, y: pendingCoords.y })
  });
  const city = await res.json();
  cities.push(city);
  renderPins();
  closeNewCityModal();
}

// ---------- City trade modal ----------

function openCityModal(id) {
  activeCityId = id;
  const city = findCity(id);
  if (!city) return;
  cityNameInput.value = city.name;
  renderItemList(buyList, city.buy, 'buy');
  renderItemList(sellList, city.sell, 'sell');
  cityModal.showModal();
}

function closeCityModal() {
  if (cityModal.open) cityModal.close();
  activeCityId = null;
}

closeCityModalBtn.addEventListener('click', closeCityModal);
cityModal.addEventListener('click', (e) => {
  if (e.target === cityModal) closeCityModal();
});
cityModal.addEventListener('close', () => {
  activeCityId = null;
});

function renderItemList(listEl, items, kind) {
  listEl.innerHTML = '';
  if (!items || items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'item-empty';
    empty.textContent = 'Nothing listed yet.';
    listEl.appendChild(empty);
    return;
  }
  items.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'item-row';

    const reorder = document.createElement('div');
    reorder.className = 'item-reorder';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.innerHTML = '&#9650;';
    upBtn.title = 'Move up';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', () => moveItem(item.id, 'up', kind));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.innerHTML = '&#9660;';
    downBtn.title = 'Move down';
    downBtn.disabled = index === items.length - 1;
    downBtn.addEventListener('click', () => moveItem(item.id, 'down', kind));

    reorder.appendChild(upBtn);
    reorder.appendChild(downBtn);

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'item-name-edit';
    nameInput.value = item.name;
    nameInput.maxLength = 30;
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });
    nameInput.addEventListener('blur', () => renameItem(item.id, kind, { name: nameInput.value }));

    const priceInput = document.createElement('input');
    priceInput.type = 'text';
    priceInput.className = 'item-price-edit';
    priceInput.value = item.price || '';
    priceInput.placeholder = 'price';
    priceInput.maxLength = 20;
    priceInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') priceInput.blur(); });
    priceInput.addEventListener('blur', () => renameItem(item.id, kind, { price: priceInput.value }));

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-item';
    removeBtn.type = 'button';
    removeBtn.innerHTML = '&times;';
    removeBtn.title = 'Remove';
    removeBtn.addEventListener('click', () => removeItem(item.id));

    li.appendChild(reorder);
    li.appendChild(nameInput);
    li.appendChild(priceInput);
    li.appendChild(removeBtn);
    listEl.appendChild(li);
  });
}

async function renameItem(itemId, kind, changes) {
  const res = await fetch(`/api/items/${itemId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes)
  });
  const updated = await res.json();
  const city = findCity(activeCityId);
  if (!city) return;
  const idx = city[kind].findIndex(i => i.id === itemId);
  if (idx !== -1) city[kind][idx] = updated;
  renderPins();
  // No full list re-render needed here — the input already shows the
  // edited value, and re-rendering mid-edit would just steal focus.
}

async function moveItem(itemId, direction, kind) {
  const res = await fetch(`/api/items/${itemId}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ direction })
  });
  const updatedCity = await res.json();
  const idx = cities.findIndex(c => c.id === updatedCity.id);
  if (idx !== -1) cities[idx] = updatedCity;
  renderItemList(kind === 'buy' ? buyList : sellList, updatedCity[kind], kind);
  renderPins();
}

// Rename city (save on blur / Enter)
cityNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') cityNameInput.blur();
});
cityNameInput.addEventListener('blur', async () => {
  if (activeCityId === null) return;
  const newName = cityNameInput.value.trim() || 'Unnamed';
  const res = await fetch(`/api/cities/${activeCityId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName })
  });
  const updated = await res.json();
  const idx = cities.findIndex(c => c.id === activeCityId);
  if (idx !== -1) cities[idx] = updated;
  renderPins();
});

// Delete city
deleteCityBtn.addEventListener('click', async () => {
  if (activeCityId === null) return;
  const city = findCity(activeCityId);
  if (!city) return;
  const confirmed = window.confirm(`Remove ${city.name} and all its trade data? This cannot be undone.`);
  if (!confirmed) return;
  await fetch(`/api/cities/${activeCityId}`, { method: 'DELETE' });
  cities = cities.filter(c => c.id !== activeCityId);
  renderPins();
  closeCityModal();
});

// Add buy/sell items
buyForm.addEventListener('submit', (e) => submitItemForm(e, buyForm, 'buy'));
sellForm.addEventListener('submit', (e) => submitItemForm(e, sellForm, 'sell'));

async function submitItemForm(e, form, kind) {
  e.preventDefault();
  if (activeCityId === null) return;
  const nameInput = form.querySelector('.item-name-input');
  const priceInput = form.querySelector('.item-price-input');
  const name = nameInput.value.trim();
  const price = priceInput.value.trim();
  if (!name) return;

  const res = await fetch(`/api/cities/${activeCityId}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, name, price })
  });
  const item = await res.json();

  const city = findCity(activeCityId);
  if (city) {
    city[kind].push(item);
    renderItemList(kind === 'buy' ? buyList : sellList, city[kind], kind);
    renderPins();
  }

  nameInput.value = '';
  priceInput.value = '';
  nameInput.focus();
}

async function removeItem(itemId) {
  await fetch(`/api/items/${itemId}`, { method: 'DELETE' });
  const city = findCity(activeCityId);
  if (city) {
    city.buy = city.buy.filter(i => i.id !== itemId);
    city.sell = city.sell.filter(i => i.id !== itemId);
    renderItemList(buyList, city.buy, 'buy');
    renderItemList(sellList, city.sell, 'sell');
    renderPins();
  }
}

// ---------- Init ----------

centerCamera();
loadCities();
