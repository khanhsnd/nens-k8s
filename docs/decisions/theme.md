# Theme

The semantic palette, and the contrast the two themes are held to.

### Colours are solved against the backgrounds, not picked

Every foreground token in `styles/global.css` is measured against all four panel
backgrounds — `base`, `surface`, `raised`, `overlay` — and set to the value that clears its target on
the *worst* of them. `raised` in light and `overlay` in dark are those worst cases, which is why a
colour that looks fine on white can still be wrong.

The targets:

| Token | Ratio | Because |
| --- | --- | --- |
| `text` | 12:1 | body copy, and the one thing read for minutes at a time |
| `muted` | 7.5:1 | secondary copy, still prose |
| `faint`, `accent`, `ok`, `warn`, `danger`, `info` | 5:1 | labels and status, over AA's 4.5 so a tint or an overlay cannot push them under |
| `line` | ~1.05:1 | a hairline, and deliberately not a readable ratio — see below |
| `line-strong` | ~1.3:1 | outlines and hover, a step up from `line` and no more |
| `ansi-*` | 4.6:1 | a log line is prose too |

The method, when one of these has to move again: keep the hue and the saturation, walk the HSL
lightness, and stop at the first value clearing the target against every background. Picking a hex by
eye is what produced the palette this replaced. Changing a *background* invalidates half the table, so
that is the expensive edit, not changing a foreground.

### The borders are held far under WCAG on purpose

WCAG 1.4.11 wants 3:1 on the outline of a control, and `line` was briefly set there, then at 1.5:1.
Both were rejected on sight. `line` is the default border for the whole app, so the ratio does not
land on a few inputs — it lands on every divider between every panel, at full opacity, running the
length of the window. At 3:1 the app read as a spreadsheet; even at 1.5:1 it read as coarse.

So these two are set by eye against how *long* the stroke is, not by any ratio, and they are now
lighter than the palette originally shipped with. Everything else in the table went the other way at
the same time — this is a deliberate split, not an oversight: the contrast belongs on the text.

What makes a control findable here is its fill — `bg-base` inside a `bg-surface` panel — with the
border only closing the shape, and focus moving to `border-accent/60`, which is well clear. Anyone
raising these again should judge it on the sidebar and the tab bar, not on an input in isolation,
because those are what the number actually costs.

### The 16 ANSI colours are a second palette

They are not `ok`/`warn`/`danger` under another name and must not be folded into them: a logger asks
for "cyan" meaning cyan. They keep their identity and only move far enough to clear 4.6:1 — a code
that already passes is left exactly as it was. See [logs.md](logs.md) for how a line reaches them.
