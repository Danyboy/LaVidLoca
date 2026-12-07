(() => {
  'use strict';

  const A = window.LifeApp || {};
  const { state, t, esc, parseD, setSelected, selectPlace, dayFor, fmtLong, stopStory } = A;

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

  let mapFitOnLoad = true;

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
      map.addSource('range', { type: 'geojson', data: emptyFC() });
      map.addLayer({
        id: 'range-dots',
        type: 'circle',
        source: 'range',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2.2, 6, 4.6, 9, 7.5, 12, 10.5, 16, 13],
          'circle-color': ['match', ['get', 'kind'], 'trip', themeColorForMap('--trip', '#c4a7f5'), 'home', themeColorForMap('--photo', '#8bb8f8'), themeColorForMap('--spend', '#f29e6b')],
          'circle-opacity': 0.72,
          'circle-stroke-width': 1,
          'circle-stroke-color': mc.stroke,
        },
      });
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
        paint: { 'circle-radius': 22, 'circle-color': '#c4b5fd', 'circle-opacity': 0.18 },
      });
      map.addLayer({
        id: 'selected-dot',
        type: 'circle',
        source: 'selected',
        paint: {
          'circle-radius': 7,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#c4b5fd',
        },
      });
      // Clicking a dot is deliberately forgiving: dots can be only 2–3 px
      // at low zoom, so a click within 10 px of one selects the nearest dot.
      const dotBBox = (point) => [
        [point.x - 14, point.y - 14],
        [point.x + 14, point.y + 14],
      ];
      const ranked = (features, point) => features
        .map((feature) => {
          const coords = feature.geometry && feature.geometry.coordinates;
          if (!coords) return null;
          const screen = map.project(coords);
          const dist = (screen.x - point.x) ** 2 + (screen.y - point.y) ** 2;
          return { feature, dist };
        })
        .filter(Boolean)
        .sort((a, b) => a.dist - b.dist);

      const featuresAt = (point) => map.queryRenderedFeatures(dotBBox(point), {
        layers: ['range-dots', 'place-dots', 'place-labels'],
      });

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
          button.addEventListener('click', () => {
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
          button.addEventListener('click', () => {
            stopStory();
            setSelected(parseD(date), { focus: true, open: true });
            popup.remove();
          });
          box.appendChild(button);
        }
        const popup = new maplibregl.Popup({ offset: 12, closeButton: true, maxWidth: '280px' })
          .setLngLat(lngLat)
          .setDOMContent(box)
          .addTo(map);
      };

      map.on('click', (e) => {
        const features = featuresAt(e.point);
        if (!features.length) return;
        const ranges = ranked(features.filter((f) => f.layer.id === 'range-dots'), e.point);
        const placeItems = ranked(features.filter((f) => f.layer.id === 'place-dots' || f.layer.id === 'place-labels'), e.point);
        if (!ranges.length) {
          if (placeItems.length && placeItems[0].feature.properties.id) {
            selectPlace(placeItems[0].feature.properties.id);
          }
          return;
        }
        const first = ranges[0];
        // A place marker is selected only when it is clearly closer than the
        // nearest day dot. If both sit on the same point, the picker below
        // offers the place and the days together.
        if (placeItems.length && placeItems[0].dist + 4 < first.dist) {
          selectPlace(placeItems[0].feature.properties.id);
          return;
        }
        // Days at home share the same coordinates. Show a small date picker
        // instead of silently selecting only the first stacked feature.
        const cluster = ranges.filter((item) => item.dist <= first.dist + 12);
        const dates = [...new Set(cluster.map((item) => item.feature.properties.date).filter(Boolean))];
        const nearbyPlaces = placeItems.filter((item) => item.dist <= first.dist + 16);
        const placeOptions = nearbyPlaces
          .map((item) => item.feature.properties)
          .filter((place, i, all) => place.id && all.findIndex((other) => other.id === place.id) === i);
        if (dates.length > 1 || (nearbyPlaces.length && nearbyPlaces[0].dist <= first.dist + 4)) {
          showDayPicker(dates, e.lngLat, placeOptions);
          return;
        }
        if (first.feature.properties.date) {
          stopStory();
          setSelected(parseD(first.feature.properties.date), { focus: true, open: true });
        }
      });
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

  function reloadMapForTheme() {
    if (!state.map) return;
    const c = state.map.getCenter();
    state.mapView = { center: [c.lng, c.lat], zoom: state.map.getZoom() };
    mapFitOnLoad = false;
    state.mapReady = false;
    state.map.remove();
    state.map = null;
    initMap();
  }

  function updateMap(fit, focus) {
    const map = state.map;
    if (!map || !state.mapReady) return;
    const { from, to } = state.range;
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
        },
      });
    }
    let features = all;
    if (all.length > 800) {
      const step = Math.ceil(all.length / 800);
      features = all.filter((f, i) => i % step === 0 || f.properties.trip);
      if (features.length > 1400) features = features.slice(0, 1400);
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
            padding: { top: 120, bottom: 40, left: 50, right: 50 },
            maxZoom: 9,
            duration: 600,
          });
        }
      }
    }
    if (focus && day && typeof day.lon === 'number') {
      map.flyTo({ center: [day.lon, day.lat], zoom: 6.2, duration: 650 });
    }
  }

  function placeById(id) {
    return (state.ds.places || []).find((p) => p.id === id) || null;
  }


  window.LifeMap = {
    init: initMap,
    reloadTheme: reloadMapForTheme,
    update: updateMap,
  };
})();
