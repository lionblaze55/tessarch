# Multiplayer

Up to 16 seats, each a person or a computer player. There are four ways to play together.

## One phone

Start a normal game and set more than one seat to **Human**. The game asks you to pass the phone at the end of each
turn, and hides the map while it changes hands.

## Room code

The quickest way, for friends anywhere. It needs the internet.

1. Tap **Multiplayer**, then **Host**. You get a five-letter room code and a link.
2. Send the link with **Copy link** or **Share**, show its QR code, or read out the code.
3. A friend who opens the link lands on the Join screen with the code filled in, in the app or in a browser. They
   type a name and tap **Join room**. With only the code, they tap **Multiplayer**, **Join** and enter it.
4. When everyone is in, tap **Start game**.

The room stays open while you play. **Room code and link** in the game menu shows it again, for someone joining late
or coming back.

The players' devices connect to each other directly. A public matchmaking server (PeerJS) only introduces them, and
relays the game when two networks won't connect directly. See [Privacy](https://lionblaze55.github.io/tessarch/privacy.html).

## Local Wi-Fi, phone to phone

No internet and no computer needed. The phones link directly, by passing one code each way.

1. Open the game on each phone, all on the same Wi-Fi.
2. On one phone tap **Multiplayer**, then **Host**, then **Create an invite**. It shows a QR code. This works even
   when the room code above couldn't be set up because there's no internet.
3. On the other phone tap **Join** and scan the invite, or paste it. That phone then shows a reply.
4. Scan or paste the reply on the host. The two are now linked.
5. Repeat for each extra phone, then tap **Start game**.

## Local Wi-Fi, with a relay

Easier for a group, and for phones that refuse to link directly. One computer on the network runs a small relay:

```
node server/tessarch-lan.js
```

It prints an address. Open that address on every phone. One player hosts and reads out a four-letter room code, and
the others enter it. The relay also runs on an Android phone in Termux.

## Good to know

- The host's phone holds the game. Keep its screen on.
- If someone drops out, the computer plays for them until they rejoin under the same name.
- Everyone needs the same version of the game; the room tells you when they differ. Everyone also needs the same mods. The host's mods are sent to guests when they join.
- Any player can export the game to a file from the game menu, so it can be continued later or on another phone.
- Guest and public Wi-Fi often stops phones from seeing each other. A phone's hotspot works well when that happens.
