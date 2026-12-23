// Writes docs/Tribes.md and docs/Units.md from the rules in src/core/rules.js, so the wiki can't
// drift from the game. Run it after changing tribes, units or skills:
//   node tools/wiki-tables.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
globalThis.T = {};
for (const f of require('./manifest').core) require(path.join(root, 'src', f));
const T = globalThis.T, c = T.BASE.content;
const NOTE = '<!-- Written by tools/wiki-tables.js from src/core/rules.js. Change the rules, then run the tool. -->\n';

// What a tribe's perks mean, in words
function perks(t) {
  const p = t.perks || {}, out = [];
  if (t.startUnit && t.startUnit !== 'warrior') out.push(`starts with ${/^[aeiou]/i.test(c.units[t.startUnit].name) ? 'an' : 'a'} ${c.units[t.startUnit].name.toLowerCase()}`);
  if (p.startStars) out.push(`${p.startStars > 0 ? '+' : '−'}${Math.abs(p.startStars)} stars at the start`);
  if (p.techDiscount) out.push(`every technology costs ${p.techDiscount} star less`);
  for (const [u, n] of Object.entries(p.trainDiscount || {})) out.push(`${c.units[u].name.toLowerCase()}s cost ${n} star less`);
  for (const [u, o] of Object.entries(p.unitOverrides || {})) out.push(`stronger ${c.units[u].name.toLowerCase()}s (${Object.entries(o).map(([k, v]) => `${{ def: 'defence', atk: 'attack', hp: 'health', mv: 'movement' }[k] || k} ${v}`).join(', ')})`);
  if (p.waterBias) out.push('more coast in its homeland');
  return out.length ? out.join('; ') : 'none';
}

const tribes = Object.values(c.tribes);
fs.writeFileSync(path.join(root, 'docs/Tribes.md'), `# Tribes

${NOTE}
All ${tribes.length} tribes are available from the start. A tribe decides your first technology, your first unit, what your
homeland looks like and which resources are common there. Every tribe's capital can reach level 2 with one cheap
technology.

| Tribe | Starts with | Extras |
|---|---|---|
${tribes.map(t => `| **${t.name}** | ${c.techs[t.startTech].name} | ${perks(t)[0].toUpperCase() + perks(t).slice(1)} |`).join('\n')}

${tribes.map(t => `## ${t.name}\n\n${t.desc}`).join('\n\n')}

## More tribes

[Mods](Mods-and-texture-packs.md) can add tribes, and the game has a tribe creator on the Mods screen.
`);

const skills = new Set();
// Ships aren't trained: a raft comes from a port (Fishing) and is upgraded with the technology named on the upgrade
const shipTech = { [c.units.raft.name]: c.techs.fishing.name };
for (const u of Object.values(c.units)) for (const up of u.upgrades || []) shipTech[c.units[up.to].name] = c.techs[up.tech].name;
const rows = Object.values(c.units).map(u => {
  (u.skills || []).forEach(s => skills.add(s));
  const from = u.tech ? c.techs[u.tech].name : shipTech[u.name] || (u.noTrain ? 'City reward' : 'Start');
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
console.log('wrote docs/Tribes.md and docs/Units.md');
