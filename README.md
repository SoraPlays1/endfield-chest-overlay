# Endfield Chest Overlay

A mini-map that sits on top of Arknights: Endfield. It plans a walk past every chest that is left in the area, shows whether they are above or below you, and marks them as found when you get them. Aurylenes too, if you want.

**All map data comes from [endfieldtools.dev](https://endfieldtools.dev/interactive-map/), made by Trakan:** the chest and Aurylene positions, the puzzle answers and the map pictures. This app would not exist without that site. If you like it, please visit and support them, for example on their [Discord](https://discord.gg/sB8wp3tZ4m).

This is an unofficial fan project. It is not made by or connected to endfieldtools.dev, GRYPHLINE or SKPORT.

| In the game | A puzzle solution |
| --- | --- |
| ![The panel: the mini-map with the chest route, arrows for higher and lower, and the progress bar](docs/panel.png) | ![The panel showing where the three Sealing Aurylenes are](docs/solution.png) |

![The full map with the chest route through Si's Painting](docs/route.png)

![The full map with a chest picked](docs/full-map.png)

## What it does

- Shows 984 chests on a mini-map that follows you, with a progress bar for the area you are in.
- Plans a route past every chest that is left in the area and leads you along it, from one to the next. When an area is done it goes on to the nearest one that is not.
- Leaves out what you cannot walk to from where you are, such as a chest behind a mountain or across a gorge. The full map still shows everything.
- Shows an arrow by everything that is at least 3 metres higher (↑) or lower (↓) than you, and says how many metres for the nearest one.
- Can show 421 Aurylenes and 28 Gear Template Crates as well. Both are off at first. Switch them on in the app, under "Show on the map".
- Marks a chest as found when you open it.
- Notices when one is already gone and marks that too.
- Shows puzzle solutions when they are known. If there is none, it says so.
- Opens a full map over the game with one key.
- Keeps your ticks the same as in your endfieldtools.dev account, if you sign in there.
- Keeps itself up to date.

## Please read this first

**Using any extra program next to an online game is at your own risk.** Endfield has an anti-cheat, and its rules threaten bans for third-party tools. This app only looks at the screen and uses SKPORT's own Location Sync. It does not read the game's memory, change its files, watch its traffic or press keys for you. That lowers the risk, but nobody official has said that overlays are allowed.

## What you need

- Windows 10 or 11
- The game in **English**, in a borderless or normal window
- English text recognition in Windows. Most PCs have it. If the app says it is missing, add "English (United States)" under Settings > Time & language > Language & region.
- A SKPORT account that is linked to your game

It has only been tested on one PC, at 1920 x 1080. Other sizes may work less well.

## Getting started

1. Download the zip from [Releases](../../releases/latest) and unpack the whole folder.
2. Start `Endfield Chest Overlay.exe`. Windows may say "Windows protected your PC", because the app is not signed. If you trust it, choose **More info**, then **Run anyway**.
3. In the app, sign in to SKPORT on the right and turn on **Location Sync** at the bottom right of the map. You have to turn it on again each time you start the app.
4. Go back to the game. The panel shows at the top right.
5. If you want, sign in on the **endfieldtools.dev** tab to keep your ticks in your account there.

Until you have opened one chest, the app asks before it marks a chest that is already gone.

### Already played a lot?

Open the map in the game and look at each area you have finished for a few seconds. The game counts what you collected at the bottom of its map. When it says all of them are collected, such as 43/43 and 107/107, the app marks the whole area. Unfinished areas are left alone, because the game does not say which ones are missing. One press of the undo key takes an area back.

### The chest route

The line on the mini-map is the way to walk, and the metres at the top are metres on foot. The full map shows the whole route with numbers. You do not have to follow it: pick up a chest out of order and it plans again from where you are.

- Where a teleport is quicker, the panel says so and shows the point in blue. The app cannot know which teleport points you have. Press `Alt` + `/` to leave one out, and it comes back by itself once you have been there.
- `Alt` + `\` switches the route off. Then the panel points to the closest chest on foot. You can also do this, or plan without teleport points, in the app and on the full map.

## Keys

You can change all of them in the app.

| Key | What it does |
| --- | --- |
| `Alt` + `.` | Mark the nearest one as found |
| `Alt` + `,` | Undo the last mark |
| `Alt` + `\` | Chest route on or off |
| `Alt` + `/` | Skip this one, or a teleport point you do not have |
| `Alt` + `]` and `Alt` + `[` | Puzzle solution: open or next step, and back |
| `Alt` + `'` | Open or close the full map |
| `Alt` + `;` | Hide or show the panel |
| `Alt` + `=` and `Alt` + `-` | Zoom in and out |
| `Alt` + arrows | Move the panel |

## Known weak spots

- The route is worked out from the map pictures, which show where the ground is but not every wall, jump, lift or zipline. Now and then the line can go through something you have to walk around, or miss a short cut. Skip a chest if you cannot get to it yet.
- Some Aurylenes stay invisible until you use Scan, and some fly around. One of those can be marked as gone although you never got it. Undo it with `Alt` + `,` and it will not be guessed again.
- A chest that only appears after a puzzle or a fight can be marked too early in the same way.
- The app keeps one list of what was found. If you play on several game accounts, all of them end up in the same list.
- If SKPORT or endfieldtools.dev changes its page, parts of the app can stop working until it is updated.

## Your data

Everything stays on your PC, in `%APPDATA%\Endfield Chest Overlay`: your progress, your sign-ins, and up to 200 small screenshots of the game from moments when something was marked. The app never sees your passwords, because you sign in on the sites' own pages. It sends nothing to the maker of this app. Do not share that folder, because it holds your sign-ins.

## Updates

The app asks GitHub for a new version when it starts and every six hours. It downloads a new one in the background, checks it, and puts it in place when you close the app. Your progress stays. If you do not want this, untick "Keep this app up to date by itself" in the app.

If the app sits in a folder where it may not write, such as Program Files, it tells you and gives you the download page instead.

## Credits

- **Trakan and [endfieldtools.dev](https://endfieldtools.dev/interactive-map/)**: chest, Aurylene and teleport positions, puzzle answers and map pictures. The pictures are loaded from there while you play, and the walking map for the route is worked out from them.
- The live position comes from the [SKPORT map](https://game.skport.com/map/endfield).
- Game assets © GRYPHLINE.

## For developers

You need Node.js and Windows.

```
npm install
npm start           # run from source
npm test            # the rules for marking, puzzles and ticks
npm run simulate    # the whole app against a pretend game
npm run pack        # make the zip in dist/
```

To release a new version: raise `version` in `package.json`, run the tests and `npm run pack`, start the packed app with `--check "--user-data-dir=<empty folder>"` and read `check.json` there. Then publish a release with the tag `v<version>` and that zip. Everyone's app picks up the release. A change to the code alone reaches nobody.
