import { ICONS } from './icons.ts';
import type { CategoryId, ResourceItem, VaultManifest } from './types.ts';

type ViewMode = 'grid' | 'ledger';
type SortMode = 'featured' | 'updated' | 'size' | 'name';

interface AppState {
  category: 'all' | CategoryId;
  activeItem: ResourceItem | null;
  selectedTag: string | null;
  searchQuery: string;
  viewMode: ViewMode;
  sortMode: SortMode;
  theme: 'light' | 'dark';
  mobileSidebarOpen: boolean;
  paletteOpen: boolean;
  paletteQuery: string;
  paletteIndex: number;
  guideOpen: boolean;
  stageWide: boolean;
}

const BAY_META: Record<CategoryId, { formats: string }> = {
  games: { formats: 'WebGL · Canvas · H5' },
  tools: { formats: 'HTML · WASM · Scripts' },
  docs: { formats: 'Markdown · PDF · 指南' },
  assets: { formats: 'SVG · Shaders · UI' },
  files: { formats: 'ZIP · 打包分发归档' },
};

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCategoryIcon(id: string): string {
  if (id === 'games') return ICONS.games;
  if (id === 'tools') return ICONS.tools;
  if (id === 'docs') return ICONS.docs;
  if (id === 'assets') return ICONS.assets;
  if (id === 'files') return ICONS.files;
  return ICONS.all;
}

export function mountVaultApp(root: HTMLElement, manifest: VaultManifest): void {
  const savedTheme =
    localStorage.getItem('vault_theme_v2') === 'light' ? 'light' : 'dark';
  const savedView =
    localStorage.getItem('vault_view') === 'ledger' ? 'ledger' : 'grid';

  document.documentElement.setAttribute('data-theme', savedTheme);

  const state: AppState = {
    category: 'all',
    activeItem: null,
    selectedTag: null,
    searchQuery: '',
    viewMode: savedView,
    sortMode: 'featured',
    theme: savedTheme,
    mobileSidebarOpen: false,
    paletteOpen: false,
    paletteQuery: '',
    paletteIndex: 0,
    guideOpen: false,
    stageWide: false,
  };

  let toastTimer: number | null = null;

  function syncFromHash(): void {
    const raw = window.location.hash.replace(/^#/, '');
    if (raw.startsWith('item/')) {
      const parts = raw.slice(5).split('/');
      const cat = parts[0] as CategoryId;
      const slug = parts[1];
      const found =
        manifest.items.find((i) => i.category === cat && i.slug === slug) ?? null;
      if (found) {
        state.activeItem = found;
        state.category = found.category;
        return;
      }
    }
    if (raw.startsWith('cat/')) {
      const cat = raw.slice(4) as 'all' | CategoryId;
      if (cat === 'all' || manifest.categories.some((c) => c.id === cat)) {
        state.category = cat;
        state.activeItem = null;
        return;
      }
    }
    state.activeItem = null;
  }

  function navigateCategory(cat: 'all' | CategoryId): void {
    state.category = cat;
    state.activeItem = null;
    state.mobileSidebarOpen = false;
    window.location.hash = cat === 'all' ? '' : `#cat/${cat}`;
    render();
  }

  function navigateItem(item: ResourceItem): void {
    state.activeItem = item;
    state.category = item.category;
    state.mobileSidebarOpen = false;
    state.stageWide = item.aspect !== '9:16';
    window.location.hash = `#item/${item.category}/${item.slug}`;
    render();
  }

  function showToast(msg: string): void {
    const toast = document.getElementById('vaultToast');
    const text = document.getElementById('vaultToastText');
    if (!toast || !text) return;
    text.textContent = msg;
    toast.classList.add('visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove('visible');
    }, 2400);
  }

  async function copyText(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`已复制${label}`);
    } catch {
      showToast(`${label}：${text}`);
    }
  }

  function copyDirectUrl(urlPath: string): Promise<void> {
    const full = `${window.location.origin}${urlPath}`;
    return copyText(full, `直链：${full}`);
  }

  function getFilteredItems(): ResourceItem[] {
    let list = manifest.items.slice();
    if (state.category !== 'all') {
      list = list.filter((i) => i.category === state.category);
    }
    if (state.selectedTag) {
      list = list.filter((i) => i.tags.includes(state.selectedTag!));
    }
    const q = state.searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.subtitle.toLowerCase().includes(q) ||
          i.slug.toLowerCase().includes(q) ||
          i.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    list.sort((a, b) => {
      if (state.sortMode === 'featured') {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      if (state.sortMode === 'updated') {
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      if (state.sortMode === 'size') {
        return b.sizeBytes - a.sizeBytes;
      }
      return a.title.localeCompare(b.title);
    });
    return list;
  }

  function getAllTags(): string[] {
    const set = new Set<string>();
    for (const item of manifest.items) {
      for (const tag of item.tags) set.add(tag);
    }
    return Array.from(set);
  }

  function getPaletteMatches(): ResourceItem[] {
    const q = state.paletteQuery.trim().toLowerCase();
    if (!q) return manifest.items;
    return manifest.items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.subtitle.toLowerCase().includes(q) ||
        i.slug.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  function renderPaletteResults(): void {
    const listEl = document.getElementById('cmdResults');
    if (!listEl) return;
    const matches = getPaletteMatches();
    if (matches.length === 0) {
      listEl.innerHTML = `<div style="padding:26px;text-align:center;color:var(--ink-muted);font-size:13px;">未检索到匹配的资源条目</div>`;
      return;
    }
    if (state.paletteIndex >= matches.length) state.paletteIndex = 0;

    listEl.innerHTML = matches
      .map(
        (item, idx) => `
      <button class="cmd-option ${idx === state.paletteIndex ? 'selected' : ''}" data-cmd-idx="${idx}">
        <div>
          <div class="cmd-option-title">${escapeHtml(item.title)}</div>
          <div class="cmd-option-sub mono">${escapeHtml(item.urlPath)} · ${escapeHtml(item.version)}</div>
        </div>
        <span class="mini-tag mono">${formatBytes(item.sizeBytes)}</span>
      </button>`
      )
      .join('');

    listEl.querySelectorAll<HTMLButtonElement>('.cmd-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cmdIdx || '0');
        const chosen = matches[idx];
        if (chosen) {
          closePalette();
          navigateItem(chosen);
        }
      });
    });
  }

  function openPalette(): void {
    state.paletteOpen = true;
    state.paletteQuery = '';
    state.paletteIndex = 0;
    const backdrop = document.getElementById('cmdBackdrop');
    const input = document.getElementById('cmdInput') as HTMLInputElement | null;
    if (backdrop && input) {
      backdrop.classList.remove('hidden');
      renderPaletteResults();
      input.value = '';
      setTimeout(() => input.focus(), 10);
    }
  }

  function closePalette(): void {
    state.paletteOpen = false;
    document.getElementById('cmdBackdrop')?.classList.add('hidden');
  }

  function openGuide(): void {
    state.guideOpen = true;
    document.getElementById('guideBackdrop')?.classList.remove('hidden');
  }

  function closeGuide(): void {
    state.guideOpen = false;
    document.getElementById('guideBackdrop')?.classList.add('hidden');
  }

  function renderSpotlight(item: ResourceItem): string {
    const cat = manifest.categories.find((c) => c.id === item.category);
    return `
      <section class="spotlight-card">
        <div class="spotlight-media" data-open-item="${item.category}/${item.slug}">
          ${
            item.coverUrl
              ? `<img src="${escapeHtml(item.coverUrl)}" alt="${escapeHtml(item.title)}" />`
              : ''
          }
          <div class="spotlight-media-overlay">
            <div class="spotlight-top-pills">
              <span class="pill-dark pill-featured">✦ 精选主打 · ${escapeHtml(cat?.shortName ?? item.category)}</span>
              <span class="pill-dark mono">${escapeHtml(item.runtime.split(' ')[0])} · ${formatBytes(item.sizeBytes)}</span>
            </div>
            <div class="spotlight-play-fab">
              <span class="icon">${ICONS.play}</span>
              点击进入内嵌试玩台
            </div>
          </div>
        </div>

        <div class="spotlight-body">
          <div>
            <div class="spotlight-uri-row">
              <span class="uri-pill mono">vault://${escapeHtml(item.category)}/${escapeHtml(item.slug)}</span>
              <span class="live-pill">可在线运行</span>
            </div>
            <h2 class="spotlight-title">${escapeHtml(item.title)}</h2>
            <p class="spotlight-desc">${escapeHtml(item.description)}</p>
            ${
              item.highlights.length > 0
                ? `<div class="spotlight-highlights">
                    ${item.highlights
                      .slice(0, 4)
                      .map(
                        (hl) => `
                      <div class="hl-item">
                        <span class="icon">${ICONS.check}</span>
                        <span>${escapeHtml(hl)}</span>
                      </div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="spotlight-actions">
              <button class="btn-primary btn-accent btn-lg" data-open-item="${item.category}/${item.slug}">
                <span class="icon">${ICONS.play}</span>
                立即进入试玩
              </button>
              <a class="btn-ghost btn-lg" href="${escapeHtml(item.urlPath)}" target="_blank" rel="noopener">
                <span class="icon">${ICONS.external}</span>
                独立全屏
              </a>
              <button class="btn-ghost btn-lg" data-copy-url="${escapeHtml(item.urlPath)}">
                <span class="icon">${ICONS.copy}</span>
                复制直链
              </button>
            </div>

            <div class="spotlight-meta-bar mono">
              <span>${escapeHtml(item.version)} · SHA256 ${escapeHtml(item.checksum)}</span>
              <span>更新于 ${escapeHtml(item.updatedAt)} · ${item.fileCount} 文件</span>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderStorageBays(): string {
    return `
      <section style="margin-bottom:28px;">
        <div class="section-bar">
          <div class="section-heading">
            <h2>仓库分区货架</h2>
            <span class="section-tag mono">STORAGE BAYS · ${manifest.categories.length} PARTITIONS</span>
          </div>
        </div>
        <div class="bays-grid">
          ${manifest.categories
            .map((cat) => {
              const meta = BAY_META[cat.id];
              const populated = cat.count > 0;
              return `
              <button class="bay-card" data-bay="${cat.id}" data-nav-cat="${cat.id}">
                <div class="bay-top">
                  <span class="bay-icon"><span class="icon">${getCategoryIcon(cat.id)}</span></span>
                  <span class="bay-count mono ${populated ? 'populated' : ''}">
                    ${populated ? `${cat.count} 项在线` : '货架就绪'}
                  </span>
                </div>
                <div>
                  <div class="bay-name">${escapeHtml(cat.name)}</div>
                  <div class="bay-path mono">${escapeHtml(cat.mountPath)}</div>
                </div>
                <div class="bay-foot mono">
                  <span>${populated ? formatBytes(cat.sizeBytes) : meta.formats}</span>
                  <span class="icon">${ICONS.arrowRight}</span>
                </div>
              </button>`;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  function renderEmptyBlueprint(catId: CategoryId): string {
    const cat = manifest.categories.find((c) => c.id === catId)!;
    const sampleJson = `{
  "id": "my-${catId}-item",
  "title": "${cat.shortName}新资源标题",
  "subtitle": "简短说明用途与亮点",
  "version": "v1.0.0",
  "tags": ["${cat.shortName}"],
  "entry": "index.html",
  "updatedAt": "${new Date().toISOString().slice(0, 10)}"
}`;
    return `
      <div class="empty-blueprint">
        <span class="empty-badge mono">MOUNT: resources${escapeHtml(cat.mountPath)}/</span>
        <h3>「${escapeHtml(cat.name)}」分区货架已就绪</h3>
        <p>${escapeHtml(cat.description)} 后续只需在 GitHub 仓库的 <code class="mono">resources${escapeHtml(cat.mountPath)}/&lt;slug&gt;/</code> 目录放入静态文件与 <code class="mono">resource.json</code>，推送后在服务器运行同步脚本即可自动上架索引。</p>
        <pre class="code-block mono">${escapeHtml(sampleJson)}</pre>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn-primary btn-accent" id="btnViewAllFromEmpty">返回仓库总览 (${manifest.totalItems})</button>
          <button class="btn-ghost" id="btnOpenGuideFromEmpty">查看完整上架指南</button>
        </div>
      </div>
    `;
  }

  function renderInspector(item: ResourceItem): string {
    const cat = manifest.categories.find((c) => c.id === item.category);
    const fullUrl = `${window.location.origin}${item.urlPath}`;
    return `
      <div class="inspector-shell">
        <div class="inspector-header">
          <button class="btn-ghost" id="btnBackCatalog">
            <span class="icon">${ICONS.back}</span>
            返回仓库目录
          </button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-ghost" id="btnCopyDetailUrl">
              <span class="icon">${ICONS.copy}</span>
              复制直链
            </button>
            <a class="btn-primary btn-accent" href="${escapeHtml(item.urlPath)}" target="_blank" rel="noopener">
              <span class="icon">${ICONS.external}</span>
              独立窗口打开
            </a>
          </div>
        </div>

        <div class="inspector-grid">
          <section class="stage-panel">
            <div class="stage-toolbar">
              <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:180px;">
                <div class="stage-dots"><span></span><span></span><span></span></div>
                <div class="stage-url-bar mono">
                  <span class="icon">${ICONS.lock}</span>
                  <span>${escapeHtml(fullUrl)}</span>
                </div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <button class="btn-ghost" id="btnReloadStage" title="重新加载">
                  <span class="icon">${ICONS.refresh}</span>
                  重载
                </button>
                <button class="btn-ghost" id="btnAspectToggle">
                  ${state.stageWide ? '9:16 竖屏框' : '宽屏适配'}
                </button>
                <button class="btn-ghost" id="btnFullscreenStage" title="全屏运行">
                  <span class="icon">${ICONS.maximize}</span>
                  全屏
                </button>
              </div>
            </div>
            <div class="stage-viewport ${state.stageWide ? 'compact-pad' : ''}" id="stageViewport">
              ${
                item.embeddable
                  ? `<iframe
                      id="stageIframe"
                      class="stage-iframe ${state.stageWide ? 'mode-wide' : 'mode-portrait'}"
                      src="${escapeHtml(item.urlPath)}"
                      title="${escapeHtml(item.title)}"
                      allow="fullscreen; autoplay"
                    ></iframe>`
                  : `<div style="color:#f6f5f1;text-align:center;padding:40px;">该资源不支持内嵌预览，请点击右上角「独立窗口打开」或下载。</div>`
              }
            </div>
          </section>

          <aside class="spec-drawer">
            <div>
              <div class="mono" style="font-size:11.5px;color:var(--accent-bright);font-weight:700;">
                ${escapeHtml(cat?.name ?? item.category)} · ${escapeHtml(item.urlPath)}
              </div>
              <h2 class="spec-title">${escapeHtml(item.title)}</h2>
              <p class="spec-sub">${escapeHtml(item.subtitle)}</p>
            </div>

            <div class="direct-link-box">
              <span class="mono">${escapeHtml(fullUrl)}</span>
              <button class="btn-ghost" id="btnQuickCopyUrl" style="height:26px;padding:0 9px;font-size:11.5px;">复制</button>
            </div>

            <div class="spec-kv">
              <div class="kv-cell"><div class="kv-label">版本</div><div class="kv-val mono">${escapeHtml(item.version)}</div></div>
              <div class="kv-cell"><div class="kv-label">占用体积</div><div class="kv-val mono">${formatBytes(item.sizeBytes)}</div></div>
              <div class="kv-cell"><div class="kv-label">校验 (SHA-256)</div><div class="kv-val mono">${escapeHtml(item.checksum)}</div></div>
              <div class="kv-cell"><div class="kv-label">更新时间</div><div class="kv-val mono">${escapeHtml(item.updatedAt)}</div></div>
              <div class="kv-cell" style="grid-column:span 2;"><div class="kv-label">运行环境</div><div class="kv-val">${escapeHtml(item.runtime)} · ${item.fileCount} 文件</div></div>
            </div>

            <div class="spec-section">
              <h4>资源简介</h4>
              <p>${escapeHtml(item.description)}</p>
            </div>

            ${
              item.controls.length > 0
                ? `<div class="spec-section">
                    <h4>操作方式</h4>
                    <ul class="spec-list">
                      ${item.controls.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
                    </ul>
                  </div>`
                : ''
            }

            ${
              item.highlights.length > 0
                ? `<div class="spec-section">
                    <h4>特性清单</h4>
                    <ul class="spec-list">
                      ${item.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
                    </ul>
                  </div>`
                : ''
            }

            <a class="btn-primary btn-accent btn-lg" style="width:100%;" href="${escapeHtml(item.downloadPath)}" download="${escapeHtml(item.slug)}-${escapeHtml(item.entry)}">
              <span class="icon">${ICONS.download}</span>
              下载独立离线包
            </a>
          </aside>
        </div>
      </div>
    `;
  }

  function renderCatalog(): string {
    const items = getFilteredItems();
    const activeCat =
      state.category === 'all'
        ? null
        : manifest.categories.find((c) => c.id === state.category) ?? null;

    const isHomeOverview =
      state.category === 'all' && !state.selectedTag && !state.searchQuery.trim();
    const featuredItem =
      isHomeOverview && manifest.items.length > 0
        ? manifest.items.find((i) => i.featured) ?? manifest.items[0]
        : null;

    const headerTitle = activeCat ? activeCat.name : '个人数字资源仓库';
    const headerDesc = activeCat
      ? activeCat.description
      : '统一收纳独立开发的网页小游戏、前端效率工具、技术资料与静态资产，即开即用并支持独立直链分发。';
    const indexPath = activeCat ? activeCat.mountPath : '/';

    let bodyHtml = '';
    if (items.length === 0) {
      if (activeCat && activeCat.count === 0 && !state.searchQuery && !state.selectedTag) {
        bodyHtml = renderEmptyBlueprint(activeCat.id);
      } else {
        bodyHtml = `
          <div class="empty-blueprint" style="text-align:center;align-items:center;">
            <h3>没有找到符合筛选条件的资源</h3>
            <p>尝试清除搜索关键词或取消标签过滤。</p>
            <button class="btn-primary btn-accent" id="btnResetFilters">重置筛选条件</button>
          </div>
        `;
      }
    } else if (state.viewMode === 'grid') {
      bodyHtml = `
        <div class="resource-grid">
          ${items
            .map((item) => {
              const cat = manifest.categories.find((c) => c.id === item.category);
              return `
              <article class="resource-card">
                <div class="card-cover" data-open-item="${item.category}/${item.slug}">
                  ${
                    item.coverUrl
                      ? `<img src="${escapeHtml(item.coverUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                      : ''
                  }
                  <div class="card-cover-overlay">
                    <div class="cover-top-row">
                      <span class="pill-dark">${escapeHtml(cat?.shortName ?? item.category)}</span>
                      ${item.featured ? `<span class="pill-dark pill-featured">精选</span>` : ''}
                    </div>
                    <div class="cover-top-row">
                      <span class="pill-dark mono">${escapeHtml(item.version)}</span>
                      <span class="pill-dark mono">${formatBytes(item.sizeBytes)}</span>
                    </div>
                  </div>
                </div>
                <div class="card-body">
                  <div class="card-path mono">${escapeHtml(item.urlPath)}</div>
                  <h3 class="card-title" data-open-item="${item.category}/${item.slug}">${escapeHtml(item.title)}</h3>
                  <p class="card-subtitle">${escapeHtml(item.subtitle)}</p>
                  <div class="card-tags">
                    ${item.tags.map((t) => `<span class="mini-tag">${escapeHtml(t)}</span>`).join('')}
                  </div>
                </div>
                <div class="card-footer">
                  <span class="card-meta-line mono">${escapeHtml(item.updatedAt)} · #${escapeHtml(item.checksum)}</span>
                  <div class="card-actions">
                    <button class="btn-ghost btn-icon-only" data-copy-url="${escapeHtml(item.urlPath)}" title="复制直链">
                      <span class="icon">${ICONS.copy}</span>
                    </button>
                    <a class="btn-ghost btn-icon-only" href="${escapeHtml(item.urlPath)}" target="_blank" rel="noopener" title="新窗口独立访问">
                      <span class="icon">${ICONS.external}</span>
                    </a>
                    <button class="btn-primary btn-accent" data-open-item="${item.category}/${item.slug}">
                      <span class="icon">${ICONS.play}</span>
                      <span>${item.category === 'games' ? '立即游玩' : '打开'}</span>
                    </button>
                  </div>
                </div>
              </article>`;
            })
            .join('')}

          <button class="slot-card" id="btnAddSlotCard">
            <div class="slot-icon-circle"><span class="icon">${ICONS.plus}</span></div>
            <h3>扩展货架 · 上架新资源</h3>
            <p>支持新增网页小游戏、单页工具、Markdown 文档或归档压缩包，推送 GitHub 后一键同步上线。</p>
            <span class="mini-tag mono">resources/${activeCat ? activeCat.id : '&lt;category&gt;'}/&lt;slug&gt;/</span>
          </button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="ledger-wrap">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>名称 / 路径</th>
                <th>分类</th>
                <th>标签</th>
                <th>体积</th>
                <th>SHA-256</th>
                <th>版本</th>
                <th>更新时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((item) => {
                  const cat = manifest.categories.find((c) => c.id === item.category);
                  return `
                  <tr>
                    <td>
                      <div class="ledger-name-cell" data-open-item="${item.category}/${item.slug}">
                        <strong>${escapeHtml(item.title)}</strong>
                        <span class="ledger-subpath mono">${escapeHtml(item.urlPath)}</span>
                      </div>
                    </td>
                    <td><span class="mini-tag">${escapeHtml(cat?.shortName ?? item.category)}</span></td>
                    <td>${item.tags.slice(0, 3).map((t) => `<span class="mini-tag" style="margin-right:4px;">${escapeHtml(t)}</span>`).join('')}</td>
                    <td class="mono">${formatBytes(item.sizeBytes)}</td>
                    <td class="mono" style="color:var(--ink-muted);">${escapeHtml(item.checksum)}</td>
                    <td class="mono">${escapeHtml(item.version)}</td>
                    <td class="mono">${escapeHtml(item.updatedAt)}</td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button class="btn-primary btn-accent" data-open-item="${item.category}/${item.slug}">打开</button>
                        <a class="btn-ghost" href="${escapeHtml(item.urlPath)}" target="_blank" rel="noopener">直链</a>
                        <button class="btn-ghost" data-copy-url="${escapeHtml(item.urlPath)}">复制</button>
                      </div>
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      <div class="vault-hero-bar">
        <div>
          <div class="index-kicker mono">
            <span class="icon">${ICONS.sparkles}</span>
            REPOSITORY INDEX: ${escapeHtml(indexPath)}
          </div>
          <h1 class="pane-title">${escapeHtml(headerTitle)}</h1>
          <p class="pane-desc">${escapeHtml(headerDesc)}</p>
        </div>

        <div class="kpi-strip">
          <div class="kpi-chip">
            <span class="k-lbl">在线条目</span>
            <span class="k-val mono">${manifest.totalItems} 项</span>
          </div>
          <div class="kpi-chip">
            <span class="k-lbl">仓库分区</span>
            <span class="k-val mono">${manifest.categories.length} 个</span>
          </div>
          <div class="kpi-chip">
            <span class="k-lbl">总存储量</span>
            <span class="k-val mono">${formatBytes(manifest.totalBytes)}</span>
          </div>
        </div>
      </div>

      ${featuredItem ? renderSpotlight(featuredItem) : ''}
      ${isHomeOverview ? renderStorageBays() : ''}

      <section>
        <div class="section-bar">
          <div class="section-heading">
            <h2>${activeCat ? `${escapeHtml(activeCat.name)}清单` : '已入库资源清单'}</h2>
            <span class="section-tag mono">${items.length} ARTIFACTS</span>
          </div>
          <div class="pane-controls">
            <div class="filter-wrap">
              <span class="icon">${ICONS.search}</span>
              <input
                id="inlineFilterInput"
                class="inline-filter"
                type="text"
                placeholder="过滤名称、标签或路径..."
                value="${escapeHtml(state.searchQuery)}"
              />
            </div>
            <select id="sortSelect" class="sort-select" aria-label="排序方式">
              <option value="featured" ${state.sortMode === 'featured' ? 'selected' : ''}>精选优先</option>
              <option value="updated" ${state.sortMode === 'updated' ? 'selected' : ''}>最近更新</option>
              <option value="size" ${state.sortMode === 'size' ? 'selected' : ''}>体积降序</option>
              <option value="name" ${state.sortMode === 'name' ? 'selected' : ''}>名称 A-Z</option>
            </select>
          </div>
        </div>
        ${bodyHtml}
      </section>
    `;
  }

  function renderPublishGuideModal(): string {
    const templateJson = `{
  "id": "my-new-game",
  "title": "新小游戏标题",
  "subtitle": "一句话介绍玩法特色",
  "version": "v1.0.0",
  "tags": ["HTML5", "街机"],
  "runtime": "HTML5 / Canvas",
  "embeddable": true,
  "aspect": "9:16",
  "entry": "index.html",
  "cover": "cover.jpg",
  "updatedAt": "${new Date().toISOString().slice(0, 10)}"
}`;
    const deployCmd = `bash /www/wwwroot/resource/scripts/deploy.sh`;
    return `
      <div class="modal-backdrop ${state.guideOpen ? '' : 'hidden'}" id="guideBackdrop">
        <div class="guide-modal" role="dialog" aria-modal="true" aria-label="新资源上架指南">
          <div class="guide-head">
            <h3><span class="icon">${ICONS.terminal}</span>新资源 / 新游戏上架流程</h3>
            <button class="tool-btn btn-icon-only" id="btnCloseGuide" aria-label="关闭">
              <span class="icon">${ICONS.close}</span>
            </button>
          </div>
          <div class="guide-body">
            <div class="guide-steps">
              <div class="guide-step">
                <div class="num mono">STEP 01</div>
                <div class="txt">在仓库 <code class="mono">resources/&lt;分类&gt;/&lt;slug&gt;/</code> 放入文件与 <code class="mono">resource.json</code></div>
              </div>
              <div class="guide-step">
                <div class="num mono">STEP 02</div>
                <div class="txt">提交并推送到 GitHub <code class="mono">Deep-Octopus/jongee-resources</code></div>
              </div>
              <div class="guide-step">
                <div class="num mono">STEP 03</div>
                <div class="txt">服务器执行同步脚本，自动重新索引体积、SHA-256 与清单并上线</div>
              </div>
            </div>

            <div>
              <div class="code-head mono">
                <span>resources/games/&lt;slug&gt;/resource.json 模板</span>
                <button class="btn-ghost" id="btnCopyTemplate" style="height:26px;padding:0 9px;font-size:11.5px;">复制模板</button>
              </div>
              <pre class="code-block mono" id="guideTemplateCode">${escapeHtml(templateJson)}</pre>
            </div>

            <div>
              <div class="code-head mono">
                <span>服务器一键拉取构建命令</span>
                <button class="btn-ghost" id="btnCopyDeployCmd" style="height:26px;padding:0 9px;font-size:11.5px;">复制命令</button>
              </div>
              <pre class="code-block mono" id="guideDeployCode">${escapeHtml(deployCmd)}</pre>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render(): void {
    const allTags = getAllTags();
    const activeCatObj =
      state.category === 'all'
        ? null
        : manifest.categories.find((c) => c.id === state.category) ?? null;

    root.innerHTML = `
      <div class="vault-shell">
        <header class="topbar">
          <div class="topbar-left">
            <button class="mobile-menu-btn" id="btnMobileMenu" aria-label="展开目录">
              <span class="icon">${ICONS.menu}</span>
            </button>
            <button class="brand" id="btnBrandHome">
              <span class="brand-mark"><span class="icon">${ICONS.vault}</span></span>
              <span>JONGEE VAULT</span>
              <span class="brand-ver mono">v2</span>
            </button>
            <nav class="breadcrumbs mono" aria-label="路径导航">
              <button class="crumb-btn" id="crumbRoot">resource.jongee.top</button>
              ${
                activeCatObj
                  ? `<span>/</span><button class="crumb-btn ${!state.activeItem ? 'crumb-current' : ''}" id="crumbCat">${escapeHtml(activeCatObj.id)}</button>`
                  : ''
              }
              ${
                state.activeItem
                  ? `<span>/</span><span class="crumb-current">${escapeHtml(state.activeItem.slug)}</span>`
                  : ''
              }
            </nav>
          </div>

          <div class="topbar-right">
            <button class="cmd-trigger" id="btnOpenCmd" title="快速检索 (⌘K)">
              <span class="cmd-trigger-left">
                <span class="icon">${ICONS.search}</span>
                <span class="cmd-text">检索游戏、工具或路径...</span>
              </span>
              <span class="kbd">⌘K</span>
            </button>
            <div class="segmented" role="group" aria-label="视图切换">
              <button id="btnViewGrid" class="${state.viewMode === 'grid' ? 'active' : ''}" title="卡片视图 [G]">
                <span class="icon">${ICONS.grid}</span>
                <span class="hide-mobile">卡片</span>
              </button>
              <button id="btnViewLedger" class="${state.viewMode === 'ledger' ? 'active' : ''}" title="仓库清单 [L]">
                <span class="icon">${ICONS.list}</span>
                <span class="hide-mobile">清单</span>
              </button>
            </div>
            <button class="tool-btn hide-mobile" id="btnOpenGuideTop" title="如何添加新资源">
              <span class="icon">${ICONS.plus}</span>
              <span>上架指南</span>
            </button>
            <button class="tool-btn btn-icon-only" id="btnToggleTheme" title="切换明暗主题">
              <span class="icon">${state.theme === 'dark' ? ICONS.sun : ICONS.moon}</span>
            </button>
            <a class="tool-btn btn-icon-only" href="https://github.com/Deep-Octopus/jongee-resources" target="_blank" rel="noopener" title="GitHub 仓库">
              <span class="icon">${ICONS.github}</span>
            </a>
          </div>
        </header>

        <div class="workspace-body">
          <aside class="sidebar ${state.mobileSidebarOpen ? 'open' : ''}">
            <div>
              <div class="side-section-title">资源目录 / Namespaces</div>
              <nav class="nav-list">
                <button class="nav-item ${state.category === 'all' && !state.activeItem ? 'active' : ''}" data-nav-cat="all">
                  <span class="nav-item-main">
                    <span class="icon">${ICONS.all}</span>
                    <span>全部资源</span>
                  </span>
                  <span class="nav-item-meta">
                    <span class="nav-path mono">/</span>
                    <span class="count-badge">${manifest.totalItems}</span>
                  </span>
                </button>
                ${manifest.categories
                  .map(
                    (cat) => `
                  <button class="nav-item ${state.category === cat.id ? 'active' : ''}" data-nav-cat="${cat.id}">
                    <span class="nav-item-main">
                      <span class="icon">${getCategoryIcon(cat.id)}</span>
                      <span>${escapeHtml(cat.name)}</span>
                    </span>
                    <span class="nav-item-meta">
                      <span class="nav-path mono">${escapeHtml(cat.mountPath)}</span>
                      <span class="count-badge">${cat.count}</span>
                    </span>
                  </button>`
                  )
                  .join('')}
              </nav>

              ${
                allTags.length > 0
                  ? `<div style="margin-top:22px;">
                      <div class="side-section-title">标签索引 / Tags</div>
                      <div class="tag-cloud">
                        ${allTags
                          .map(
                            (tag) => `<button class="tag-chip ${state.selectedTag === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`
                          )
                          .join('')}
                      </div>
                    </div>`
                  : ''
              }
            </div>

            <div class="telemetry-card">
              <div class="telemetry-head mono">
                <span class="status-dot">VAULT ONLINE</span>
                <span style="color:var(--ink-muted);">TLS 1.3</span>
              </div>
              <div class="storage-bar" title="仓库分类存储占比">
                <div class="storage-seg" style="width:${manifest.totalItems > 0 ? '100%' : '8%'};"></div>
              </div>
              <div class="telemetry-rows mono">
                <div class="telemetry-row"><span>已归档条目</span><strong>${manifest.totalItems} 项</strong></div>
                <div class="telemetry-row"><span>仓库总占用</span><strong>${formatBytes(manifest.totalBytes)}</strong></div>
                <div class="telemetry-row"><span>最近索引</span><strong>${escapeHtml(manifest.generatedAt.slice(0, 10))}</strong></div>
              </div>
              <button class="guide-trigger-btn" id="btnOpenGuideSide">
                <span class="icon">${ICONS.plus}</span>
                上架新游戏 / 资源
              </button>
            </div>
          </aside>

          <main class="main-pane">
            ${state.activeItem ? renderInspector(state.activeItem) : renderCatalog()}
          </main>
        </div>
      </div>

      <div class="modal-backdrop ${state.paletteOpen ? '' : 'hidden'}" id="cmdBackdrop">
        <div class="cmd-modal" role="dialog" aria-modal="true" aria-label="快速检索">
          <div class="cmd-input-row">
            <span class="icon">${ICONS.search}</span>
            <input id="cmdInput" class="cmd-input" type="text" placeholder="输入游戏名、标签或路径，回车直达..." />
            <span class="kbd">ESC</span>
          </div>
          <div class="cmd-results" id="cmdResults"></div>
        </div>
      </div>

      ${renderPublishGuideModal()}

      <div class="toast" id="vaultToast">
        <span class="icon">${ICONS.check}</span>
        <span id="vaultToastText"></span>
      </div>
    `;

    wireEvents();
  }

  function wireEvents(): void {
    document.getElementById('btnMobileMenu')?.addEventListener('click', () => {
      state.mobileSidebarOpen = !state.mobileSidebarOpen;
      render();
    });
    document.getElementById('btnBrandHome')?.addEventListener('click', () => navigateCategory('all'));
    document.getElementById('crumbRoot')?.addEventListener('click', () => navigateCategory('all'));
    document.getElementById('crumbCat')?.addEventListener('click', () => navigateCategory(state.category));

    document.getElementById('btnOpenCmd')?.addEventListener('click', openPalette);
    document.getElementById('btnOpenGuideTop')?.addEventListener('click', openGuide);
    document.getElementById('btnOpenGuideSide')?.addEventListener('click', openGuide);
    document.getElementById('btnAddSlotCard')?.addEventListener('click', openGuide);
    document.getElementById('btnOpenGuideFromEmpty')?.addEventListener('click', openGuide);

    document.getElementById('btnViewGrid')?.addEventListener('click', () => {
      state.viewMode = 'grid';
      state.activeItem = null;
      localStorage.setItem('vault_view', 'grid');
      render();
    });
    document.getElementById('btnViewLedger')?.addEventListener('click', () => {
      state.viewMode = 'ledger';
      state.activeItem = null;
      localStorage.setItem('vault_view', 'ledger');
      render();
    });
    document.getElementById('btnToggleTheme')?.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('vault_theme_v2', state.theme);
      document.documentElement.setAttribute('data-theme', state.theme);
      render();
    });

    document.querySelectorAll<HTMLElement>('[data-nav-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.navCat as 'all' | CategoryId;
        navigateCategory(cat);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.dataset.tag!;
        state.selectedTag = state.selectedTag === tag ? null : tag;
        state.activeItem = null;
        render();
      });
    });

    document.querySelectorAll<HTMLElement>('[data-open-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = el.dataset.openItem!;
        const [cat, slug] = key.split('/');
        const found = manifest.items.find((i) => i.category === cat && i.slug === slug);
        if (found) navigateItem(found);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        void copyDirectUrl(btn.dataset.copyUrl!);
      });
    });

    const filterInput = document.getElementById('inlineFilterInput') as HTMLInputElement | null;
    filterInput?.addEventListener('input', () => {
      state.searchQuery = filterInput.value;
      const cursor = filterInput.selectionStart ?? filterInput.value.length;
      render();
      const nextInput = document.getElementById('inlineFilterInput') as HTMLInputElement | null;
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(cursor, cursor);
      }
    });

    const sortSelect = document.getElementById('sortSelect') as HTMLSelectElement | null;
    sortSelect?.addEventListener('change', () => {
      state.sortMode = sortSelect.value as SortMode;
      render();
    });

    document.getElementById('btnViewAllFromEmpty')?.addEventListener('click', () => navigateCategory('all'));
    document.getElementById('btnResetFilters')?.addEventListener('click', () => {
      state.searchQuery = '';
      state.selectedTag = null;
      render();
    });

    // Inspector events
    if (state.activeItem) {
      const item = state.activeItem;
      document.getElementById('btnBackCatalog')?.addEventListener('click', () => {
        navigateCategory(state.category);
      });
      document.getElementById('btnCopyDetailUrl')?.addEventListener('click', () => {
        void copyDirectUrl(item.urlPath);
      });
      document.getElementById('btnQuickCopyUrl')?.addEventListener('click', () => {
        void copyDirectUrl(item.urlPath);
      });
      document.getElementById('btnReloadStage')?.addEventListener('click', () => {
        const frame = document.getElementById('stageIframe') as HTMLIFrameElement | null;
        if (frame) frame.src = item.urlPath;
      });
      document.getElementById('btnAspectToggle')?.addEventListener('click', () => {
        state.stageWide = !state.stageWide;
        render();
      });
      document.getElementById('btnFullscreenStage')?.addEventListener('click', () => {
        const frame = document.getElementById('stageIframe');
        if (frame && frame.requestFullscreen) {
          void frame.requestFullscreen();
        }
      });
    }

    // Command palette events
    const backdrop = document.getElementById('cmdBackdrop');
    const cmdInput = document.getElementById('cmdInput') as HTMLInputElement | null;
    backdrop?.addEventListener('click', (e) => {
      if (e.target === backdrop) closePalette();
    });
    cmdInput?.addEventListener('input', () => {
      state.paletteQuery = cmdInput.value;
      state.paletteIndex = 0;
      renderPaletteResults();
    });
    cmdInput?.addEventListener('keydown', (e) => {
      const matches = getPaletteMatches();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.paletteIndex = (state.paletteIndex + 1) % Math.max(1, matches.length);
        renderPaletteResults();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.paletteIndex =
          (state.paletteIndex - 1 + Math.max(1, matches.length)) % Math.max(1, matches.length);
        renderPaletteResults();
      } else if (e.key === 'Enter') {
        const chosen = matches[state.paletteIndex];
        if (chosen) {
          closePalette();
          navigateItem(chosen);
        }
      } else if (e.key === 'Escape') {
        closePalette();
      }
    });

    // Publish Guide modal events
    const guideBackdrop = document.getElementById('guideBackdrop');
    guideBackdrop?.addEventListener('click', (e) => {
      if (e.target === guideBackdrop) closeGuide();
    });
    document.getElementById('btnCloseGuide')?.addEventListener('click', closeGuide);
    document.getElementById('btnCopyTemplate')?.addEventListener('click', () => {
      const text = document.getElementById('guideTemplateCode')?.textContent ?? '';
      void copyText(text, ' resource.json 模板');
    });
    document.getElementById('btnCopyDeployCmd')?.addEventListener('click', () => {
      const text = document.getElementById('guideDeployCode')?.textContent ?? '';
      void copyText(text, '服务器同步命令');
    });
  }

  window.addEventListener('hashchange', () => {
    syncFromHash();
    render();
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.paletteOpen) closePalette();
      else openPalette();
      return;
    }
    if (e.key === 'Escape') {
      if (state.paletteOpen) closePalette();
      if (state.guideOpen) closeGuide();
      return;
    }
    if (!typing && !state.paletteOpen && !state.guideOpen) {
      if (e.key === '/') {
        e.preventDefault();
        openPalette();
      } else if (e.key.toLowerCase() === 'g' && !state.activeItem) {
        state.viewMode = 'grid';
        localStorage.setItem('vault_view', 'grid');
        render();
      } else if (e.key.toLowerCase() === 'l' && !state.activeItem) {
        state.viewMode = 'ledger';
        localStorage.setItem('vault_view', 'ledger');
        render();
      }
    }
  });

  syncFromHash();
  render();
}
