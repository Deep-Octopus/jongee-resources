import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const RESOURCES_DIR = path.join(ROOT_DIR, 'resources');
const SITE_PUBLIC_DIR = path.join(ROOT_DIR, 'site', 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const CATEGORIES = [
  {
    id: 'games',
    name: '网页小游戏',
    shortName: '小游戏',
    description: '独立开发的 H5 / WebGL 网页小游戏，点击即玩或打开独立直链。',
    mountPath: '/games',
  },
  {
    id: 'tools',
    name: '效率工具',
    shortName: '工具',
    description: '单页实用工具、调试器、可视化小组件与脚本应用。',
    mountPath: '/tools',
  },
  {
    id: 'docs',
    name: '文档资料',
    shortName: '文档',
    description: '技术笔记、专题调研报告、PDF 手册与结构化知识归档。',
    mountPath: '/docs',
  },
  {
    id: 'assets',
    name: '设计素材',
    shortName: '素材',
    description: '矢量图形、模板组件、Shader 片段与 UI 视觉资产。',
    mountPath: '/assets',
  },
  {
    id: 'files',
    name: '归档文件',
    shortName: '归档',
    description: '可下载的打包资源、安装包与静态分发压缩包。',
    mountPath: '/files',
  },
];

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      results.push({ full, rel: path.relative(dir, full), size: stat.size });
    }
  }
  return results;
}

function copyDirClean(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.gitkeep' || entry.name === '.DS_Store') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirClean(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function buildManifest() {
  const items = [];

  for (const cat of CATEGORIES) {
    const catDir = path.join(RESOURCES_DIR, cat.id);
    if (!fs.existsSync(catDir)) continue;

    const dirs = fs
      .readdirSync(catDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const dir of dirs) {
      const itemDir = path.join(catDir, dir.name);
      const metaPath = path.join(itemDir, 'resource.json');
      if (!fs.existsSync(metaPath)) {
        console.warn(`[manifest] Skipping ${cat.id}/${dir.name}: missing resource.json`);
        continue;
      }

      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      const files = walkFiles(itemDir);
      const contentFiles = files.filter((f) => f.rel !== 'resource.json');
      const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

      const entryRel = meta.entry || 'index.html';
      const entryFilePath = path.join(itemDir, entryRel);
      let checksum = '00000000';
      if (fs.existsSync(entryFilePath) && fs.statSync(entryFilePath).isFile()) {
        const hash = crypto.createHash('sha256');
        hash.update(fs.readFileSync(entryFilePath));
        checksum = hash.digest('hex').slice(0, 8);
      }

      const publicBase = `/${cat.id}/${dir.name}`;
      const urlPath =
        entryRel === 'index.html' ? `${publicBase}/` : `${publicBase}/${entryRel}`;
      const coverUrl = meta.cover ? `${publicBase}/${meta.cover}` : null;

      items.push({
        id: meta.id || dir.name,
        slug: dir.name,
        category: cat.id,
        title: meta.title || dir.name,
        subtitle: meta.subtitle || '',
        description: meta.description || '',
        version: meta.version || 'v1.0.0',
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        runtime: meta.runtime || 'Web Static',
        embeddable: meta.embeddable !== false,
        aspect: meta.aspect || '16:9',
        controls: Array.isArray(meta.controls) ? meta.controls : [],
        highlights: Array.isArray(meta.highlights) ? meta.highlights : [],
        updatedAt: meta.updatedAt || new Date().toISOString().slice(0, 10),
        featured: Boolean(meta.featured),
        entry: entryRel,
        urlPath,
        downloadPath: `${publicBase}/${entryRel}`,
        coverUrl,
        sizeBytes: totalBytes,
        fileCount: contentFiles.length,
        checksum,
      });
    }
  }

  // Featured first, then newest updatedAt
  items.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const categoriesSummary = CATEGORIES.map((cat) => {
    const catItems = items.filter((i) => i.category === cat.id);
    return {
      ...cat,
      count: catItems.length,
      sizeBytes: catItems.reduce((s, i) => s + i.sizeBytes, 0),
    };
  });

  const manifest = {
    schemaVersion: 1,
    siteTitle: 'JONGEE VAULT',
    siteSubtitle: 'Personal Resource & Web Game Archive',
    domain: 'resource.jongee.top',
    generatedAt: new Date().toISOString(),
    totalItems: items.length,
    totalBytes: items.reduce((s, i) => s + i.sizeBytes, 0),
    categories: categoriesSummary,
    items,
  };

  fs.mkdirSync(SITE_PUBLIC_DIR, { recursive: true });
  const jsonText = JSON.stringify(manifest, null, 2);
  fs.writeFileSync(path.join(SITE_PUBLIC_DIR, 'manifest.json'), jsonText, 'utf-8');

  if (process.argv.includes('--copy-resources')) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
    fs.writeFileSync(path.join(DIST_DIR, 'manifest.json'), jsonText, 'utf-8');
    for (const cat of CATEGORIES) {
      const srcCat = path.join(RESOURCES_DIR, cat.id);
      if (!fs.existsSync(srcCat)) continue;
      for (const entry of fs.readdirSync(srcCat, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const srcItem = path.join(srcCat, entry.name);
        const destItem = path.join(DIST_DIR, cat.id, entry.name);
        copyDirClean(srcItem, destItem);
      }
    }
    console.log(
      `[manifest] Copied ${items.length} resource(s) and wrote dist/manifest.json`
    );
  } else {
    console.log(`[manifest] Generated site/public/manifest.json (${items.length} items)`);
  }
}

buildManifest();
