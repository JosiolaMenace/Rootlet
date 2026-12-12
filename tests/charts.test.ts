import { it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateTree } from '../src/model/sample';
import { buildChart, type ChartType } from '../src/charts/charts';

it('renders all chart types', () => {
  const t = generateTree(600, 3);
  const root = t.meta.rootId!;
  // top paternal ancestor with descendants
  let top = t.persons.get(root)!;
  for (let i = 0; i < 4; i++) { const fam = top.famc[0] && t.families.get(top.famc[0].fam); const f = fam?.husb; if (!f) break; top = t.persons.get(f)!; }
  const out = join(tmpdir(), 'rootlet-charts');
  mkdirSync(out, { recursive: true });
  for (const type of ['ancestors', 'descendants', 'hourglass', 'solar', 'circular'] as ChartType[]) {
    for (const orientation of ['vertical', 'horizontal'] as const) {
      if (orientation === 'horizontal' && (type === 'solar' || type === 'circular')) continue;
      const svg = buildChart(t, { type, rootId: type === 'descendants' || type === 'solar' ? top.id : root, gens: type === 'circular' ? 7 : 5, title: '', facts: 'years', photos: true, orientation, palette: 'sauge', spouses: true });
      expect(svg.startsWith('<svg')).toBe(true);
      writeFileSync(join(out, `${type}-${orientation}.svg`), svg);
    }
  }
});
