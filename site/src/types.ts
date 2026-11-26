export type CategoryId = 'games' | 'tools' | 'docs' | 'assets' | 'files';

export interface CategorySummary {
  id: CategoryId;
  name: string;
  shortName: string;
  description: string;
  mountPath: string;
  count: number;
  sizeBytes: number;
}

export interface ResourceItem {
  id: string;
  slug: string;
  category: CategoryId;
  title: string;
  subtitle: string;
  description: string;
  version: string;
  tags: string[];
  runtime: string;
  embeddable: boolean;
  aspect: string;
  controls: string[];
  highlights: string[];
  updatedAt: string;
  featured: boolean;
  entry: string;
  urlPath: string;
  downloadPath: string;
  coverUrl: string | null;
  sizeBytes: number;
  fileCount: number;
  checksum: string;
}

export interface VaultManifest {
  schemaVersion: number;
  siteTitle: string;
  siteSubtitle: string;
  domain: string;
  generatedAt: string;
  totalItems: number;
  totalBytes: number;
  categories: CategorySummary[];
  items: ResourceItem[];
}
