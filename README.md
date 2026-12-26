# claude-widget-fitness-dashboard

My endurance training on the iPhone Home Screen, without a cloud of my own. The widget answers four questions:

- **How hard was the week?** Icon and TSS for each day, plus the number of hard sessions
- **Am I sticking to 80/20?** Easy % per week in green, yellow or red
- **When is the next rest week due?** 3:1 rhythm, 2:1 rhythm or off
- **Is my running distance growing too fast?** Last 7 days against an upper limit

<img src="docs/widget.svg" width="380" alt="Training Check in the extra large size, with sample data">

*Sample data, not real values.*

## How it works

```mermaid
flowchart TD
    W["iPhone widget<br/>asks for data"] -->|"Tailscale Serve,<br/>tailnet only"| S
    subgraph P[" "]
        S["<b>Raspberry Pi</b><br/>trainings_widget.py"] --> C{"Saved answer younger<br/>than 1 min?"}
        N["Summarize 20 weeks"] --> J[("training.json<br/>saved answer")]
        C -->|yes| J
    end
    G["Garmin watch"] -->|"after each session"| I["Intervals.icu<br/>TSS and heart rate zones"]
    C -->|"no: fetch with API key"| I
    I --> N
    J --> R["iPhone widget<br/>shows Training Check"]
```

The Pi works only when the widget asks. It fetches the last 20 weeks and turns them into a small answer with daily and weekly values, without names, places or routes. It saves that answer as `training.json` and reuses it for 1 minute, or as a fallback if Intervals.icu does not respond. The widget sees only this answer, and the API key stays on the Pi.

### From session to icon

```mermaid
flowchart TD
    A["Session"] --> K{"Strength training?"}
    K -->|yes| GYM["Barbell<br/>does not count towards TSS"]
    K -->|no| H{"At least 10 min in Z4–Z5?<br/>5 min if the name says intervals"}
    H -->|yes| V{"VO2max in the name<br/>or more Z5 than Z4?"}
    V -->|yes| VO["Flame: VO2max"]
    V -->|no| TH["Lightning: Threshold"]
    H -->|no| T{"At least 25 min in Z3 or above<br/>and 25% of the time?"}
    T -->|yes| TE["Gauge: Tempo"]
    T -->|no| E["Feather: Easy"]
```

Each day shows the icon of its hardest session. The column behind it is the day's TSS, and a full cell means 100 or more. A mini icon at the bottom left shows running or cycling.

### From weeks to rest

```mermaid
flowchart LR
    W["Weekly TSS"] --> R{"Well below the average<br/>of the last 3 load weeks?"}
    R -->|yes| P["Rest week<br/>counter back to 0"]
    R -->|no| B["Load week<br/>counter + 1"]
    P --> Z{"Has the counter<br/>reached the rhythm?"}
    B --> Z
    Z -->|"yes: 3 for 3:1, 2 for 2:1"| N["Rest next week<br/>target 65%"]
    Z -->|no| L["Keep loading<br/>target rises slightly"]
```

**When the volume goes up**, for example in summer: the weekly target follows the average of the last 3 load weeks, so it takes about 3 weeks to catch up. The rest week depends only on the number of weeks. A sudden jump in TSS does not bring it forward.

## Structure

| Folder | Contents |
|---|---|
| `pi/` | Python script and systemd socket for the Raspberry Pi |
| `widget/` | Claude widget "Training Check" for iPhone and iPad |
| `html/` | Standalone HTML page with calendar, load wave and 80/20 |
| `docs/` | Image for this README |

Real training data and the API key do not belong in this repo, see `.gitignore`.

## Raspberry Pi

Needs only Python 3, no packages. You get the API key from Intervals.icu, in the settings under "Developer Settings".

On the Pi, enter the key without showing it:

```bash
mkdir -p ~/.config/trainings-widget ~/.local/lib/trainings-widget ~/.config/systemd/user && umask 077 && read -rs k && printf %s "$k" > ~/.config/trainings-widget/intervals.key
```

Copy the files from this repo to the Pi. The script finds the Pi through Tailscale, turns the service on and sends a test request. Use it for later changes too. It expects the Pi to be called `raspberry` in your tailnet and SSH access with a key as `raspberry.local`. Change both names in the script if yours differ:

```bash
./pi/deploy.sh
```

The first time, let the service run without a login on the Pi:

```bash
loginctl enable-linger
```

Share it in the tailnet, without Funnel:

```bash
sudo tailscale serve --bg --set-path /training.json http://127.0.0.1:8791
```

`/training.json` is only the address the widget asks for, not a shared file. Nothing runs in between: systemd listens on `127.0.0.1:8791` and starts the script for each request. If Intervals.icu does not answer within 7 seconds, you get the last good data.

Check that everything is running:

```bash
systemctl --user status trainings-widget.socket --no-pager; curl -s http://127.0.0.1:8791/ | head -c 200
```

## Widget

**Use it with Claude:** download `training-check-widget.zip` from the [latest release](https://github.com/lennartblom/claude-widget-fitness-dashboard/releases/latest) and follow [INSTALL.md](widget/INSTALL.md). It has a ready-made prompt that puts your own Pi address into the widget. Set up the Raspberry Pi first.

`widget/widget.js` is the whole widget, and `widget/widget.json` holds its name and the allowed hosts. Replace the placeholder `raspberry.your-tailnet.ts.net` in both files with the address of your own Pi.

It is a Claude widget, not an app project of its own: changes are uploaded in Claude. A change made only in this repo does not reach the iPhone. Checking the widget creates preview images and `replies.json` (a real response from the Pi) in `widget/`, and `.gitignore` keeps them out of the repo. Tailscale must be turned on on the iPhone.

## HTML page

```bash
python3 html/build.py --demo
```

`--demo` uses sample data. Without `--demo`, the script fetches real data over SSH through the Pi. The result is `html/trainings-check.html`, which does not update itself. The page itself is in German.

## Rules

| Value | How it is calculated |
|---|---|
| Hard session | from 10 min in Z4–Z5, or from 5 min if the name says intervals |
| VO2max instead of Threshold | by name (30/15, Rønnestad, Hill …) or if Z5 is longer than Z4 |
| Tempo | from 25 min in Z3 or above and at least 25% of the time |
| Easy % | share of Z1–Z2 in the week, commutes included. Green from 80, yellow from 70, otherwise red |
| Total, Base | all endurance hours of the week, and those in Z1–Z2 below, with commutes, without strength. Rounded to quarter hours, from 10 h to full hours |
| Rest week | TSS at most 78% of the average of the last 3 load weeks, or at most 60% right after a rest week |
| Rest button | 3:1, 2:1 or off. The rest target is 65% of the load weeks |
| Running limit | 7-day distance against 1.3 times the weekly average of the 4 weeks before |
| Form | Fitness (42 days) minus Fatigue (7 days), endurance only |
| Strength | shown, but not counted anywhere. The barbell is filled from 5 t |
| Feather | easy day, filled from 40 TSS |

The running limit is a rule of thumb, not medical advice.

Garmin and the Garmin logo are trademarks of Garmin. This project is not affiliated with Garmin.

## License

MIT, see [LICENSE](LICENSE).
