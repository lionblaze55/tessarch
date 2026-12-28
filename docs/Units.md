# Units

<!-- Written by tools/wiki-tables.js from src/core/rules.js. Change the rules, then run the tool. -->

| Unit | Cost | Health | Attack | Defence | Move | Range | Skills | From |
|---|---|---|---|---|---|---|---|---|
| **Warrior** | 2 | 10 | 2 | 2 | 1 | 1 | charge, garrison | Start |
| **Rider** | 3 | 10 | 2 | 1 | 2 | 1 | charge, withdraw, garrison | Riding |
| **Archer** | 3 | 10 | 2 | 1 | 1 | 2 | charge, garrison | Archery |
| **Defender** | 3 | 15 | 1 | 3 | 1 | 1 | garrison | Shieldwall |
| **Swordsman** | 5 | 15 | 3 | 3 | 1 | 1 | charge | Smithing |
| **Catapult** | 8 | 10 | 4 | 0 | 1 | 3 | unwieldy | Engineering |
| **Knight** | 8 | 10 | 3.5 | 1 | 3 | 1 | charge, rampage, garrison | Heraldry |
| **Mender** | 5 | 10 | 0 | 1 | 1 | 1 | mend, sway, unwieldy | Scholarship |
| **Shade** | 6 | 5 | 1 | 0.5 | 2 | 1 | stealth, pathfinder, slip, farsight, charge, withdraw | Subterfuge |
| **Caravan** | 5 | 15 | 0 | 1 | 2 | 1 | – | Zephari |
| **Giant** | 20 | 40 | 5 | 4 | 1 | 1 | – | Titan foundry |
| **Raft** | – | cargo | 0 | 1 | 2 | 1 | transport, seaborne | Fishing |
| **Longship** | 5 | cargo | 2 | 2 | 3 | 2 | transport, seaborne, charge | Sailing |
| **Warship** | 15 | cargo | 4 | 3 | 3 | 2 | transport, seaborne, blast | Navigation |

Ships carry a land unit and keep its health. A land unit becomes a raft by stepping onto a port, and rafts are
upgraded at a port.

## Skills

| Skill | What it does |
|---|---|
| charge | Can attack after moving. |
| garrison | Defends better inside its own cities, and far better behind walls. |
| withdraw | Can step away after attacking. |
| unwieldy | Cannot strike back when attacked. |
| rampage | Attacks again after each kill. |
| mend | Can restore health to every friendly unit next to it. |
| sway | Its attack wins an enemy unit over to your side. |
| stealth | Enemies cannot see it unless they stand next to it. Attacking gives it away for a round. |
| pathfinder | Forests and mountains do not end its move. |
| slip | Moves past enemy units without stopping. |
| farsight | Sees two tiles away. |
| transport | Carries a land unit, which keeps its health and steps off on reaching land. |
| seaborne | Moves on water. |
| blast | Also deals half damage to enemies next to its target. |

## Combat

Damage scales with the attacker's attack against the defender's defence, and both sides fight weaker as they lose
health. The exact formula is in the [modding reference](Modding.md#combat-formula).
