# Troubleshooting

## The update won't install

Android may be asking whether Tessarch is allowed to install apps. Allow it, then tap **Update** again.

If it says the app conflicts with an existing package, your copy was signed with a different key. That is the case
for the test builds from before version 1.1.0. Export any saves you want to keep (game menu, **Export this game to another device**), uninstall
Tessarch, and install from the [download page](https://lionblaze55.github.io/tessarch/download.html). From then on updates install
over the top.

## "Room didn't answer" or "wasn't found"

Check the code, and that the host still has the game open. A room closes when the host leaves the game.

## "Your networks won't connect to each other"

The two devices found each other but couldn't open a connection, not even through a relay server. This happens on
some mobile networks and on school or office Wi-Fi. Try once more, then try another network. If you're in the same
place, use a [direct Wi-Fi link](Multiplayer.md#local-wi-fi-phone-to-phone).

## "Could not reach the matchmaking server"

Room codes need the internet, and the public PeerJS server is sometimes down for a while. Direct Wi-Fi links and
the relay don't use it.

## The phones won't link over Wi-Fi

- Check that both are on the same Wi-Fi, and that it isn't a guest network. Guest and public Wi-Fi usually stops
  phones from seeing each other. Turn on one phone's hotspot and connect the other to it.
- If direct links keep failing, use [the relay](Multiplayer.md#local-wi-fi-with-a-relay).

## A mod won't install

The message says which field is wrong. The usual causes are a missing comma, an id with capital letters or spaces,
or a reference to a unit or technology that doesn't exist. [Validation and testing](Modding.md#validation-and-testing)
lists every check.

## A mod made for 1.0 behaves oddly

Version 1.1 renamed many ids. Old mods are translated when they load, as long as they don't contain `"api": 2`.
[Changes from 1.0](Modding.md#changes-from-10) has the full list.

## No sound

Sound starts with your first tap; browsers don't allow it sooner. Check that **Sound effects** is on in Settings and
that the phone's media volume is up.

## The layout looks wrong, or the screen stays empty

Update **Android System WebView** and Chrome in your app store. The game is drawn by them, and very old versions are
missing things it uses.

## "Something went wrong"

The game hit an error it didn't expect and saved your game first. Reload the page, or close and reopen the app, and
continue from **Saved games**.

## Something else

Open an issue on [GitHub](https://github.com/lionblaze55/tessarch/issues) with your phone, Android or browser version, and what happened.
