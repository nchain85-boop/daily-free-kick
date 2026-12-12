# Daily Free Kick

Five new free kicks every day, the same for everyone in the world. Swipe to
bend it round the wall, beat the keeper and share your score.

- **Daily 5**: the same five kicks for everyone, reset at midnight UTC.
- **Weekly Cup**: Monday-to-Sunday totals with medals; play all seven dailies to lift the cup.
- **Practice**: endless random free kicks.
- **Beat the Keeper**: sudden death, no wall, and the keeper gets sharper with every goal.
- **Target Practice**: 60 seconds, empty net, hit the targets.
- XP, levels, badges, and unlockable balls, kits, trails and stadiums.
- A share card that draws every shot on the goal.

Runs in any modern mobile or desktop browser. No accounts, no trackers, and
nothing loaded from third-party servers.

## How to play

- **Swipe** from the ball toward where you want it to go.
- **Curve your swipe** to bend the shot. Bow left and it bends back right.
- **Swipe faster** for more power. Hard shots fly a little higher.
- Read the **wind** and the **wall**. Walls sometimes jump, so you can go under them.
- Bonus points: top corners, big curlers, rockets, off the post, under the wall.

## Install it like an app

- **Android (Chrome):** open the menu and tap **Install**, or use Chrome's menu → *Add to Home screen*.
- **iPhone (Safari):** tap Share → *Add to Home Screen*.

After the first visit the game works offline. New versions download in the background and apply on the next launch.

## Develop

```bash
npm install
npm run dev      # open the printed URL; the Network URL works on your phone
npm run build    # production build in dist/
npm run check    # balance check: every daily kick must be scoreable
```

## Publishing on GitHub Pages

Every push to `main` builds the site and publishes it with GitHub Actions
(`.github/workflows/deploy.yml`). Before the first deploy can work:

1. **Make the repository public.** Free GitHub accounts can only use Pages on
   public repositories. Go to **Settings → General**, scroll to
   **Danger Zone → Change repository visibility → Public**. (If you have
   GitHub Pro you can keep it private.)
2. **Turn on Pages.** Go to **Settings → Pages**. Under **Build and
   deployment → Source**, choose **GitHub Actions**.
3. **Run the deploy.** Go to the **Actions** tab, open **Deploy to GitHub
   Pages**, and click **Run workflow** (or push any commit to `main`).
4. After a minute the game is live at
   `https://<your-username>.github.io/daily-free-kick/`.
