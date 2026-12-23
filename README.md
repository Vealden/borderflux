# Borderflux

## [▶ Play Borderflux](https://vealden.github.io/borderflux/)

Free, in your browser. Nothing to install.

One state appears on a blank map and its borders play through time. Stop the clock as early as you can and name it.

- 50 states, from Assyria to modern Japan
- Five-map games, Endless, Find the year, a daily map and challenge codes
- Three difficulty levels, plus a mixed one
- Scores are kept in your own browser

## For developers

There is no build step. The maps load with `fetch`, so opening `index.html` directly does not work. Start a small server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000.

| File | What it holds |
| --- | --- |
| `index.html` | The page and its styles |
| `game.js` | Game rules, map drawing, scores |
| `states.js` | Names, capitals, events, difficulty levels and wrong answers |
| `borders/*.json` | One border timeline per state |
| `covers.json` | Small maps for the atlas |
| `land.json` | Coastlines |

Add new states at the end of `states.js`. Challenge codes depend on the order.

## Data and credits

- Historical borders: [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria), Seshat Global History Databank, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Simplified, regrouped and relabelled for this game.
- Coastlines: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Typeface: Archivo, SIL Open Font License.
