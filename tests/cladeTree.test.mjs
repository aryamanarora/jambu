import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import { createServer } from 'vite';

// clades.ts is imported without an extension, so load the modules the way the site does.
const server = await createServer({
	configFile: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false },
	optimizeDeps: { noDiscovery: true }
});
after(() => server.close());
const { CLADE_COLORS, CLADE_ORDER } = await server.ssrLoadModule('/src/lib/clades.ts');
const tree = await server.ssrLoadModule('/src/lib/cladeTree.ts');

const IRANIAN = {
	'Old Iranian': 'Old Iranian', 'Middle Iranian': 'Middle Iranian',
	'SW Iranian': 'Western Iranian', 'NW Iranian': 'Western Iranian',
	'E. Iranian': 'Eastern Iranian', Pamir: 'Eastern Iranian'
};

test('Iranian clades group under their own family rather than Other', () => {
	for (const [clade, group] of Object.entries(IRANIAN)) {
		assert.ok(CLADE_ORDER.includes(clade), clade);
		assert.equal(tree.cladeGroup(clade), group);
		assert.equal(tree.superBranch(group), 'Iranian');
		assert.equal(tree.cladeFamily(clade), 'Iranian');
	}
});

test('every clade is reachable in the atlas tree', () => {
	for (const clade of CLADE_ORDER) {
		const group = tree.cladeGroup(clade), top = tree.superBranch(group);
		assert.ok(tree.SUPER_ORDER.includes(top), clade);
		assert.ok(tree.SUPER_GROUPS[top].includes(group), clade);
		if (group === 'Other') assert.ok(['Other', 'Migratory'].includes(clade), clade);
	}
});

test('the database builder uses the same Iranian colours', () => {
	const builder = readFileSync(new URL('../scripts/build_static_db.py', import.meta.url), 'utf8');
	for (const clade of Object.keys(IRANIAN)) {
		assert.ok(builder.includes(`"${clade}": "${CLADE_COLORS[clade]}"`), clade);
	}
});
