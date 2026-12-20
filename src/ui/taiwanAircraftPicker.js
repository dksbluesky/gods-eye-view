import { applicationPinia } from './vueRuntime.js';
import { useEntityCardStore } from './stores/entityCard.js';

const TAIWAN_CENTER = { lat: 23.7, lon: 121.0 };
const TAIWAN_RADIUS_KM = 300;
const REFRESH_MS = 3000;
const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function formatAltitude(record) {
  if (record.onGround) return 'GND';
  const altM = record.altitudeM ?? record.renderAltitudeM;
  if (!Number.isFinite(altM)) return '—';
  const ft = Math.round(altM * 3.28084);
  return `${ft.toLocaleString()} ft`;
}

function formatSpeed(record) {
  if (!Number.isFinite(record.speedMps)) return '—';
  const kts = Math.round(record.speedMps * 1.94384);
  return `${kts} kt`;
}

function injectStyles(doc) {
  if (doc.getElementById('tw-aircraft-picker-styles')) return;
  const style = doc.createElement('style');
  style.id = 'tw-aircraft-picker-styles';
  style.textContent = `
    .tw-picker-root {
      position: fixed;
      bottom: 24px;
      left: 240px;
      z-index: 40;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      color: #e5e7eb;
      pointer-events: auto;
      max-width: calc(100vw - 260px);
    }
    .tw-picker-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(10, 15, 24, 0.88);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: #e5e7eb;
      padding: 7px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      cursor: pointer;
      backdrop-filter: blur(10px);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    }
    .tw-picker-toggle:hover {
      border-color: rgba(56, 189, 248, 0.7);
    }
    .tw-picker-count {
      background: rgba(56, 189, 248, 0.2);
      color: #38bdf8;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 11px;
    }
    .tw-picker-panel {
      margin-top: 6px;
      width: 310px;
      max-width: calc(100vw - 28px);
      max-height: min(440px, calc(100vh - 150px));
      display: flex;
      flex-direction: column;
      background: rgba(10, 15, 24, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 10px;
      backdrop-filter: blur(12px);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
      overflow: hidden;
    }
    .tw-picker-panel.is-collapsed {
      display: none;
    }
    .tw-picker-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #94a3b8;
    }
    .tw-picker-list {
      overflow-y: auto;
      overflow-x: hidden;
      padding: 4px;
    }
    .tw-picker-empty {
      padding: 18px 12px;
      text-align: center;
      font-size: 12px;
      color: #94a3b8;
    }
    .tw-picker-item {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 8px 10px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .tw-picker-item:hover {
      background: rgba(56, 189, 248, 0.12);
    }
    .tw-picker-item.is-military {
      border-left: 2px solid #f59e0b;
    }
    .tw-picker-row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
    }
    .tw-picker-callsign {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tw-picker-mil-badge {
      background: rgba(245, 158, 11, 0.2);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.45);
      border-radius: 4px;
      padding: 0 5px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      flex-shrink: 0;
    }
    .tw-picker-type {
      color: #94a3b8;
      font-size: 11px;
      font-weight: 500;
      flex-shrink: 0;
    }
    .tw-picker-row-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: #94a3b8;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 640px) {
      .tw-picker-root {
        top: 64px;
        bottom: auto;
        left: 10px;
        right: 10px;
        max-width: calc(100vw - 20px);
      }
      .tw-picker-panel {
        width: 100%;
        max-width: 100%;
        max-height: 45vh;
      }
    }
  `;
  doc.head.appendChild(style);
}

/**
 * Mounts a collapsible Taiwan-first aircraft picker that reuses existing
 * `flights` and `military` layers' `getAnalystRecords` and `pickById`.
 */
export function mountTaiwanAircraftPicker({ catalog, doc = document }) {
  if (!catalog || !doc?.body) return () => {};
  injectStyles(doc);

  const root = doc.createElement('div');
  root.className = 'tw-picker-root';

  const isPhone = typeof window !== 'undefined' && window.innerWidth <= 640;
  let collapsed = isPhone;

  const toggleBtn = doc.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'tw-picker-toggle';
  toggleBtn.innerHTML = `<span>TAIWAN AIR</span><span class="tw-picker-count">0</span>`;

  const panel = doc.createElement('div');
  panel.className = `tw-picker-panel${collapsed ? ' is-collapsed' : ''}`;

  const header = doc.createElement('div');
  header.className = 'tw-picker-header';
  header.innerHTML = `<span>Within 300 km · Dist</span><span>Alt / Spd</span>`;

  const listEl = doc.createElement('div');
  listEl.className = 'tw-picker-list';

  panel.appendChild(header);
  panel.appendChild(listEl);
  root.appendChild(toggleBtn);
  root.appendChild(panel);
  doc.body.appendChild(root);

  const countEl = toggleBtn.querySelector('.tw-picker-count');

  function setCollapsed(next) {
    collapsed = next;
    panel.classList.toggle('is-collapsed', collapsed);
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  }

  toggleBtn.addEventListener('click', () => setCollapsed(!collapsed));

  function collectNearbyAircraft() {
    const flightsLayer = catalog.get?.('flights') ?? null;
    const militaryLayer =
      catalog.get?.('militaryFlights') ?? catalog.get?.('military') ?? null;

    const byIcao = new Map();
    const addRecords = (layer, isMilitaryLayer) => {
      if (!layer || typeof layer.getAnalystRecords !== 'function') return;
      const records = layer.getAnalystRecords(2000) || [];
      for (const rec of records) {
        if (!rec || !Number.isFinite(rec.lat) || !Number.isFinite(rec.lon)) {
          continue;
        }
        const distKm = haversineKm(
          TAIWAN_CENTER.lat,
          TAIWAN_CENTER.lon,
          rec.lat,
          rec.lon,
        );
        if (distKm > TAIWAN_RADIUS_KM) continue;
        const isMil = Boolean(rec.military || isMilitaryLayer);
        const existing = byIcao.get(rec.icao24);
        if (!existing || (isMil && !existing.isMil)) {
          byIcao.set(rec.icao24, {
            rec,
            distKm,
            isMil,
            layer,
            layerId: isMilitaryLayer ? 'military' : 'flights',
          });
        }
      }
    };

    addRecords(flightsLayer, false);
    addRecords(militaryLayer, true);

    return Array.from(byIcao.values()).sort((a, b) => a.distKm - b.distKm);
  }

  function render() {
    const items = collectNearbyAircraft();
    countEl.textContent = String(items.length);

    if (items.length === 0) {
      listEl.innerHTML = `<div class="tw-picker-empty">Waiting for aircraft near Taiwan…</div>`;
      return;
    }

    const frag = doc.createDocumentFragment();
    for (const { rec, distKm, isMil, layer, layerId } of items) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `tw-picker-item${isMil ? ' is-military' : ''}`;

      const label = rec.callsign || rec.registration || rec.icao24;
      const type = rec.typeCode || '';

      btn.innerHTML = `
        <div class="tw-picker-row-top">
          <span class="tw-picker-callsign">
            ${isMil ? '<span class="tw-picker-mil-badge">MIL</span>' : ''}
            <span>${label}</span>
          </span>
          <span class="tw-picker-type">${type}</span>
        </div>
        <div class="tw-picker-row-meta">
          <span>${Math.round(distKm)} km</span>
          <span>${formatAltitude(rec)} · ${formatSpeed(rec)}</span>
        </div>
      `;

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cardStore = useEntityCardStore(applicationPinia());
        const opened = cardStore?.open?.({ layerId, id: rec.icao24 });
        if (!opened && typeof layer?.pickById === 'function') {
          layer.pickById(rec.icao24, { origin: 'user', center: true });
        }
        if (typeof window !== 'undefined' && window.innerWidth <= 640) {
          setCollapsed(true);
        }
      });

      frag.appendChild(btn);
    }

    listEl.innerHTML = '';
    listEl.appendChild(frag);
  }

  render();
  const timer = setInterval(render, REFRESH_MS);

  return () => {
    clearInterval(timer);
    root.remove();
  };
}
