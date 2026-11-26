import './style.css';
import { mountVaultApp } from './app.ts';
import type { VaultManifest } from './types.ts';

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  try {
    const res = await fetch('/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = (await res.json()) as VaultManifest;
    mountVaultApp(root, manifest);
  } catch (err) {
    root.innerHTML = `<div style="padding:40px;font-family:monospace;">Failed to load /manifest.json: ${String(err)}</div>`;
  }
}

void bootstrap();
