const params = new URLSearchParams(location.search);
const hasExplicitType = params.has('type');
const state = {
  kind: params.get('type') === 'series' ? 'series' : 'movies',
  feed: 'latest',
  query: params.get('q') || '',
  page: Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1),
  knownLastPage: null,
  filterKey: '',
  filterValue: '',
  requestId: 0,
  pages: new Map(),
  autoLoading: false,
  autoPaused: false,
};

const grid = document.querySelector('#movie-grid');
const loading = document.querySelector('#loading');
const empty = document.querySelector('#empty-state');
const notice = document.querySelector('#notice');
const count = document.querySelector('#result-count');
const dialog = document.querySelector('#detail-dialog');
const detail = document.querySelector('#detail-content');
const clearFiltersBtn = document.querySelector('#clear-filters');
const filterToggle = document.querySelector('#filter-toggle');
const searchWrap = document.querySelector('#search-wrap');
const searchToggle = document.querySelector('#search-toggle');
const searchInput = document.querySelector('#search-input');
const homeHighlights = document.querySelector('#home-highlights');
const catalog = document.querySelector('#catalog');
const catalogSentinel = document.querySelector('#catalog-scroll-sentinel');
const isHomeLanding = location.pathname === '/' && !hasExplicitType && !state.query;
const bootScreen = document.querySelector('#boot-screen');

function dismissBootScreen() {
  if (!bootScreen || bootScreen.classList.contains('is-leaving')) return;
  bootScreen.classList.add('is-leaving');
  window.setTimeout(() => bootScreen.remove(), 520);
}

// Keep the branded intro brief; the catalog's own skeletons handle slow API responses.
window.setTimeout(dismissBootScreen, 850);

const endpoints = {
  movies: { latest: '/movies', popular: '/popular/movies', recent: '/recent-release/movies', rated: '/top-rated/movies' },
  series: { latest: '/series', popular: '/popular/series', recent: '/recent-release/series', rated: '/top-rated/series' },
};

const feedTitles = {
  latest: (kind) => (kind === 'series' ? 'Serial terbaru' : 'Film terbaru'),
  popular: () => 'Paling populer',
  recent: () => 'Rilis baru',
  rated: () => 'Rating tertinggi',
};

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function searchRank(title, query) {
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const candidate = normalize(title);
  const term = normalize(query);
  if (!candidate || !term) return 99;
  if (candidate === term) return 0;
  if (candidate.startsWith(term)) return 1;
  if (candidate.includes(term)) return 2;
  return term.split(' ').every((word) => candidate.includes(word)) ? 3 : 99;
}

function safeUrl(value) {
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

function status(message = '') {
  notice.hidden = !message;
  notice.textContent = message;
}

function clearPages() {
  state.pages = new Map();
  state.knownLastPage = null;
  state.autoLoading = false;
  state.autoPaused = false;
  grid.__items = [];
}

function resetPageUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('page');
  history.replaceState({}, '', url);
}

function updateNavActive(activeNav) {
  document.querySelectorAll('.nav-links a[data-nav]').forEach((link) => {
    link.classList.toggle('active', link.dataset.nav === activeNav);
  });
}

function updateClearFilterButton() {
  clearFiltersBtn.hidden = !state.filterKey;
}

function renderSkeletons(total = 12) {
  grid.__items = [];
  grid.innerHTML = Array.from({ length: total })
    .map(
      () =>
        `<div class="skeleton-card" aria-hidden="true"><div class="skeleton-poster"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>`
    )
    .join('');
  grid.hidden = false;
}

function poster(item) {
  const src = safeUrl(item.posterImg);
  const letter = escapeHtml((item.title || 'L').trim().slice(0, 1).toUpperCase());
  return `<div class="poster-wrap"><div class="poster-fallback">${letter}</div>${
    src ? `<img src="${escapeHtml(src)}" alt="Poster ${escapeHtml(item.title)}" loading="lazy" onerror="this.remove()">` : ''
  }<div class="poster-overlay"></div><div class="poster-label"><span>${
    item.type === 'series' ? 'SERIAL' : escapeHtml(item.qualityResolution || 'FILM')
  }</span>${item.episode ? `<span>EP ${escapeHtml(item.episode)}</span>` : ''}</div></div>`;
}

function renderCards(target, items, { append = false } = {}) {
  const previous = append ? target.__items || [] : [];
  const known = new Set(previous.map((item) => `${item.type}:${item._id || item.title}`));
  const additions = items.filter((item) => {
    const key = `${item.type}:${item._id || item.title}`;
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
  const allItems = [...previous, ...additions];
  const markup = additions
    .map(
      (item, index) => {
        const itemIndex = previous.length + index;
        return `<article class="movie-card" tabindex="0" role="button" data-index="${itemIndex}" aria-label="Lihat detail ${escapeHtml(
          item.title || 'judul'
        )}">${poster(item)}<div class="card-meta"><div class="card-title" title="${escapeHtml(item.title)}">${escapeHtml(
          item.title || 'Tanpa judul'
        )}</div>${item.rating ? `<span class="rating">★ ${escapeHtml(item.rating)}</span>` : ''}</div><div class="card-subtitle">${escapeHtml(
          (item.genres || []).slice(0, 3).join(' · ') || (item.type === 'series' ? 'Serial pilihan' : 'Film pilihan')
        )}</div></article>`;
      }
    )
    .join('');
  if (append) target.insertAdjacentHTML('beforeend', markup);
  else target.innerHTML = markup;
  target.__items = allItems;
  count.textContent = `${allItems.length} judul ditampilkan`;
  target.querySelectorAll('.movie-card:not([data-bound])').forEach((card) => {
    card.dataset.bound = 'true';
    const open = () => openDetails(allItems[Number(card.dataset.index)]);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
  });
}

function render(items, { append = false } = {}) {
  renderCards(grid, items, { append });
  count.textContent = `${grid.__items.length} judul ditampilkan`;
}

async function loadHomeHighlights() {
  const sections = [
    { url: '/movies', kind: 'movie', grid: document.querySelector('#latest-movies-grid') },
    { url: '/popular/series', kind: 'series', grid: document.querySelector('#featured-series-grid') },
    { url: '/popular/movies', kind: 'movie', grid: document.querySelector('#popular-movies-grid') },
    { url: '/series', kind: 'series', grid: document.querySelector('#latest-series-grid') },
  ];
  await Promise.all(sections.map(async ({ url, kind, grid: target }) => {
    target.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton-card" aria-hidden="true"><div class="skeleton-poster"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>').join('');
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`API merespons ${response.status}`);
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error('Format katalog tidak sesuai');
      const matching = items.filter((item) => item.type === kind);
      if (matching.length) {
        renderCards(target, matching);
        target.__carousel = { url, kind, page: 1, hasMore: items.length >= 24, loading: false };
        if (!target.__carouselBound) {
          target.__carouselBound = true;
          target.addEventListener('scroll', () => loadMoreCarousel(target), { passive: true });
        }
      }
      else target.innerHTML = '<p class="highlight-error">Belum ada judul terbaru di kategori ini.</p>';
    } catch {
      target.innerHTML = '<p class="highlight-error">Katalog belum dapat dimuat. Coba buka kembali nanti.</p>';
    }
  }));
}

async function loadMoreCarousel(target) {
  const carousel = target.__carousel;
  if (!carousel || !carousel.hasMore || carousel.loading) return;
  if (target.scrollLeft + target.clientWidth < target.scrollWidth - target.clientWidth * 0.6) return;
  carousel.loading = true;
  const nextPage = carousel.page + 1;
  try {
    const response = await fetch(`${carousel.url}?page=${nextPage}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`API merespons ${response.status}`);
    const items = await response.json();
    if (!Array.isArray(items)) throw new Error('Format katalog tidak sesuai');
    carousel.page = nextPage;
    carousel.hasMore = items.length >= 24;
    renderCards(target, items.filter((item) => item.type === carousel.kind), { append: true });
  } catch {
    carousel.hasMore = false;
  } finally {
    carousel.loading = false;
  }
}

async function loadCatalog({ append = false } = {}) {
  const requestId = ++state.requestId;
  const filmFilterRoutes = { genre: '/genres/', country: '/countries/', year: '/years/' };
  let url;
  if (state.query) {
    url = `/search?q=${encodeURIComponent(state.query)}&kind=all&page=${state.page}`;
  } else if (state.filterKey) {
    url = `${state.kind === 'series' ? `/series/${state.filterKey}/` : filmFilterRoutes[state.filterKey]}${encodeURIComponent(
      state.filterValue
    )}${state.page > 1 ? `?page=${state.page}` : ''}`;
  } else {
    url = `${endpoints[state.kind][state.feed]}${state.page > 1 ? `?page=${state.page}` : ''}`;
  }

  loading.hidden = !append;
  empty.hidden = append;
  if (append) {
    loading.querySelector('b').textContent = 'Memuat judul berikutnya';
    grid.hidden = false;
  }
  status('');
  if (!append && !state.pages.has(state.page)) {
    count.textContent = 'Memuat…';
    renderSkeletons(12);
  }

  try {
    let payload = state.pages.get(state.page);
    if (!payload) {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        const errorPayload = await response.json().catch(() => null);
        throw new Error(errorPayload?.error || `API merespons ${response.status}.`);
      }
      payload = await response.json();
      if (Array.isArray(payload)) state.pages.set(state.page, payload);
    }
    if (requestId !== state.requestId) return;
    if (!Array.isArray(payload)) throw new Error(payload?.error || 'Format hasil dari API tidak sesuai.');

    if (!payload.length) {
      if (state.page > 1) {
        if (append) {
          state.page -= 1;
          state.knownLastPage = state.page;
          loading.hidden = true;
          return;
        }
        state.page -= 1;
        state.knownLastPage = state.page;
        const prevItems = state.pages.get(state.page);
        if (prevItems && prevItems.length) {
          const uniquePrev = [...new Map(prevItems.map((item) => [`${item.type}:${item._id || item.title}`, item])).values()];
          render(uniquePrev);
          grid.hidden = false;
          status('Anda sudah berada di halaman terakhir.');
          return;
        }
        loadCatalog();
        return;
      }
      grid.hidden = true;
      empty.hidden = false;
      document.querySelector('#empty-message').textContent = state.query
        ? `Tidak ada judul yang cocok dengan “${state.query}”. Coba kata kunci lain.`
        : 'Coba ubah pilihan filter atau muat ulang katalog.';
      count.textContent = '0 judul';
      return;
    }

    const unique = [...new Map(payload.map((item) => [`${item.type}:${item._id || item.title}`, item])).values()];
    const expected = state.kind === 'series' ? 'series' : 'movie';
    const correctlyTyped = unique.filter((item) => item.type === expected);
    const itemsToRender = correctlyTyped.length || state.query ? (state.query ? unique : correctlyTyped) : unique;
    if (state.query) {
      itemsToRender.sort((a, b) => searchRank(a.title, state.query) - searchRank(b.title, state.query) ||
        String(a.title || '').localeCompare(String(b.title || '')));
    }
    render(itemsToRender, { append });

    grid.hidden = false;
    loading.hidden = true;
    if (payload.length < 24) state.knownLastPage = state.page;
    if (!correctlyTyped.length && !state.query && unique.length) {
      status('Sumber mengirim judul dengan tipe berbeda; semua hasil tetap ditampilkan.');
    }
  } catch (error) {
    if (requestId !== state.requestId) return;
    if (append) {
      state.page = Math.max(1, state.page - 1);
      state.autoPaused = true;
      loading.hidden = true;
      grid.hidden = false;
      status(`Tidak dapat memuat judul berikutnya. ${error.message}`);
      return;
    }
    grid.hidden = true;
    empty.hidden = false;
    document.querySelector('#empty-message').textContent = error.message;
    count.textContent = 'Pencarian gagal';
  }
}

async function loadNextCatalogPage() {
  if (catalog.hidden || state.autoLoading || state.autoPaused || (state.knownLastPage !== null && state.page >= state.knownLastPage)) return;
  const currentPage = state.pages.get(state.page);
  if (!currentPage || currentPage.length < 24) return;
  state.autoLoading = true;
  state.page += 1;
  try {
    await loadCatalog({ append: true });
  } finally {
    state.autoLoading = false;
  }
}

if ('IntersectionObserver' in window && catalogSentinel) {
  const catalogObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) loadNextCatalogPage();
  }, { rootMargin: '600px 0px' });
  catalogObserver.observe(catalogSentinel);
}

function tags(values = []) {
  return values.length
    ? `<div class="detail-tags">${values.map((value) => `<span>${escapeHtml(value)}</span>`).join('')}</div>`
    : '<span class="card-subtitle">Belum tersedia</span>';
}

async function openDetails(item) {
  const kind = item.type === 'series' ? 'series' : 'movies';
  const id = item._id || '';
  const knownMovie = id === 'blind-2022';
  detail.innerHTML = '<div class="loading"><span></span><span></span><span></span><b>Memuat detail</b></div>';
  dialog.showModal();

  let info = item;
  let resolvedKind = knownMovie ? 'movies' : kind;
  const detailRoutes = knownMovie ? ['/movies', '/series'] : [kind, kind === 'movies' ? 'series' : 'movies'];
  for (const route of detailRoutes) {
    try {
      const response = await fetch(`/${route}/${encodeURIComponent(id)}`);
      if (response.ok) {
        const data = await response.json();
        if (data && !Array.isArray(data) && !String(data.title || '').toLowerCase().includes('dialihkan')) {
          info = { ...item, ...data };
          resolvedKind = data.type === 'series' ? 'series' : 'movies';
          break;
        }
      }
    } catch {
      /* Try the detail route for the other catalog type. */
    }
  }

  const image = safeUrl(info.posterImg);
  const facts = [info.releaseDate, info.duration, info.rating ? `★ ${info.rating}` : '', info.status]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' <span>·</span> ');
  const watchHref = `/watch/${resolvedKind}/${encodeURIComponent(info._id || id)}`;
  const trailerUrl = safeUrl(info.trailerUrl);

  detail.innerHTML = `<div class="detail-layout">${
    image ? `<img class="detail-poster" src="${escapeHtml(image)}" alt="Poster ${escapeHtml(info.title)}">` : '<div class="detail-poster"></div>'
  }<div class="detail-copy"><span class="detail-kicker">${resolvedKind === 'series' ? 'Serial' : 'Film'} pilihan</span><h2 id="detail-title">${escapeHtml(
    info.title || 'Tanpa judul'
  )}</h2><div class="detail-facts">${facts || 'Informasi tambahan belum tersedia'}</div><p>${escapeHtml(
    info.synopsis || 'Sinopsis belum tersedia.'
  )}</p><h3>Genre</h3>${tags(info.genres)}${
    info.casts?.length ? `<h3>Pemeran</h3><p>${escapeHtml(info.casts.join(', '))}</p>` : ''
  }${info.directors?.length ? `<h3>Sutradara</h3><p>${escapeHtml(info.directors.join(', '))}</p>` : ''}<div class="detail-actions"><a class="detail-link" href="${watchHref}">Buka halaman nonton <span aria-hidden="true">↗</span></a><button class="detail-link secondary-link" id="download-button" type="button">Cari unduhan</button>${
    trailerUrl
      ? `<a class="detail-link secondary-link" href="${escapeHtml(trailerUrl)}" target="_blank" rel="noopener noreferrer">Tonton trailer <span aria-hidden="true">↗</span></a>`
      : ''
  }</div><div id="download-results" class="stream-results"></div></div></div>`;

  detail.querySelector('#download-button')?.addEventListener('click', async () => {
    const results = detail.querySelector('#download-results');
    const directDownload = safeUrl(info.downloadUrl);
    if (directDownload) {
      results.innerHTML = `<a class="detail-link secondary-link compact-button" href="${escapeHtml(
        directDownload
      )}" target="_blank" rel="noopener noreferrer">Buka halaman unduhan <span aria-hidden="true">↗</span></a>`;
      return;
    }
    results.innerHTML = '<span class="card-subtitle">Mencari tautan unduhan…</span>';
    try {
      const base = `/${resolvedKind}/${encodeURIComponent(info._id || id)}`;
      const endpoint = resolvedKind === 'series' ? `${base}/downloads?season=1&episode=1` : `${base}/download`;
      const response = await fetch(endpoint);
      const links = response.ok ? await response.json() : [];
      results.innerHTML =
        Array.isArray(links) && links.length
          ? links
              .map((entry) => {
                const href = safeUrl(entry.link);
                if (!href) return '';
                return `<a class="detail-link secondary-link compact-button" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                  entry.server || 'Unduh'
                )} ${escapeHtml(entry.quality || '')} <span aria-hidden="true">↗</span></a>`;
              })
              .filter(Boolean)
              .join('') || '<p>Tautan unduhan belum tersedia.</p>'
          : '<p>Tautan unduhan belum tersedia.</p>';
    } catch {
      results.textContent = 'Endpoint unduhan tidak dapat dijangkau.';
    }
  });
}

function syncKindControls(kind) {
  document.querySelectorAll('.view-tab').forEach((tab) => {
    const active = tab.dataset.kind === kind;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.chip[data-feed]').forEach((chip) => chip.classList.toggle('active', chip.dataset.feed === state.feed));
}

function setKind(kind, { updateHistory = true } = {}) {
  homeHighlights.hidden = true;
  catalog.hidden = false;
  catalog.classList.remove('show-filters');
  filterToggle.setAttribute('aria-expanded', 'false');
  state.kind = kind;
  state.page = 1;
  state.query = '';
  state.filterKey = '';
  state.filterValue = '';
  clearPages();
  searchInput.value = '';
  syncKindControls(kind);
  document.querySelectorAll('#genre-filter,#country-filter,#year-filter').forEach((select) => {
    select.value = '';
  });
  updateClearFilterButton();
  document.querySelector('#section-title').textContent = feedTitles[state.feed](kind);
  updateNavActive(kind);
  if (updateHistory) {
    const url = new URL(location.href);
    url.searchParams.set('type', kind);
    url.searchParams.delete('q');
    url.searchParams.delete('page');
    history.replaceState({}, '', url);
  }
  loadCatalog();
}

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

document.querySelectorAll('.view-tab').forEach((tab) => tab.addEventListener('click', () => setKind(tab.dataset.kind)));

filterToggle?.addEventListener('click', () => {
  const expanded = catalog.classList.toggle('show-filters');
  filterToggle.setAttribute('aria-expanded', String(expanded));
});

document.querySelectorAll('.chip[data-feed]').forEach((chip) =>
  chip.addEventListener('click', () => {
    state.feed = chip.dataset.feed;
    state.page = 1;
    state.query = '';
    state.filterKey = '';
    state.filterValue = '';
    clearPages();
    searchInput.value = '';
    document.querySelectorAll('#genre-filter,#country-filter,#year-filter').forEach((select) => {
      select.value = '';
    });
    updateClearFilterButton();
    document.querySelectorAll('.chip[data-feed]').forEach((entry) => entry.classList.toggle('active', entry === chip));
    document.querySelector('#section-title').textContent = feedTitles[state.feed](state.kind);
    resetPageUrl();
    loadCatalog();
  })
);

document.querySelector('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  state.query = searchInput.value.trim();
  state.page = 1;
  state.filterKey = '';
  state.filterValue = '';
  clearPages();
  updateClearFilterButton();
  toggleMobileSearch(false);
  homeHighlights.hidden = true;
  catalog.hidden = false;
  catalog.classList.remove('show-filters');
  filterToggle.setAttribute('aria-expanded', 'false');
  if (!state.query) {
    document.querySelector('#section-title').textContent = feedTitles[state.feed](state.kind);
    const url = new URL(location.href);
    url.searchParams.delete('q');
    history.replaceState({}, '', url);
    loadCatalog();
    return;
  }
  document.querySelector('#section-title').textContent = `Hasil pencarian: ${state.query}`;
  const url = new URL(location.href);
  url.searchParams.set('q', state.query);
  url.searchParams.set('type', state.kind);
  url.searchParams.delete('page');
  history.replaceState({}, '', url);
  loadCatalog();
});

for (const [id, key] of [
  ['genre-filter', 'genre'],
  ['country-filter', 'country'],
  ['year-filter', 'year'],
]) {
  document.querySelector(`#${id}`).addEventListener('change', (event) => {
    state.filterKey = event.target.value ? key : '';
    state.filterValue = event.target.value;
    state.page = 1;
    state.query = '';
    clearPages();
    searchInput.value = '';
    updateClearFilterButton();
    document.querySelectorAll('.chip[data-feed]').forEach((chip) => chip.classList.toggle('active', chip.dataset.feed === 'latest'));
    document.querySelectorAll('#genre-filter,#country-filter,#year-filter').forEach((select) => {
      if (select !== event.target) select.value = '';
    });
    document.querySelector('#section-title').textContent = event.target.value
      ? `${event.target.options[event.target.selectedIndex].text} · ${state.kind === 'series' ? 'Serial' : 'Film'}`
      : feedTitles.latest(state.kind);
    resetPageUrl();
    loadCatalog();
  });
}

clearFiltersBtn.addEventListener('click', () => {
  state.filterKey = '';
  state.filterValue = '';
  state.page = 1;
  clearPages();
  updateClearFilterButton();
  document.querySelectorAll('#genre-filter,#country-filter,#year-filter').forEach((select) => {
    select.value = '';
  });
  document.querySelector('#section-title').textContent = feedTitles[state.feed](state.kind);
  resetPageUrl();
  loadCatalog();
});

async function loadFilterOptions() {
  for (const [id, path] of [
    ['genre-filter', '/genres'],
    ['country-filter', '/countries'],
    ['year-filter', '/years'],
  ]) {
    try {
      const response = await fetch(path);
      const options = response.ok ? await response.json() : [];
      if (Array.isArray(options)) {
        document.querySelector(`#${id}`).innerHTML += options
          .map((option) => `<option value="${escapeHtml(option.parameter)}">${escapeHtml(option.name || option.parameter)}</option>`)
          .join('');
      }
    } catch {
      /* filters remain optional */
    }
  }
}

document.querySelector('#retry-button').addEventListener('click', loadCatalog);
document.querySelector('#dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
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

document.querySelectorAll('[data-nav="movies"],[data-nav="series"]').forEach((link) =>
  link.addEventListener('click', (event) => {
    event.preventDefault();
    setKind(link.dataset.nav);
    document.querySelector('#catalog').scrollIntoView({ behavior: 'smooth' });
  })
);

// Initial hydration
syncKindControls(state.kind);
updateNavActive(hasExplicitType ? state.kind : 'explore');
updateClearFilterButton();
if (state.query) {
  searchInput.value = state.query;
  document.querySelector('#section-title').textContent = `Hasil pencarian: ${state.query}`;
} else {
  document.querySelector('#section-title').textContent = feedTitles[state.feed](state.kind);
}
if (isHomeLanding) {
  homeHighlights.hidden = false;
  catalog.hidden = true;
  loadHomeHighlights();
} else {
  homeHighlights.hidden = true;
  catalog.hidden = false;
  loadCatalog();
}
loadFilterOptions();
