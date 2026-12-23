# Borderflux

A map game about history. One state appears on a blank map and its borders play through time. Stop the clock as early as you can and name it.

- 50 states, from Assyria to modern Japan
- Five-map games, Endless, Find the year, a daily map and challenge codes
- Scores are kept in the player's own browser

## Run it on your computer

The game loads its maps with `fetch`, so opening `index.html` by double-clicking does not work. Start a small server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. In VS Code, the Live Server extension does the same.

## Put it online with GitHub Pages

1. Open the repository on GitHub, then Settings, then Pages.
2. Under "Build and deployment", choose "Deploy from a branch".
3. Pick the `main` branch and the `/ (root)` folder, and save.

There is no build step.

## Files

| File | What it holds |
| --- | --- |
| `index.html` | The page and its styles |
| `game.js` | Game rules, map drawing, scores |
| `states.js` | Names, capitals, events, difficulty levels and wrong answers |
| `borders/*.json` | One border timeline per state |
| `covers.json` | Small maps for the atlas |
| `land.json` | Coastlines |

Keep the order of the states in `states.js` and add new ones at the end. Challenge codes depend on that order.

## Data and credits

- Historical borders: [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria), Seshat Global History Databank, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Simplified, regrouped and relabelled for this game. The credit in the page footer must stay.
- Coastlines: [Natural Earth](https://www.naturalearthdata.com/), public domain, through the `world-atlas` package.
- Typeface: Archivo, SIL Open Font License, loaded from Google Fonts.
