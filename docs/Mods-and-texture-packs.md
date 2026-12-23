# Mods and texture packs

A **mod** changes the rules: new tribes, units, technologies, buildings, maps, or different numbers for the ones that
exist. A **texture pack** changes how things look and nothing else. Both are plain files, and neither can run code.

## Installing

Open **Mods** or **Texture packs** from the title screen.

- **Choose file** installs a `.json` or `.zip` file.
- You can also paste the text of a mod and tap **Install pasted JSON**.
- Each screen can install a sample to look at: the Emberwild mod, which adds two tribes, and the Nightfall pack.

Turn a mod on or off with its switch. Mods load from top to bottom and later ones win, so use **Up** to change the
order when two mods touch the same thing.

In multiplayer, the host's mods are sent to everyone who joins. Saved games remember which mods they were made with.

## Making a tribe in the game

**Mods**, then **Create a tribe**. Choose a name, colours, a start technology, a hat, a tree style and a house style,
and the game writes the mod for you. **Save tribe** installs it, and **Save as file** gives you a file to share.

## Writing a mod

The base game is itself written as a mod. **Export the core rules as a mod template** on the Mods screen gives you
every value in the game in one file, which is the best starting point.

The [modding reference](Modding.md) describes every field, has five worked examples, and ends with a section written
for AI assistants, so you can hand it to one and ask for a mod.

## Making a texture pack

**Export a pack template with every texture key** on the Texture packs screen lists everything that can be replaced.
A pack is a list of those keys, each with an image, plus an optional colour palette. Images can be PNG or SVG, inside
a zip or written into the file. The details are under [Art](Modding.md#art) in the modding reference.
