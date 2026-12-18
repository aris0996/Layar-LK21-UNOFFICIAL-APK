const pathParts = location.pathname.split('/').filter(Boolean);
const id = pathParts.length >= 3 ? decodeURIComponent(pathParts[2]) : '';
let kind = pathParts[1] === 'series' ? 'series' : 'movies';
let isSeries = kind === 'series';
const $ = (selector) => document.querySelector(selector);
const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function safe(value) {
  if (!value || typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), location.origin);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (url.hostname === 'gudangvape.com' || url.hostname.endsWith('.gudangvape.com')) {
      const path = url.pathname.startsWith('/wp-content/uploads/')
        ? url.pathname
        : `/wp-content/uploads${url.pathname.startsWith('/') ? '' : '/'}${url.pathname}`;
      return `https://poster.assetsy.de${path}`;
    }
    return url.href;
  } catch {
    return '';
  }
}

const AD_SANDBOX_FLAGS = 'allow-scripts allow-same-origin allow-forms allow-presentation';
let adBlockEnabled = localStorage.getItem('layar_adblock') !== '0';
let activeStreamUrl = '';

function syncAdBlockUi() {
  const toggle = $('#adblock-toggle');
  const label = $('#adblock-label');
  const frame = $('#watch-frame');
  if (toggle) {
    toggle.classList.toggle('active', adBlockEnabled);
    toggle.setAttribute('aria-pressed', String(adBlockEnabled));
  }
  if (label) {
    label.textContent = adBlockEnabled ? 'Skip iklan otomatis: Aktif' : 'Skip iklan otomatis: Nonaktif';
  }
  if (frame) {
    if (adBlockEnabled) frame.setAttribute('sandbox', AD_SANDBOX_FLAGS);
    else frame.removeAttribute('sandbox');
  }
}

$('#adblock-toggle')?.addEventListener('click', () => {
  adBlockEnabled = !adBlockEnabled;
  localStorage.setItem('layar_adblock', adBlockEnabled ? '1' : '0');
  syncAdBlockUi();
  const frame = $('#watch-frame');
  if (frame && activeStreamUrl) {
    frame.src = activeStreamUrl;
  }
});

syncAdBlockUi();

let info = null;
const searchWrap = $('#search-wrap');
const searchToggle = $('#search-toggle');
const searchInput = $('#watch-search');

function toggleMobileSearch(force) {
  const isOpen = typeof force === 'boolean' ? force : !searchWrap.classList.contains('is-open');
  searchWrap.classList.toggle('is-open', isOpen);
  searchToggle.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) searchInput.focus();
}

searchToggle?.addEventListener('click', () => toggleMobileSearch());
document.addEventListener('click', (event) => {
  if (searchWrap.classList.contains('is-open') && !searchWrap.contains(event.target)) {
    toggleMobileSearch(false);
  }
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (window.innerWidth <= 600) toggleMobileSearch(true);
    else searchInput.focus();
  } else if (event.key === 'Escape' && searchWrap.classList.contains('is-open')) {
    toggleMobileSearch(false);
  }
});

function pickerCard(item) {
  const img = safe(item.posterImg);
  const letter = esc((item.title || 'L').trim().slice(0, 1).toUpperCase());
  const itemKind = item.type === 'series' ? 'series' : 'movies';
  return `<article class="movie-card" tabindex="0" role="button" data-kind="${itemKind}" data-id="${esc(
    item._id
  )}" aria-label="Tonton ${esc(item.title || 'judul')}"><div class="poster-wrap"><div class="poster-fallback">${letter}</div>${
    img ? `<img src="${esc(img)}" alt="Poster ${esc(item.title)}" loading="lazy" onerror="this.remove()">` : ''
  }<div class="poster-overlay"></div><div class="poster-label"><span>${
    item.type === 'series' ? 'SERIAL' : esc(item.qualityResolution || 'FILM')
  }</span>${item.episode ? `<span>EP ${esc(item.episode)}</span>` : ''}</div></div><div class="card-meta"><div class="card-title" title="${esc(
    item.title
  )}">${esc(item.title || 'Tanpa judul')}</div>${item.rating ? `<span class="rating">★ ${esc(item.rating)}</span>` : ''}</div><div class="card-subtitle">${
    item.type === 'series' ? 'Serial' : 'Film'
  }</div></article>`;
}

function renderPickerSkeletons(total = 12) {
  $('#picker-grid').innerHTML = Array.from({ length: total })
    .map(
      () =>
        `<div class="skeleton-card" aria-hidden="true"><div class="skeleton-poster"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`
    )
    .join('');
}

async function loadPicker(query = '') {
  const region = $('#picker-grid');
  const status = $('#picker-status');
  const errorBox = $('#picker-error');
  errorBox.hidden = true;
  status.textContent = query ? 'Mencari judul…' : 'Memuat pilihan terbaru…';
  renderPickerSkeletons(12);

  try {
    let items;
    if (query) {
      const response = await fetch(`/search?q=${encodeURIComponent(query)}&kind=all`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `Pencarian gagal (${response.status})`);
      items = payload;
    } else {
      const [movies, series] = await Promise.all([fetch('/movies').then((r) => r.json()), fetch('/series').then((r) => r.json())]);
      items = [...(Array.isArray(movies) ? movies.slice(0, 12) : []), ...(Array.isArray(series) ? series.slice(0, 12) : [])];
    }
    region.innerHTML = items.length ? items.map(pickerCard).join('') : '';
    status.textContent = items.length ? `${items.length} judul tersedia` : '0 judul';
    if (!items.length) {
      errorBox.hidden = false;
      errorBox.textContent = 'Belum ada hasil. Coba kata kunci yang lain.';
    }
    region.querySelectorAll('.movie-card').forEach((card) => {
      const go = () => {
        location.href = `/watch/${card.dataset.kind}/${encodeURIComponent(card.dataset.id)}`;
      };
      card.addEventListener('click', go);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          go();
        }
      });
    });
  } catch (error) {
    region.innerHTML = '';
    status.textContent = 'Gagal memuat';
    errorBox.hidden = false;
    errorBox.textContent = error.message;
  }
}

function showPicker() {
  $('#watch-picker').hidden = false;
  $('#watch-content').hidden = true;
}

function updateEpisodeButtons() {
  const select = $('#watch-episode');
  const prevBtn = $('#prev-episode');
  const nextBtn = $('#next-episode');
  if (!select || !prevBtn || !nextBtn) return;
  prevBtn.disabled = select.selectedIndex <= 0;
  nextBtn.disabled = select.selectedIndex < 0 || select.selectedIndex >= select.options.length - 1;
}

function fillEpisodes() {
  const season = Number($('#watch-season').value || 1);
  const episodes = (info.episodes || []).filter((entry) => Number(entry.season) === season);
  $('#watch-episode').innerHTML =
    episodes.map((entry) => `<option value="${entry.episode}">Episode ${entry.episode}</option>`).join('') || '<option value="1">Episode 1</option>';
  updateEpisodeButtons();
}

async function play() {
  const error = $('#watch-error');
  const status = $('#player-status');
  const dot = $('#player-dot');
  const season = Number($('#watch-season')?.value || 1);
  const episode = Number($('#watch-episode')?.value || 1);
  const endpoint = isSeries
    ? `/${kind}/${encodeURIComponent(id)}/streams?season=${season}&episode=${episode}`
    : `/${kind}/${encodeURIComponent(id)}/streams`;

  error.hidden = true;
  dot.classList.remove('is-error');
  status.textContent = 'Mencari sumber video…';
  $('#stream-count').textContent = '';
  $('#stream-options').innerHTML = '<div class="loading"><span></span><span></span><span></span><b>Memuat sumber</b></div>';

  try {
    const response = await fetch(endpoint);
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload) || !payload.length) {
      throw new Error(payload?.error || 'Sumber video belum tersedia untuk judul atau episode ini.');
    }
    const sources = payload.filter((source) => safe(source.url));
    if (!sources.length) throw new Error('URL stream dari sumber tidak valid.');
    $('#stream-count').textContent = '';

    $('#stream-options').innerHTML = sources
      .map(
        (source, index) =>
          `<button type="button" class="source-button ${index === 0 ? 'active' : ''}" data-src="${esc(
            safe(source.url)
          )}"><strong>${esc(
            source.provider || `Player ${index + 1}`
          )}</strong></button>`
      )
      .join('');

    const select = (button) => {
      activeStreamUrl = button.dataset.src;
      syncAdBlockUi();
      $('#watch-frame').src = activeStreamUrl;
      $('#watch-frame').hidden = false;
      $('.watch-screen-placeholder').hidden = true;
      $('#direct-stream').href = activeStreamUrl;
      $('#direct-stream').hidden = false;
      const playerName = button.querySelector('strong')?.textContent || 'Player sumber';
      $('#player-status').textContent = isSeries
        ? `${playerName} aktif · Musim ${season}, Episode ${episode}`
        : `${playerName} aktif`;
      $('#stream-options')
        .querySelectorAll('.source-button')
        .forEach((option) => {
          const active = option === button;
          option.classList.toggle('active', active);
          option.setAttribute('aria-pressed', String(active));
        });
    };

    $('#stream-options')
      .querySelectorAll('.source-button')
      .forEach((button) => button.addEventListener('click', () => select(button)));
    select($('#stream-options .source-button'));
  } catch (err) {
    $('#stream-options').innerHTML = '';
    $('#stream-count').textContent = '';
    error.hidden = false;
    error.textContent = err.message;
    dot.classList.add('is-error');
    status.textContent = 'Sumber belum tersedia';
  }
}

async function loadDetails() {
  $('#watch-picker').hidden = true;
  $('#watch-content').hidden = false;
  $('#watch-title').textContent = 'Memuat judul…';
  try {
    const requestedKind = kind;
    const routes = [requestedKind, requestedKind === 'series' ? 'movies' : 'series'];
    let detailError = 'Detail judul tidak ditemukan.';
    for (const route of routes) {
      try {
        const response = await fetch(`/${route}/${encodeURIComponent(id)}`);
        const payload = await response.json();
        if (!response.ok) {
          detailError = payload?.error || `Detail gagal dimuat (${response.status}).`;
          continue;
        }
        if (!payload || Array.isArray(payload) || !payload.title) continue;
        info = payload;
        break;
      } catch (error) {
        detailError = error.message || detailError;
      }
    }
    if (!info) throw new Error(detailError);
    // The source can classify a title differently from the catalog card.
    // Resolve the watch route from the actual detail so episode and stream
    // requests use the matching endpoint as well.
    kind = info.type === 'series' ? 'series' : 'movies';
    isSeries = kind === 'series';
    if (kind !== requestedKind) {
      history.replaceState({}, '', `/watch/${kind}/${encodeURIComponent(id)}`);
    }
    document.title = `${info.title || 'Nonton'} — Layar`;
    $('#watch-title').textContent = info.title || 'Tanpa judul';
    $('#watch-side-title').textContent = info.title || 'Tanpa judul';
    $('#watch-type').textContent = isSeries ? 'Serial · Ruang tonton' : 'Film · Ruang tonton';
    const metaText = [info.releaseDate, info.rating ? `★ ${info.rating}` : '', info.status].filter(Boolean).join(' · ');
    $('#watch-meta').textContent = metaText;
    $('#watch-side-facts').textContent = metaText;
    $('#watch-synopsis').textContent = info.synopsis || 'Sinopsis belum tersedia.';
    $('#watch-tags').innerHTML = (info.genres || []).map((genre) => `<span>${esc(genre)}</span>`).join('');
    const poster = safe(info.posterImg);
    const posterEl = $('#watch-poster');
    posterEl.src = poster;
    posterEl.alt = poster ? `Poster ${info.title || 'judul'}` : '';
    posterEl.hidden = !poster;
    posterEl.onerror = () => {
      posterEl.hidden = true;
    };

    if (isSeries) {
      $('#episode-picker').hidden = false;
      $('#watch-season').innerHTML =
        (info.seasons || []).map((season) => `<option value="${season.season}">Musim ${season.season}</option>`).join('') ||
        '<option value="1">Musim 1</option>';
      fillEpisodes();
      $('#watch-season').addEventListener('change', fillEpisodes);
      $('#watch-episode').addEventListener('change', updateEpisodeButtons);
      $('#play-episode').addEventListener('click', play);
      $('#prev-episode').addEventListener('click', () => {
        const select = $('#watch-episode');
        if (select.selectedIndex > 0) {
          select.selectedIndex -= 1;
          updateEpisodeButtons();
          play();
        }
      });
      $('#next-episode').addEventListener('click', () => {
        const select = $('#watch-episode');
        if (select.selectedIndex < select.options.length - 1) {
          select.selectedIndex += 1;
          updateEpisodeButtons();
          play();
        }
      });
    } else {
      $('#episode-picker').hidden = true;
    }

    $('#watch-download').addEventListener('click', download);
    await play();
  } catch (error) {
    $('#watch-error').hidden = false;
    $('#watch-error').textContent = error.message;
    $('#watch-title').textContent = 'Judul tidak dapat dimuat';
  }
}

async function download() {
  const target = $('#download-options');
  target.innerHTML = '<span>Mencari tautan unduhan…</span>';
  try {
    const direct = safe(info.downloadUrl);
    if (direct) {
      target.innerHTML = `<a href="${esc(direct)}" target="_blank" rel="noopener noreferrer">Buka halaman unduhan ↗</a>`;
      return;
    }
    const season = Number($('#watch-season')?.value || 1);
    const episode = Number($('#watch-episode')?.value || 1);
    const endpoint = isSeries
      ? `/${kind}/${encodeURIComponent(id)}/downloads?season=${season}&episode=${episode}`
      : `/${kind}/${encodeURIComponent(id)}/download`;
    const response = await fetch(endpoint);
    const payload = await response.json();
    const links = Array.isArray(payload)
      ? payload
          .map((item) => {
            const href = safe(item.link);
            return href
              ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(item.server || 'Unduh')} ${esc(item.quality || '')} ↗</a>`
              : '';
          })
          .filter(Boolean)
          .join('')
      : '';
    target.innerHTML = links || '<span>Tautan unduhan belum tersedia.</span>';
  } catch {
    target.innerHTML = '<span>Endpoint unduhan tidak dapat dijangkau.</span>';
  }
}

$('#watch-search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  toggleMobileSearch(false);
  if (!id) loadPicker(query);
  else location.href = `/watch?q=${encodeURIComponent(query)}`;
});

if (id) {
  loadDetails();
} else {
  showPicker();
  const query = new URLSearchParams(location.search).get('q') || '';
  if (query) searchInput.value = query;
  loadPicker(query);
}
