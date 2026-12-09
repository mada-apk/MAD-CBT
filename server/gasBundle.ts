import fs from 'node:fs';
import path from 'node:path';

const GAS_DIR = path.resolve(process.cwd(), 'gas');
const DOCS_DIR = path.resolve(process.cwd(), 'docs');

export function listGasAndDocFiles(): Array<{ name: string; category: 'gas-backend' | 'gas-frontend' | 'docs'; content: string }> {
  const results: Array<{ name: string; category: 'gas-backend' | 'gas-frontend' | 'docs'; content: string }> = [];

  if (fs.existsSync(GAS_DIR)) {
    const entries = fs.readdirSync(GAS_DIR).sort();
    for (const entry of entries) {
      if (!entry.endsWith('.gs') && !entry.endsWith('.html')) continue;
      const full = path.resolve(GAS_DIR, entry);
      if (!full.startsWith(GAS_DIR + path.sep)) continue;
      results.push({
        name: entry,
        category: entry.endsWith('.gs') ? 'gas-backend' : 'gas-frontend',
        content: fs.readFileSync(full, 'utf8'),
      });
    }
  }

  const guidePath = path.resolve(DOCS_DIR, 'PANDUAN_LENGKAP.md');
  if (guidePath.startsWith(DOCS_DIR + path.sep) && fs.existsSync(guidePath)) {
    results.push({
      name: 'PANDUAN_LENGKAP.md',
      category: 'docs',
      content: fs.readFileSync(guidePath, 'utf8'),
    });
  }

  return results;
}
