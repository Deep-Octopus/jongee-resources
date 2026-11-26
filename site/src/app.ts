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
  stageWide: boolean;
}

function formatBytes(bytes: number): string {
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
    localStorage.getItem('vault_theme') === 'dark' ? 'dark' : 'light';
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
      if (
        cat === 'all' ||
        manifest.categories.some((c) => c.id === cat)
      ) {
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
    }, 2200);
  }

  async function copyDirectUrl(urlPath: string): Promise<void> {
    const full = `${window.location.origin}${urlPath}`;
    try {
      await navigator.clipboard.writeText(full);
      showToast(`已复制直链：${full}`);
    } catch {
      showToast(`直链地址：${full}`);
    }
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
      listEl.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink-muted);font-size:13px;">未检索到匹配的资源条目</div>`;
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
          state.paletteOpen = false;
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

  function renderEmptyBlueprint(catId: CategoryId): string {
    const cat = manifest.categories.find((c) => c.id === catId)!;
    const sampleJson = `{
  "id": "sample-${catId}-item",
  "title": "${cat.shortName}示例条目",
  "subtitle": "一句话说明用途",
  "version": "v1.0.0",
  "tags": ["${cat.shortName}"],
  "entry": "index.html",
  "updatedAt": "${new Date().toISOString().slice(0, 10)}"
}`;
    return `
      <div class="empty-blueprint">
        <span class="empty-badge mono">MOUNT: resources${escapeHtml(cat.mountPath)}/</span>
        <h3>「${escapeHtml(cat.name)}」货架已就绪，当前暂无上架资源</h3>
        <p>${escapeHtml(cat.description)} 只需在仓库对应目录放入文件并添加 <code class="mono">resource.json</code>，推送后服务器执行同步脚本即可自动索引上架。</p>
        <pre class="code-block mono">${escapeHtml(sampleJson)}</pre>
        <div>
          <button class="btn-primary" id="btnViewAllFromEmpty">返回查看全部已上架资源 (${manifest.totalItems})</button>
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
              <div class="stage-url-bar mono">${escapeHtml(fullUrl)}</div>
              <div style="display:flex;gap:6px;align-items:center;">
                <button class="btn-ghost" id="btnReloadStage" title="重新加载">
                  <span class="icon">${ICONS.refresh}</span>
                  重载
                </button>
                <button class="btn-ghost" id="btnAspectToggle">
                  ${state.stageWide ? '切换 9:16 竖屏框' : '切换宽屏适配'}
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
              <div class="mono" style="font-size:11.5px;color:var(--accent);font-weight:700;">
                ${escapeHtml(cat?.name ?? item.category)} · ${escapeHtml(item.urlPath)}
              </div>
              <h2 class="spec-title">${escapeHtml(item.title)}</h2>
              <p class="spec-sub">${escapeHtml(item.subtitle)}</p>
            </div>

            <div class="direct-link-box">
              <span class="mono">${escapeHtml(fullUrl)}</span>
              <button class="btn-ghost" id="btnQuickCopyUrl" style="height:24px;padding:0 7px;font-size:11px;">复制</button>
            </div>

            <div class="spec-kv">
              <div class="kv-cell"><div class="kv-label">版本</div><div class="kv-val mono">${escapeHtml(item.version)}</div></div>
              <div class="kv-cell"><div class="kv-label">体积</div><div class="kv-val mono">${formatBytes(item.sizeBytes)}</div></div>
              <div class="kv-cell"><div class="kv-label">校验 (SHA-256)</div><div class="kv-val mono">${escapeHtml(item.checksum)}</div></div>
              <div class="kv-cell"><div class="kv-label">更新时间</div><div class="kv-val mono">${escapeHtml(item.updatedAt)}</div></div>
              <div class="kv-cell" style="grid-column:span 2;"><div class="kv-label">运行环境</div><div class="kv-val">${escapeHtml(item.runtime)} · ${item.fileCount} 个文件</div></div>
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

            <div style="display:flex;gap:8px;">
              <a class="btn-primary" style="flex:1;justify-content:center;height:36px;" href="${escapeHtml(item.downloadPath)}" download="${escapeHtml(item.slug)}-${escapeHtml(item.entry)}">
                <span class="icon">${ICONS.download}</span>
                下载独立包
              </a>
            </div>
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

    const headerTitle = activeCat ? activeCat.name : '全部资源归档';
    const headerDesc = activeCat
      ? activeCat.description
      : '统一索引所有已上架小游戏、前端工具、技术文档与静态资产，支持预览与独立直链访问。';
    const indexPath = activeCat ? activeCat.mountPath : '/';

    let bodyHtml = '';
    if (items.length === 0) {
      if (activeCat && activeCat.count === 0 && !state.searchQuery && !state.selectedTag) {
        bodyHtml = renderEmptyBlueprint(activeCat.id);
      } else {
        bodyHtml = `
          <div class="empty-blueprint" style="text-align:center;align-items:center;">
            <h3>没有找到符合筛选条件的资源</h3>
            <p>尝试清除搜索关键词或标签过滤。</p>
            <button class="btn-primary" id="btnResetFilters">重置筛选</button>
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
              <article class="resource-card" data-item-cat="${item.category}" data-item-slug="${item.slug}">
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
                    <button class="btn-ghost" data-copy-url="${escapeHtml(item.urlPath)}" title="复制直链">
                      <span class="icon">${ICONS.copy}</span>
                    </button>
                    <a class="btn-ghost" href="${escapeHtml(item.urlPath)}" target="_blank" rel="noopener" title="新窗口独立访问">
                      <span class="icon">${ICONS.external}</span>
                    </a>
                    <button class="btn-primary btn-accent" data-open-item="${item.category}/${item.slug}">
                      <span class="icon">${ICONS.play}</span>
                      ${item.category === 'games' ? '立即游玩' : '打开'}
                    </button>
                  </div>
                </div>
              </article>`;
            })
            .join('')}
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
                        <button class="btn-primary" data-open-item="${item.category}/${item.slug}">打开</button>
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
      <div class="pane-header">
        <div class="pane-title-group">
          <div class="index-kicker mono">INDEX: ${escapeHtml(indexPath)} · ${items.length} ITEMS</div>
          <h1 class="pane-title">${escapeHtml(headerTitle)}</h1>
          <p class="pane-desc">${escapeHtml(headerDesc)}</p>
        </div>
        <div class="pane-controls">
          <div class="filter-wrap">
            <span class="icon">${ICONS.search}</span>
            <input
              id="inlineFilterInput"
              class="inline-filter"
              type="text"
              placeholder="过滤当前目录..."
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
                <span>卡片</span>
              </button>
              <button id="btnViewLedger" class="${state.viewMode === 'ledger' ? 'active' : ''}" title="仓库清单 [L]">
                <span class="icon">${ICONS.list}</span>
                <span>清单</span>
              </button>
            </div>
            <button class="tool-btn" id="btnToggleTheme" title="切换明暗主题">
              <span class="icon">${state.theme === 'light' ? ICONS.moon : ICONS.sun}</span>
            </button>
            <a class="tool-btn" href="https://github.com/Deep-Octopus/jongee-resources" target="_blank" rel="noopener" title="GitHub 仓库">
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
                  ? `<div style="margin-top:20px;">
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

            <div class="telemetry-box mono">
              <div class="telemetry-row">
                <span class="status-dot">VAULT ONLINE</span>
                <span>v${manifest.schemaVersion}</span>
              </div>
              <div class="telemetry-row">
                <span>已归档资源</span>
                <span>${manifest.totalItems} 项</span>
              </div>
              <div class="telemetry-row">
                <span>仓库总占用</span>
                <span>${formatBytes(manifest.totalBytes)}</span>
              </div>
              <div class="telemetry-row">
                <span>索引日期</span>
                <span>${escapeHtml(manifest.generatedAt.slice(0, 10))}</span>
              </div>
            </div>
          </aside>

          <main class="main-pane">
            ${state.activeItem ? renderInspector(state.activeItem) : renderCatalog()}
          </main>
        </div>
      </div>

      <div class="cmd-backdrop ${state.paletteOpen ? '' : 'hidden'}" id="cmdBackdrop">
        <div class="cmd-modal" role="dialog" aria-modal="true" aria-label="快速检索">
          <div class="cmd-input-row">
            <span class="icon">${ICONS.search}</span>
            <input id="cmdInput" class="cmd-input" type="text" placeholder="输入游戏名、标签或路径，回车直达..." />
            <span class="kbd">ESC</span>
          </div>
          <div class="cmd-results" id="cmdResults"></div>
        </div>
      </div>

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
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      localStorage.setItem('vault_theme', state.theme);
      document.documentElement.setAttribute('data-theme', state.theme);
      render();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-nav-cat]').forEach((btn) => {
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
    if (e.key === 'Escape' && state.paletteOpen) {
      closePalette();
      return;
    }
    if (!typing && !state.paletteOpen) {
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
