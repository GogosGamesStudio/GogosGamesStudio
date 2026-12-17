# Gogos Games website

The site at gogosgames.com. It costs nothing to run: GitHub keeps the files, runs the updates and hosts the pages.

## How the stats work
About every 10 minutes (GitHub sometimes starts it a bit late) the job **Update stats and site** in the Actions tab:
1. looks for scooter, bike, motorbike and car games on Roblox (every 6 hours) and follows up to 300 of them,
2. saves their player numbers on the `data` branch (one commit that is replaced each time, so the repo stays small),
3. builds the pages and publishes them.

It only reads Roblox's public game pages. There are no keys or passwords in it. Once a day a copy of the numbers is kept for 30 days under the run's downloads.

## Common changes
All in `tools/config.json`. The next run uses them.
- A vehicle game is missing: add its universe ID under `include` with its type (`scooter`, `motorbike`, `bike` or `car`).
- A game is not a vehicle game: add its universe ID under `excludeIds`.
- Your own games are listed under `own` and get highlighted.
- The lookup page (gogosgames.com/lookup) shows the universe ID of any game.

Homepage texts and patch notes are in `index.html`, in the CONFIG part near the bottom.

## If the numbers stop updating
Open the Actions tab.
- If it says the workflow is disabled (GitHub does this after 60 days with no changes in the repo), press **Enable workflow**.
- If a run is red, open it to see which step failed. The site keeps showing the last good numbers.

## Files
- `index.html`: homepage
- `assets/`: style and script for the stats pages
- `pages/`: templates for the vehicle games board, game pages, lookup and the page-not-found page
- `tools/collect.py`: gets the numbers from Roblox. `tools/build.py`: makes the pages
- `.github/workflows/site.yml`: the timer
