const viewportEl = document.getElementById('viewport');
const worldEl = document.getElementById('world');
const gridLayerEl = document.getElementById('grid-layer');
const tradeLinesLayer = document.getElementById('trade-lines-layer');
const tradeTextLayer = document.getElementById('trade-text-layer'); // Step A: Added new layer reference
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

// ---------- Global Routes State ----------
let globalRouteMode = 'none'; // Can be 'none', 'profit', or 'pct'
let globalRoutesCount = 5;
const toggleGlobalBtn = document.getElementById('toggle-global-routes');
const toggleGlobalPctBtn = document.getElementById('toggle-global-pct');
const globalCountInput = document.getElementById('global-routes-count');

if (toggleGlobalBtn) {
    toggleGlobalBtn.addEventListener('click', () => {
        if (globalRouteMode === 'profit') {
            globalRouteMode = 'none';
            toggleGlobalBtn.classList.remove('active-toggle');
        } else {
            globalRouteMode = 'profit';
            toggleGlobalBtn.classList.add('active-toggle');
            if (toggleGlobalPctBtn) toggleGlobalPctBtn.classList.remove('active-toggle');
        }
        if (globalRouteMode !== 'none') showGlobalTradeLines();
        else clearTradeLines();
    });
}

if (toggleGlobalPctBtn) {
    toggleGlobalPctBtn.addEventListener('click', () => {
        if (globalRouteMode === 'pct') {
            globalRouteMode = 'none';
            toggleGlobalPctBtn.classList.remove('active-toggle');
        } else {
            globalRouteMode = 'pct';
            toggleGlobalPctBtn.classList.add('active-toggle');
            if (toggleGlobalBtn) toggleGlobalBtn.classList.remove('active-toggle');
        }
        if (globalRouteMode !== 'none') showGlobalTradeLines();
        else clearTradeLines();
    });
}

if (globalCountInput) {
    globalCountInput.addEventListener('input', () => {
        const val = parseInt(globalCountInput.value, 10);
        if (!isNaN(val) && val > 0) {
            globalRoutesCount = val;
            if (globalRouteMode !== 'none') showGlobalTradeLines();
        }
    });
}

// ---------- City Menus Toggle State ----------
let cityMenusVisible = true;
const toggleCityMenusBtn = document.getElementById('toggle-city-menus');
if (toggleCityMenusBtn) {
    toggleCityMenusBtn.classList.add('active-toggle'); // ON by default
    toggleCityMenusBtn.addEventListener('click', () => {
        cityMenusVisible = !cityMenusVisible;
        toggleCityMenusBtn.classList.toggle('active-toggle', cityMenusVisible);
        document.querySelectorAll('.pin-chips').forEach(el => {
            el.style.display = cityMenusVisible ? 'flex' : 'none';
        });
    });
}

let cities = [];
let pendingCoords = null;
let activeCityId = null;
let sellRadius = parseFloat(sellRadiusInput.value) || 600;
let activeHoverState = null; // Tracks current lines to redraw dynamically on zoom/pan

sellRadiusInput.addEventListener('input', () => {
    const v = parseFloat(sellRadiusInput.value);
    if (!isNaN(v) && v > 0) sellRadius = v;
    if (globalRouteMode !== 'none') showGlobalTradeLines();
});

const MIN_SCALE = 0.15;
const MAX_SCALE = 4;
const GRID_CELL = 100;

let camera = { x: 0, y: 0, scale: 1 };

function applyCamera() {
    worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
    worldEl.style.setProperty('--pin-scale', (1 / camera.scale).toFixed(4));
    updateGrid();
    // Redraw lines on zoom/pan so text scale and offsets update dynamically
    if (activeHoverState) {
        if (activeHoverState.type === 'global') {
            showGlobalTradeLines();
        } else if (activeHoverState.type === 'hover') {
            showTradeLines(activeHoverState.city, activeHoverState.goodFilter);
        }
    }
}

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
    camera.x = clientX - rect.left - before.x * camera.scale;
    camera.y = clientY - rect.top - before.y * camera.scale;
    applyCamera();
}

let dragState = null;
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

viewportEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomAt(e.clientX, e.clientY, factor);
}, { passive: false });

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
    applyCamera();
});

async function loadCities() {
    const res = await fetch('/api/cities');
    cities = await res.json();
    renderPins();
}

function findCity(id) {
    return cities.find(c => c.id === id);
}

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
            chips.style.display = cityMenusVisible ? 'flex' : 'none'; // Respect toggle state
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
        pin.addEventListener('mouseleave', () => {
            if (globalRouteMode !== 'none') {
                showGlobalTradeLines();
            } else {
                clearTradeLines();
            }
        });

        worldEl.appendChild(pin);
    });

    if (globalRouteMode !== 'none') {
        showGlobalTradeLines();
    }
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

function renderLines(linesData) {
    const svgNS = 'http://www.w3.org/2000/svg';
    let maxProfit = -Infinity;
    let minProfit = Infinity;
    let hasValidPrices = false;

    linesData.forEach(l => {
        if (l.profit !== null) {
            hasValidPrices = true;
            if (l.profit > maxProfit) maxProfit = l.profit;
            if (l.profit < minProfit) minProfit = l.profit;
        }
    });

    linesData.forEach(l => {
        const dx = l.x2 - l.x1;
        const dy = l.y2 - l.y1;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist === 0) return;

        let color = '#c9922f';
        if (l.profit !== null) {
            if (l.profit < 0) {
                color = '#8c2f1f';
            } else if (hasValidPrices && l.profit === maxProfit) {
                color = '#3f5c3a';
            } else if (hasValidPrices && l.profit === minProfit) {
                color = '#d35400';
            } else {
                color = '#f1c40f';
            }
        }

        const ux = dx / dist;
        const uy = dy / dist;
        const pullBack = Math.min(2, dist * 0.6);
        const tipX = l.x2 - ux * pullBack;
        const tipY = l.y2 - uy * pullBack;

        const arrowLength = Math.min(16, dist * 0.3);
        const arrowWidth = 6;
        const baseX = tipX - ux * arrowLength;
        const baseY = tipY - uy * arrowLength;

        const nx = -uy;
        const ny = ux;

        const p1X = baseX + nx * arrowWidth;
        const p1Y = baseY + ny * arrowWidth;
        const p2X = baseX - nx * arrowWidth;
        const p2Y = baseY - ny * arrowWidth;

        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', l.x1);
        line.setAttribute('y1', l.y1);
        line.setAttribute('x2', baseX);
        line.setAttribute('y2', baseY);
        line.setAttribute('class', 'trade-line');
        line.style.stroke = color;
        tradeLinesLayer.appendChild(line);

        const arrow = document.createElementNS(svgNS, 'polygon');
        arrow.setAttribute('points', `${tipX},${tipY} ${p1X},${p1Y} ${p2X},${p2Y}`);
        arrow.style.fill = color;
        tradeLinesLayer.appendChild(arrow);

        if (l.goodName) {
            const midX = (l.x1 + baseX) / 2;
            const midY = (l.y1 + baseY) / 2;
            let angle = Math.atan2(dy, dx) * 180 / Math.PI;
            if (angle > 90 || angle < -90) {
                angle += 180;
            }

            // Offset in screen pixels, converted to world units to stay consistent while zooming
            const screenOffset = 14;
            const worldOffset = screenOffset / camera.scale;
            const textX = midX + nx * worldOffset;
            const textY = midY + ny * worldOffset;

            const g = document.createElementNS(svgNS, 'g');
            const S = 1 / camera.scale;
            // Transform group to counter camera scale so text stays readable and anchored correctly
            g.setAttribute('transform', `translate(${textX}, ${textY}) scale(${S}) rotate(${angle})`);

            const text = document.createElementNS(svgNS, 'text');
            text.setAttribute('x', 0);
            text.setAttribute('y', 0);
            text.setAttribute('text-anchor', 'middle');
            text.setAttribute('dominant-baseline', 'middle');
            text.setAttribute('class', 'trade-route-label');
            text.textContent = l.goodName;

            g.appendChild(text);
            tradeTextLayer.appendChild(g); // Step C: Appends text to the new top layer
        }
    });
}

function showTradeLines(hoveredCity, goodFilter) {
  clearTradeLines();
  activeHoverState = { type: 'hover', city: hoveredCity, goodFilter };
  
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
    
    let maxProfit = -Infinity;
    let sellsWanted = false;
    let bestGoodName = '';
    let bestBuyPrice = null; // New tracking variable for the base price

    (other.sell || []).forEach(sellItem => {
      const nameNorm = sellItem.name.trim().toLowerCase();
      if (wantedNames.has(nameNorm)) {
        sellsWanted = true;
        const buyItem = hoveredCity.buy.find(i => i.name.trim().toLowerCase() === nameNorm);
        if (buyItem) {
          const bPrice = parseFloat(buyItem.price);   
          const sPrice = parseFloat(sellItem.price);  
          
          if (!isNaN(bPrice) && !isNaN(sPrice)) {
            const profit = sPrice - bPrice;           
            if (profit > maxProfit) {
              maxProfit = profit;
              bestGoodName = buyItem.name;
              bestBuyPrice = bPrice; // Store the buy price to calculate % later
            }
          } else if (maxProfit === -Infinity) {
            bestGoodName = buyItem.name;
          }
        }
      }
    });

    if (sellsWanted) {
      let displayLabel = bestGoodName;
      
      // Format the label if valid prices were found
      if (maxProfit !== -Infinity) {
        const formattedProfit = Number(maxProfit.toFixed(2));
        
        // Calculate percentage gain if the buy price is greater than 0
        if (bestBuyPrice !== null && bestBuyPrice > 0) {
          const pctGain = Math.round((maxProfit / bestBuyPrice) * 100);
          displayLabel += ` (+${formattedProfit}, +${pctGain}%)`;
        } else {
          displayLabel += ` (+${formattedProfit})`;
        }
      }

      matches.push({
        city: other,
        profit: maxProfit === -Infinity ? null : maxProfit,
        goodName: displayLabel
      });
    }
  });

  const svgNS = 'http://www.w3.org/2000/svg';
  const ring = document.createElementNS(svgNS, 'circle');
  ring.setAttribute('cx', hoveredCity.x);
  ring.setAttribute('cy', hoveredCity.y);
  ring.setAttribute('r', sellRadius);
  ring.setAttribute('class', 'radius-ring');
  tradeLinesLayer.appendChild(ring);

  renderLines(matches.map(m => ({
    x1: hoveredCity.x,
    y1: hoveredCity.y,
    x2: m.city.x,
    y2: m.city.y,
    profit: m.profit,
    goodName: m.goodName
  })));
}

function showGlobalTradeLines() {
    clearTradeLines();
    activeHoverState = { type: 'global' };
    const allRoutes = [];
    cities.forEach(sourceCity => {
        cities.forEach(destCity => {
            if (sourceCity.id === destCity.id) return;
            const dx = destCity.x - sourceCity.x;
            const dy = destCity.y - sourceCity.y;
            if (Math.sqrt(dx * dx + dy * dy) > sellRadius) return;
            (sourceCity.buy || []).forEach(buyItem => {
                const bPrice = parseFloat(buyItem.price);
                // We must ensure bPrice > 0 to calculate percentage gain
                if (isNaN(bPrice) || bPrice <= 0) return;
                const buyName = buyItem.name.trim().toLowerCase();
                const originalBuyName = buyItem.name;
                (destCity.sell || []).forEach(sellItem => {
                    const sPrice = parseFloat(sellItem.price);
                    if (isNaN(sPrice)) return;
                    if (sellItem.name.trim().toLowerCase() === buyName) {
                        const profit = sPrice - bPrice;
                        const pctGain = (profit / bPrice) * 100;
                        allRoutes.push({
                            x1: sourceCity.x,
                            y1: sourceCity.y,
                            x2: destCity.x,
                            y2: destCity.y,
                            profit: profit, // Retained for color-coding logic
                            pctGain: pctGain,
                            goodName: originalBuyName
                        });
                    }
                });
            });
        });
    });

    // Sort based on which button is active
    if (globalRouteMode === 'pct') {
        allRoutes.sort((a, b) => b.pctGain - a.pctGain);
    } else {
        allRoutes.sort((a, b) => b.profit - a.profit);
    }

    // Format the text label to append the % gain if in percentage mode
    const routesToRender = allRoutes.slice(0, globalRoutesCount).map(r => {
        let displayLabel = r.goodName;
        if (globalRouteMode === 'pct') {
            displayLabel += ` (+${Math.round(r.pctGain)}%)`;
        } else if (globalRouteMode === 'profit') {
            // Using Number( .toFixed(2) ) keeps it clean by capping decimals to 2 
            // but hiding them if they are round numbers (like +50 instead of +50.00)
            const formattedProfit = Number(r.profit.toFixed(2));
            displayLabel += ` (+${formattedProfit})`;
        }
        return { ...r, goodName: displayLabel };
    });

    renderLines(routesToRender);
}

function clearTradeLines() {
  activeHoverState = null;
  tradeLinesLayer.innerHTML = '';
  tradeTextLayer.innerHTML = ''; // Step B: Clear the text layer too
}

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
newCityModal.addEventListener('click', (e) => {
    if (e.target === newCityModal) closeNewCityModal();
});
document.getElementById('new-city-form').addEventListener('submit', confirmNewCity);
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
        upBtn.innerHTML = '▲';
        upBtn.title = 'Move up';
        upBtn.disabled = index === 0;
        upBtn.addEventListener('click', () => moveItem(item.id, 'up', kind));

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.innerHTML = '▼';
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
        removeBtn.innerHTML = '×';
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

centerCamera();
loadCities();