# Map editor

**Map editor** on the title screen lets you draw your own maps and play on them. It is built for a phone: paint with
one finger, move and zoom with two.

## Making a map

1. Tap **Map editor**, choose a size and what to start from, then **Create and edit**.
2. Pick a tool along the bottom: **Terrain**, **Resources**, **Places** (start positions, villages and ruins),
   **Climate** or **Erase**, then what to paint with it.
3. Paint. Brush size, **Fill** and symmetry are just above the tools. Symmetry mirrors or rotates what you paint,
   which makes fair maps quick to draw.
4. Tap **Check map**. It points out anything that would stop the map from working, such as fewer than two start
   positions, a start on water, or two starts that touch.
5. Tap **Play this map** to try it straight away.

Undo and redo are in the top bar. With **Automatic coastline** on, water next to land becomes shallows and open sea
becomes ocean as you paint, so ports and fish always have somewhere to go.

## Sharing a map

**File** saves the map as a `.json` file you can send to anyone. They open it with **Open map file**, or paste its text
under **Bring in a map**. Maps can also be put in a mod; see `content.layouts` in the [modding reference](Modding.md#hand-made-maps).

## What makes a good map

- Keep start positions at least four tiles apart, so first borders don't overlap.
- Use mirror or rotate symmetry for multiplayer maps, so every start sees the same land.
- Put a few resources and a village within reach of every start.
- A map can seat as many players as it has start positions.
