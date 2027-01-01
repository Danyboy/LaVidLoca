(() => {
  'use strict';

  const A = window.LifeApp || {};
  const { state, t, parseD, setSelected, selectPlace, dayFor, fmtLong } = A;

  function emptyFC() {
    return { type: 'FeatureCollection', features: [] };
  }

  function placesFC() {
    return {
      type: 'FeatureCollection',
      features: (state.ds.places || []).map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { id: p.id, name: p.name, kind: p.kind },
      })),
    };
  }

  function mapTheme() {
    return document.documentElement.dataset.theme || 'dark';
  }

  function mapStyleURL() {
    const t = mapTheme();
    return (t === 'light' || t === 'coffee')
      ? 'https://tiles.openfreemap.org/styles/positron'
      : 'https://tiles.openfreemap.org/styles/dark';
  }

  function mapColors() {
    const t = mapTheme();
    if (t === 'light' || t === 'coffee') {
      return { stroke: '#ffffff', place: '#1f2937', text: '#334155', halo: '#ffffff' };
    }
    return { stroke: '#0b0e14', place: '#f8fafc', text: '#c7d2e4', halo: '#0b0e14' };
  }

  function mapEase(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function applyMapPalette(map) {
    const light = ['light', 'coffee'].includes(mapTheme());
    const coffee = mapTheme() === 'coffee';
    const set = (id, prop, value) => {
      try { map.setPaintProperty(id, prop, value); } catch (_) { /* missing layer in this style */ }
    };
    const c = light
      ? {
          bg: coffee ? '#f1e8da' : '#e9f1f3',
          water: coffee ? '#d5e1dc' : '#cfe5ee',
          park: coffee ? '#dfe9d2' : '#d8ecdf',
          wood: coffee ? '#d6e3cb' : '#d1e8db',
          landuse: coffee ? '#ece2d3' : '#e3ecec',
          building: coffee ? '#e2d6c4' : '#dbe6e5',
          waterway: coffee ? '#b9d2cc' : '#b4d7e5',
          road: coffee ? '#fffaf2' : '#ffffff',
          casing: coffee ? '#d3c6b3' : '#c5d6d8',
          path: coffee ? '#e4d8c6' : '#dce6e4',
          boundary: coffee ? 'rgba(120,90,60,0.20)' : 'rgba(70,95,105,0.18)',
          place: coffee ? '#4a3627' : '#31474f',
          waterLabel: coffee ? '#7f8d7f' : '#5c7f8f',
          roadLabel: coffee ? '#8a725d' : '#788e96',
          halo: coffee ? '#fffaf2' : '#ffffff',
          dot: coffee ? '#a36834' : '#007aff',
          dotStroke: '#ffffff',
          accent: coffee ? '#a36834' : '#007aff',
        }
      : {
          bg: '#07151f',
          water: '#0c2a3b',
          park: '#0d2927',
          wood: '#0f2a25',
          landuse: '#0c202b',
          building: '#122732',
          waterway: '#154358',
          road: '#1a3a47',
          casing: '#081b25',
          path: '#14313c',
          boundary: 'rgba(120,160,185,0.18)',
          place: '#c3d6e4',
          waterLabel: '#6e98ae',
          roadLabel: '#7595a6',
          halo: '#07151f',
          dot: '#64a8ff',
          dotStroke: '#07151f',
          accent: '#0a84ff',
        };
    set('background', 'background-color', c.bg);
    set('water', 'fill-color', c.water);
    set('park', 'fill-color', c.park);
    set('landcover_wood', 'fill-color', c.wood);
    set('landcover_wood', 'fill-opacity', 0.65);
    set('landuse_residential', 'fill-color', c.landuse);
    set('building', 'fill-color', c.building);
    set('waterway', 'line-color', c.waterway);
    for (const id of ['highway_major_casing', 'highway_motorway_casing', 'highway_motorway_bridge_casing', 'highway_major_subtle', 'highway_motorway_subtle']) {
      set(id, 'line-color', c.casing);
    }
    for (const id of ['highway_major_inner', 'highway_motorway_inner', 'highway_motorway_bridge_inner']) {
      set(id, 'line-color', c.road);
    }
    set('highway_minor', 'line-color', c.road);
    set('highway_path', 'line-color', c.path);
    set('road_pier', 'line-color', c.road);
    set('boundary_2', 'line-color', c.boundary);
    set('boundary_3', 'line-color', c.boundary);
    set('boundary_disputed', 'line-color', c.boundary);
    for (const layer of (map.getStyle().layers || [])) {
      if (layer.type !== 'symbol') continue;
      const id = layer.id || '';
      if (/^label_/.test(id)) {
        set(id, 'text-color', c.place);
        set(id, 'text-halo-color', c.halo);
      } else if (/water/.test(id)) {
        set(id, 'text-color', c.waterLabel);
        set(id, 'text-halo-color', c.halo);
      } else if (/highway-name/.test(id)) {
        set(id, 'text-color', c.roadLabel);
        set(id, 'text-halo-color', c.halo);
      }
    }
    for (const id of ['range-dots', 'place-dots']) {
      set(id, 'circle-color', id === 'range-dots' ? c.dot : c.place);
      set(id, 'circle-stroke-color', c.dotStroke);
    }
    set('range-clusters', 'circle-color', c.accent);
    set('range-clusters', 'circle-stroke-color', c.dotStroke);
    set('range-cluster-count', 'text-color', '#ffffff');
  }

  let mapFitOnLoad = true;
  let photoMarker = null;
  let photoPinEl = null;
  let lastPinKey = '';

  function initMap() {
    if (!window.maplibregl) return;
    let map;
    const mc = mapColors();
    const view = state.mapView || { center: [30.3, 55.0], zoom: 2.6 };
    try {
      map = new maplibregl.Map({
        container: 'map',
        style: mapStyleURL(),
        center: view.center,
        zoom: view.zoom,
        minZoom: 1,
        maxZoom: 16,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch (e) {
      console.warn('map unavailable', e);
      return;
    }
    state.map = map;
    map.on('moveend', () => {
      const c = map.getCenter();
      state.mapView = { center: [c.lng, c.lat], zoom: map.getZoom() };
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');

    // MapLibre starts a compact attribution expanded. Keep the required
    // copyright notice behind the small "i" button until the visitor opens it.
    const minimizeAttribution = () => {
      const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
      if (!el || !el.classList.contains('maplibregl-compact')) return;
      el.classList.remove('maplibregl-compact-show');
      el.removeAttribute('open');
    };
    minimizeAttribution();
    map.on('load', minimizeAttribution);
    map.on('idle', minimizeAttribution);
    map.on('drag', minimizeAttribution);
    map.on('resize', () => requestAnimationFrame(minimizeAttribution));
    map.on('styledata', () => requestAnimationFrame(minimizeAttribution));
    map.on('sourcedata', () => requestAnimationFrame(minimizeAttribution));
    map.on('error', (e) => {
      if (e && e.error) console.warn('map error', e.error.message || e.error);
    });
    map.on('load', () => {
      state.mapReady = true;
      map.addSource('range', { type: 'geojson', data: emptyFC(), cluster: true, clusterMaxZoom: 8, clusterRadius: 46 });
      map.addLayer({
        id: 'range-clusters',
        type: 'circle',
        source: 'range',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': themeColorForMap('--accent', '#0a84ff'),
          'circle-opacity': 0.94,
          'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 14, 10, 18, 50, 23, 200, 29, 1000, 34],
          'circle-stroke-width': 3,
          'circle-stroke-color': mc.stroke,
          'circle-stroke-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'range-cluster-count',
        type: 'symbol',
        source: 'range',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#ffffff' },
      });
      map.addLayer({
        id: 'range-dots',
        type: 'circle',
        source: 'range',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2.4, 6, 4.2, 9, 6.5, 12, 9.5, 16, 13],
          'circle-color': ['match', ['get', 'kind'], 'trip', themeColorForMap('--trip', '#c4a7f5'), 'home', themeColorForMap('--photo', '#8bb8f8'), themeColorForMap('--spend', '#ff9f0a')],
          'circle-opacity': 0.78,
          'circle-stroke-width': 1.2,
          'circle-stroke-color': mc.stroke,
        },
      });
      map.addLayer({
        id: 'range-cluster-hit',
        type: 'circle',
        source: 'range',
        filter: ['has', 'point_count'],
        paint: { 'circle-radius': 36, 'circle-opacity': 0.001, 'circle-color': '#000000' },
      });
      applyMapPalette(map);
      map.addSource('places', { type: 'geojson', data: placesFC() });
      map.addLayer({
        id: 'place-dots',
        type: 'circle',
        source: 'places',
        paint: {
          'circle-radius': 4,
          'circle-color': mc.place,
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': mc.stroke,
        },
      });
      map.addLayer({
        id: 'place-labels',
        type: 'symbol',
        source: 'places',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': mc.text,
          'text-halo-color': mc.halo,
          'text-halo-width': 1.4,
        },
      });
      map.addSource('selected', { type: 'geojson', data: emptyFC() });
      map.addLayer({
        id: 'selected-halo',
        type: 'circle',
        source: 'selected',
        paint: { 'circle-radius': 24, 'circle-color': '#c4b5fd', 'circle-opacity': 0.18 },
      });
      map.addLayer({
        id: 'selected-dot',
        type: 'circle',
        source: 'selected',
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#c4b5fd',
        },
      });
      // Clicking a dot is deliberately forgiving: dots can be only 2–3 px
      // at low zoom, so a click within 10 px of one selects the nearest dot.
      const dotBBox = (point) => [
        [point.x - 24, point.y - 24],
        [point.x + 24, point.y + 24],
      ];
      const ranked = (features, point) => features
        .map((feature) => {
          const coords = feature.geometry && feature.geometry.coordinates;
          if (!coords) return null;
          const screen = map.project(coords);
          const dist = (screen.x - point.x) ** 2 + (screen.y - point.y) ** 2;
          const kind = (feature.properties || {}).kind;
          const home = kind === 'home' || kind === 'dacha' || kind === 'rent';
          return { feature, dist, home };
        })
        .filter(Boolean)
        .sort((a, b) => a.dist - b.dist);

      const featuresAt = (point) => map.queryRenderedFeatures(dotBBox(point), {
        layers: ['range-clusters', 'range-cluster-count', 'range-cluster-hit', 'range-dots', 'place-dots', 'place-labels'],
      });

      const preferNonHome = (items) => {
        const nonHome = items.filter((item) => !item.home);
        return nonHome.length ? nonHome : items;
      };

      const exitStory = () => {
        if (window.LifeApp && typeof window.LifeApp.stopStory === 'function') {
          window.LifeApp.stopStory();
        }
      };

      // Buttons inside the MapLibre popup need explicit touch handling on
      // iOS: a touchend can be swallowed before the synthetic click fires.
      const activate = (button, action) => {
        let done = false;
        const run = (event) => {
          if (event) {
            event.preventDefault();
            event.stopPropagation();
          }
          if (done) return;
          done = true;
          action();
        };
        button.addEventListener('click', run);
        button.addEventListener('touchend', run, { passive: false });
      };

      const showDayPicker = (dates, lngLat, places = []) => {
        const box = document.createElement('div');
        box.className = 'map-day-picker';
        const title = document.createElement('div');
        title.className = 'map-day-picker-title';
        title.textContent = `${dates.length} ${t('common.days')}`;
        box.appendChild(title);
        for (const place of places) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'map-day-picker-item map-day-picker-place';
          button.textContent = place.name;
          activate(button, () => {
            selectPlace(place.id);
            popup.remove();
          });
          box.appendChild(button);
        }
        for (const date of dates.slice().sort((a, b) => b.localeCompare(a))) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'map-day-picker-item';
          button.textContent = fmtLong(parseD(date));
          activate(button, () => {
            exitStory();
            setSelected(parseD(date), { focus: true, open: false });
            popup.remove();
          });
          box.appendChild(button);
        }
        const popup = new maplibregl.Popup({ offset: 12, closeButton: true, maxWidth: '280px' })
          .setLngLat(lngLat)
          .setDOMContent(box)
          .addTo(map);
      };

      let lastTapAt = 0;
      const handleMapTap = (point, lngLat) => {
        const now = performance.now();
        if (now - lastTapAt < 250) return;
        lastTapAt = now;
        const features = featuresAt(point);
        if (!features.length) return;
        const clusterHit = features.find((f) => f.layer.id === 'range-clusters' || f.layer.id === 'range-cluster-count' || f.layer.id === 'range-cluster-hit');
        if (clusterHit && clusterHit.properties && clusterHit.properties.cluster_id != null) {
          const clusterId = clusterHit.properties.cluster_id;
          const src = map.getSource('range');
          if (src && typeof src.getClusterExpansionZoom === 'function') {
            Promise.resolve(src.getClusterExpansionZoom(clusterId)).then((z) => {
              map.easeTo({
                center: clusterHit.geometry.coordinates,
                zoom: Math.min(16, (Number(z) || 5) + 0.35),
                duration: 850,
                padding: mapPadding(),
                easing: mapEase,
              });
            }).catch(() => {});
          }
          return;
        }
        const ranges = preferNonHome(ranked(features.filter((f) => f.layer.id === 'range-dots'), point));
        const placeItems = preferNonHome(ranked(features.filter((f) => f.layer.id === 'place-dots' || f.layer.id === 'place-labels'), point));
        if (!ranges.length) {
          if (placeItems.length && placeItems[0].feature.properties.id) {
            selectPlace(placeItems[0].feature.properties.id);
          }
          return;
        }
        const first = ranges[0];
        if (placeItems.length && placeItems[0].dist + 4 < first.dist) {
          selectPlace(placeItems[0].feature.properties.id);
          return;
        }
        const cluster = ranges.filter((item) => item.dist <= first.dist + 12);
        const dates = [...new Set(cluster.map((item) => item.feature.properties.date).filter(Boolean))];
        const nearbyPlaces = placeItems.filter((item) => item.dist <= first.dist + 16);
        const placeOptions = nearbyPlaces
          .map((item) => item.feature.properties)
          .filter((place, i, all) => place.id && all.findIndex((other) => other.id === place.id) === i);
        if (dates.length > 1 || (nearbyPlaces.length && nearbyPlaces[0].dist <= first.dist + 4)) {
          showDayPicker(dates, lngLat, placeOptions);
          return;
        }
        if (first.feature.properties.date) {
          exitStory();
          setSelected(parseD(first.feature.properties.date), { focus: true, open: false });
        }
      };

      map.on('click', (e) => handleMapTap(e.point, e.lngLat));

      // iOS can treat a slightly moving finger as a map drag and never emit
      // a click. A short, nearly stationary touch is handled here explicitly.
      let touchStart = null;
      const canvasEl = map.getCanvas();
      canvasEl.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) { touchStart = null; return; }
        const touch = e.touches[0];
        touchStart = { x: touch.clientX, y: touch.clientY, at: Date.now() };
      }, { passive: true });
      canvasEl.addEventListener('touchend', (e) => {
        if (!touchStart || !e.changedTouches.length) { touchStart = null; return; }
        const touch = e.changedTouches[0];
        const dx = touch.clientX - touchStart.x;
        const dy = touch.clientY - touchStart.y;
        const elapsed = Date.now() - touchStart.at;
        touchStart = null;
        if (Math.hypot(dx, dy) > 12 || elapsed > 600) return;
        const rect = canvasEl.getBoundingClientRect();
        const point = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
        handleMapTap(point, map.unproject([point.x, point.y]));
      }, { passive: true });
      let cursorCheckedAt = 0;
      map.on('mousemove', (e) => {
        const now = performance.now();
        if (now - cursorCheckedAt < 50) return;
        cursorCheckedAt = now;
        map.getCanvas().style.cursor = featuresAt(e.point).length ? 'pointer' : '';
      });
      updateMap(mapFitOnLoad, false);
      mapFitOnLoad = true;
      setTimeout(() => { map.resize(); map.triggerRepaint(); }, 120);
    });
  }

  function themeColorForMap(name, fallback) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  function mapPadding() {
    const H = window.innerHeight;
    const W = window.innerWidth;
    if (W <= 860) {
      const open = document.querySelector('#dayPanel.open');
      const landscape = W > H && H <= 560;
      if (landscape) {
        const target = open ? Math.min(H * 0.95, 860) : H * 0.68;
        return { top: 64, bottom: Math.min(target + 10, H * 0.78), left: 20, right: 20 };
      }
      const peek = Math.min(450, Math.max(366, H * 0.50));
      const full = Math.min(H * 0.91, 860);
      const target = open ? full : peek;
      return { top: 138, bottom: Math.min(target + 18, H * 0.68), left: 24, right: 24 };
    }
    const panelClosed = !!document.querySelector('#app.panel-closed');
    const collapsed = !!document.querySelector('#app.timeline-collapsed');
    return {
      top: 108,
      bottom: collapsed ? 68 : 238,
      left: 28,
      right: panelClosed ? 28 : 424,
    };
  }

  function ensurePhotoPin(map) {
    if (photoMarker) return;
    const wrap = document.createElement('div');
    wrap.className = 'map-photo-pin-marker';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'map-photo-pin';
    btn.hidden = true;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const app = window.LifeApp || {};
      if (app.setSheetOpen) app.setSheetOpen(!document.querySelector('#dayPanel.open'));
    });
    wrap.appendChild(btn);
    photoPinEl = btn;
    photoMarker = new maplibregl.Marker({ element: wrap, anchor: 'bottom', offset: [0, -4] }).setLngLat([0, 0]).addTo(map);
  }

  function updatePhotoPin(map) {
    ensurePhotoPin(map);
    if (!photoPinEl || !photoMarker) return;
    const day = dayFor(state.selected);
    if (!day || typeof day.lon !== 'number' || typeof day.lat !== 'number') {
      photoPinEl.hidden = true;
      return;
    }
    const photos = day.photos || [];
    const photo = photos.find((p) => p && p.id && (p.favorite || p.url)) || photos.find((p) => p && (p.id || p.url)) || null;
    const src = photo ? (photo.url || (photo.id ? '/api/photo/' + encodeURIComponent(photo.id) + '?size=thumb' : '')) : '';
    const count = day.photo_count || photos.length || 0;
    const key = [day.date, src, count, day.place || day.city || ''].join('|');
    photoMarker.setLngLat([day.lon, day.lat]);
    photoPinEl.hidden = false;
    if (key === lastPinKey) return;
    lastPinKey = key;
    photoPinEl.innerHTML = '';
    photoPinEl.setAttribute('aria-label', fmtLong(parseD(day.date)) + (day.place || day.city ? ' · ' + (day.place || day.city) : ''));
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.loading = 'eager';
      img.decoding = 'async';
      photoPinEl.appendChild(img);
      if (count > 1) {
        const badge = document.createElement('span');
        badge.className = 'pin-count';
        badge.textContent = String(count);
        photoPinEl.appendChild(badge);
      }
    } else {
      const fallback = document.createElement('span');
      fallback.className = 'pin-date';
      const dd = document.createElement('b');
      dd.textContent = day.date.slice(8, 10);
      const mm = document.createElement('small');
      mm.textContent = day.date.slice(5, 7) + ' · ' + day.date.slice(0, 4);
      fallback.appendChild(dd);
      fallback.appendChild(mm);
      photoPinEl.appendChild(fallback);
    }
    photoPinEl.classList.remove('pin-pop');
    void photoPinEl.offsetWidth;
    photoPinEl.classList.add('pin-pop');
  }

  function reloadMapForTheme() {
    if (!state.map) return;
    const c = state.map.getCenter();
    state.mapView = { center: [c.lng, c.lat], zoom: state.map.getZoom() };
    mapFitOnLoad = false;
    state.mapReady = false;
    state.map.remove();
    state.map = null;
    photoMarker = null;
    photoPinEl = null;
    lastPinKey = '';
    initMap();
  }

  function updateMap(fit, focus) {
    const map = state.map;
    if (!map || !state.mapReady) return;
    const { from, to } = state.range;
    const homePlaces = (state.ds.places || []).filter((p) => ['home', 'rent', 'dacha'].includes(p.kind));
    const homeIds = new Set(homePlaces.map((p) => p.id));
    const homeCities = new Set(homePlaces.map((p) => p.city).filter(Boolean));
    const isHomeDay = (d) =>
      ['home', 'rent', 'dacha'].includes(d.place_kind) ||
      homeIds.has(d.place_id) ||
      homeCities.has(d.city);
    const all = [];
    for (const d of state.days) {
      if (typeof d.lat !== 'number' || typeof d.lon !== 'number') continue;
      const t = parseD(d.date);
      if (t < from || t >= to) continue;
      all.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [d.lon, d.lat] },
        properties: {
          date: d.date,
          trip: !!d.trip_id,
          kind: d.trip_id ? 'trip' : (['home', 'rent', 'dacha'].includes(d.place_kind) ? 'home' : 'other'),
          photos: d.photo_count || 0,
          home: isHomeDay(d),
        },
      });
    }
    let features = all;
    if (all.length > 800) {
      // Keep every trip and every photo day outside home places. Home photo
      // days and photo-less days are sampled to fill the remaining budget.
      const isPriority = (f) => f.properties.trip || (f.properties.photos > 0 && !f.properties.home);
      const priority = all.filter(isPriority);
      const rest = all.filter((f) => !isPriority(f));
      const budget = Math.max(0, 3000 - priority.length);
      let sampled = [];
      if (budget > 0 && rest.length) {
        const step = Math.max(1, Math.ceil(rest.length / budget));
        sampled = rest.filter((f, i) => i % step === 0);
      }
      features = priority.concat(sampled);
    }
    const src = map.getSource('range');
    if (src) src.setData({ type: 'FeatureCollection', features });

    const day = dayFor(state.selected);
    const sel = day && typeof day.lat === 'number' && typeof day.lon === 'number'
      ? {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [day.lon, day.lat] },
            properties: { date: day.date },
          }],
        }
      : emptyFC();
    const ssrc = map.getSource('selected');
    if (ssrc) ssrc.setData(sel);
    updatePhotoPin(map);

    if (fit) {
      const pts = features.map((f) => f.geometry.coordinates);
      if (day && typeof day.lon === 'number') pts.push([day.lon, day.lat]);
      if (pts.length) {
        if (pts.length === 1) {
          map.flyTo({ center: pts[0], zoom: 3.5, duration: 500 });
        } else {
          let minLon = pts[0][0], maxLon = pts[0][0], minLat = pts[0][1], maxLat = pts[0][1];
          for (const [lon, lat] of pts) {
            minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
            minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
          }
          map.fitBounds([[minLon, minLat], [maxLon, maxLat]], {
            padding: mapPadding(),
            maxZoom: 9,
            duration: 720,
            easing: mapEase,
          });
        }
      }
    }
    if (focus && day && typeof day.lon === 'number') {
      map.easeTo({
        center: [day.lon, day.lat],
        zoom: Math.min(9.5, Math.max(map.getZoom(), day.city ? 6.8 : 5.2)),
        duration: 900,
        padding: mapPadding(),
        easing: mapEase,
      });
    }
  }


  window.LifeMap = {
    init: initMap,
    reloadTheme: reloadMapForTheme,
    update: updateMap,
  };
})();
