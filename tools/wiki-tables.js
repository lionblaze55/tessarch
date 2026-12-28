// Writes docs/Tribes.md and docs/Units.md from the rules in src/core/rules.js, so the wiki can't
// drift from the game. Run it after changing tribes, units or skills:
//   node tools/wiki-tables.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
globalThis.T = {};
for (const f of require('./manifest').core) require(path.join(root, 'src', f));
const T = globalThis.T, c = T.BASE.content;
const NOTE = '<!-- Written by tools/wiki-tables.js from src/core/rules.js. Change the rules, then run the tool. -->\n';

T.db = T.buildDB([]);
const tribes = Object.values(c.tribes);
const facts = t => Object.fromEntries(T.tribeFacts(t));
fs.writeFileSync(path.join(root, 'docs/Tribes.md'), `# Tribes

${NOTE}
A tribe decides your first technology, your first unit, what your homeland looks like and which resources are common
there. Each also has a power: one rule that works differently for them.
Every tribe's capital can reach level 2 with one cheap technology at most. Solmere is the easiest to learn with
and Vorn the hardest.

| Tribe | Starts with | Power |
|---|---|---|
${tribes.map(t => `| **[${t.name}](#${t.name.toLowerCase()})** | ${facts(t)['Starts with']} | ${t.power.desc} |`).join('\n')}

${tribes.map(t => `## ${t.name}\n\n${t.desc}\n\n${t.play}\n\n${T.tribeFacts(t).map(([k, v]) => `- **${k}:** ${v}`).join('\n')}`).join('\n\n')}

## More tribes

[Mods](Mods-and-texture-packs.md) can add tribes, and the game has a tribe creator on the Mods screen.
`);

const skills = new Set();
// Ships aren't trained: a raft comes from a port (Fishing) and is upgraded with the technology named on the upgrade
const shipTech = { [c.units.raft.name]: c.techs.fishing.name };
for (const u of Object.values(c.units)) for (const up of u.upgrades || []) shipTech[c.units[up.to].name] = c.techs[up.tech].name;
const rows = Object.values(c.units).map(u => {
  (u.skills || []).forEach(s => skills.add(s));
  const from = u.tech ? c.techs[u.tech].name : shipTech[u.name] || (u.name === 'Giant' ? c.mosaics.foundry.name : u.noTrain ? 'Zephari' : 'Start');
  return `| **${u.name}** | ${u.cost || '–'} | ${u.hp || 'cargo'} | ${u.atk} | ${u.def} | ${u.mv} | ${u.rng} | ${(u.skills || []).join(', ') || '–'} | ${from} |`;
});
fs.writeFileSync(path.join(root, 'docs/Units.md'), `# Units

${NOTE}
| Unit | Cost | Health | Attack | Defence | Move | Range | Skills | From |
|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}

Ships carry a land unit and keep its health. A land unit becomes a raft by stepping onto a port, and rafts are
upgraded at a port.

## Skills

| Skill | What it does |
|---|---|
${[...skills].map(s => `| ${s} | ${c.skills[s]} |`).join('\n')}

## Combat

Damage scales with the attacker's attack against the defender's defence, and both sides fight weaker as they lose
health. The exact formula is in the [modding reference](Modding.md#combat-formula).
`);
// The lists of mosaics and seasons in How to play are rewritten in place
const word = w => ({ road: 'road', city: 'city', anytemple: 'temple' }[w] || (c.buildings[w] || c.terrains[w]).name.toLowerCase());
const draw = grid => grid.map(row => row.split(/\s+/).map(word).join(', ')).join(' / ');
const how = path.join(root, 'docs/How-to-play.md');
let text = fs.readFileSync(how, 'utf8');
const table = Object.entries(c.mosaics).filter(([, m]) => !m.tribe && !m.grand).map(([id, m]) => `| **${m.name}** | ${draw(m.grids[0])} | ${T.mosaicText(id)} |`).join('\n');
text = text.replace(/(\| Mosaic \|[^\n]*\n\|---\|---\|---\|\n)(?:<!-- mosaics -->|(?:\|[^\n]*\n?)+)\n*/, (_, head) => head + table + '\n\n');
text = text.replace(/<!-- seasons -->|- \*\*Spring:\*\*(?:[^\n]*\n)(?:- \*\*[^\n]*(?:\n|$))*\n*/, () => c.seasons.map(q => `- **${q.name}:** ${q.desc}`).join('\n') + '\n\n');
fs.writeFileSync(how, text);
console.log('wrote docs/Tribes.md and docs/Units.md, and the lists in docs/How-to-play.md');
