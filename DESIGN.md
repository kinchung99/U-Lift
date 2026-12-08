# U-Lift design guide

One look for everything we make: the app, the dashboard, the diagrams, the posters and the slides.

The style is **inspired by U Mobile's public website** ([u.com.my](https://www.u.com.my) and its [ULTRA5G pages](https://www.u.com.my/en/ultra5g)), because U-Lift is built for the U Mobile network. It is our own design, not U Mobile's brand. **Never use the U Mobile logo**, and keep the disclaimer on public material (see [Brand use](#8-brand-use)).

---

## 1. Colours

<img src="assets/palette.svg" alt="U-Lift colour palette" width="100%">

### Copy-paste tokens

```css
:root {
  /* Brand */
  --ul-orange:       #FF7300;  /* fills, icons, big type, text on dark */
  --ul-orange-deep:  #D35F00;  /* primary buttons (white bold label) */
  --ul-orange-text:  #B84E00;  /* small orange text on white */
  --ul-orange-soft:  #FF9C40;  /* glows, gradients */
  --ul-orange-tint:  #FDF2E4;  /* highlight panels */
  --ul-orange-mist:  #FFF9F1;  /* selected rows, soft cards */

  /* Neutrals */
  --ul-ink:    #2B2B2B;  /* headings */
  --ul-body:   #4D4D4D;  /* body text */
  --ul-muted:  #757575;  /* captions (on white only) */
  --ul-line:   #E6E6E6;  /* borders, dividers */
  --ul-page:   #F5F5F7;  /* app background */
  --ul-white:  #FFFFFF;
  --ul-black:  #0B0B0B;  /* "ULTRA" dark theme */

  /* Status: always with an icon and a word */
  --ul-good:       #0AAC23;  /* ✓ fills, chart bands */
  --ul-good-text:  #087F1C;  /* ✓ pills, small text */
  --ul-watch:      #FBB315;  /* ▲ always with dark text */
  --ul-act:        #DC3C3D;  /* ● fills, chart bands */
  --ul-act-text:   #C62F30;  /* ● pills, small text */
  --ul-out:        #2B2B2B;  /* ✕ out of service */
  --ul-info:       #2F6A9A;  /* info, chart baselines */

  /* Shape and type */
  --ul-radius-card: 16px;
  --ul-radius-pill: 32px;
  --ul-font: "Poppins", "Helvetica Neue", Helvetica, Arial, sans-serif;
}
```

### Three colour rules

1. **Orange means U-Lift, never danger.** Problems use the status colours.
2. **Status never relies on colour alone.** Always show the icon and the word: ✓ Good, ▲ Watch, ● Act now, ✕ Out of service.
3. **Bright orange (#FF7300) is too light for small text on white.** Use *Orange text* (#B84E00) instead. Bright orange is fine for text on black.

### Lift grades

| Grade | Status | Meaning | Pill |
|---|---|---|---|
| A, B | ✓ Good | Normal | `--ul-good-text` fill, white text |
| C | ▲ Watch | Drifting; a fix is planned | `--ul-watch` fill, `--ul-ink` text |
| D | ● Act now | Fix within days | `--ul-act-text` fill, white text |
| E | ✕ Out of service | Lift stopped | `--ul-out` fill, white text |
| — | P0 | Possible entrapment (emergency) | Full-screen dark red alert with a timer |

## 2. Two themes

| | **Light "everyday"** | **Dark "ULTRA"** |
|---|---|---|
| Inspired by | u.com.my home and plan pages | U Mobile's ULTRA5G page |
| Use for | Apps, dashboard, docs, most slides | Posters, thumbnails, title and closing slides |
| Background | White cards on `#F5F5F7` | `#0B0B0B` with a soft orange glow |
| Headline | Ink `#2B2B2B`, bold | White, extra bold, **one keyword in orange** |
| Accent | Orange buttons and links | Orange glow, lines and keywords |
| Feel | Clean, friendly, lots of white space | Bold, high-tech, high contrast |

Example (dark): **Every ride checks the lift.** in white, then **Every repair proves itself.** in orange. See [assets/banner.svg](assets/banner.svg).

## 3. Type

U Mobile uses a custom font we cannot use. We use **[Poppins](https://fonts.google.com/specimen/Poppins)**, which is free and has a similar round, geometric shape.

| Style | Size / weight | Use |
|---|---|---|
| Display | 40–64 px · 800 | Poster and thumbnail headlines, big KPI numbers |
| H1 | 28–32 px · 800 | Page titles |
| H2 | 22–24 px · 700 | Section titles |
| H3 | 17–18 px · 700 | Card titles |
| Body | 15–16 px · 400 · line height 1.5 | Normal text |
| Small | 13 px · 500 | Captions, labels (use Body or Ink colour, not Muted, on grey) |

Write short and plain. One idea per sentence. Notices to residents go out in **BM, English, 中文 and தமிழ்**, and native speakers check them before use.

## 4. Components

| Component | Look |
|---|---|
| **Primary button** | `--ul-orange-deep` fill, white bold label, pill shape (`32px` radius). The label must be **at least 19 px bold**; for smaller labels, fill with `--ul-orange-text`. |
| **Secondary button** | White fill, 1.5 px `--ul-orange` outline, `--ul-orange-text` label, pill shape. Like U Mobile's "Learn More" buttons. |
| **Text link** | `--ul-orange-text`, bold, ending in "›". Example: *See evidence ›* |
| **Card** | White, `16px` radius, 1 px `--ul-line` border, 16–20 px padding, no heavy shadow. |
| **Highlight card** | `--ul-orange-tint` fill with a `--ul-orange-soft` border. Use for "Ride checked ✓" and tips. |
| **Status pill** | Small rounded pill with icon + word (see [Lift grades](#lift-grades)). |
| **Chip / tag** | Outline pill in `--ul-line` (light) or `--ul-orange` (dark). Selected: `--ul-orange` fill with dark text. |
| **KPI tile** | Card with a big number (32–40 px, 800) and a short label under it. |
| **Data label** | Text stays in Ink or Body. Never colour the text to match a chart series. |

See them in use: [residents](assets/screens/residents.png), [technician](assets/screens/technician.png) and [manager](assets/screens/manager.png).

## 5. Charts

- **One series:** orange bars or line. Add a grey baseline at "normal" (1.0×).
- **Health over time:** light status bands behind the line (✓ normal, ▲ watch, ● fix now), with the band names written on the chart.
- **Forecast:** a dashed line plus a label, for example *"reaches fix-now in ~10 days"*.
- **Two or more series:** add a legend, and label the lines directly when there are four or fewer.
- **Never** use two y-axes, rainbow colours or 3D.
- **Made-up data:** write **"Simulated data"** or **"Sample"** on the chart itself.

Example: [assets/door-jolt-trend.svg](assets/door-jolt-trend.svg)

## 6. Diagrams

Taken from the style of U Mobile's own briefing slides:

- Thin **orange line icons**: 2 px stroke, round ends.
- **Orange-outline pills** for stage names.
- **»» chevrons** between stages, flowing left to right.
- White or very light grey background, lots of space.
- Five stages: **In the lift → 5G link → U Mobile ULTRA5G → U-Lift cloud → People who act**.

Example: [assets/system-architecture.svg](assets/system-architecture.svg)

## 7. Posters and thumbnails (hardware / IoT visuals)

For the teammate making the hardware and IoT visuals.

**Sizes**

| Item | Size | Safe margin |
|---|---|---|
| Poster | A2 (420 × 594 mm) or A3 (297 × 420 mm), portrait | 15 mm |
| Video / pitch thumbnail | 1280 × 720 px (16:9) | 64 px |
| Social square | 1080 × 1080 px | 64 px |
| Slide | 1920 × 1080 px | 80 px |

**Recipe (dark ULTRA theme)**

1. A `#0B0B0B` background with a soft orange radial glow behind the hero.
2. **Hero:** a photo or 3D view of the **U-Lift Box** (an exploded view works well) or a lift car glowing in its shaft.
3. **Headline:** 3–6 words, white, extra bold, **one orange keyword**. Examples:
   - *"Lifts that **warn** you first."*
   - *"Every ride **checks** the lift."*
4. **Three or four callouts**, each with a thin orange line pointing to the part: *Raspberry Pi edge AI*, *motion + pressure + sound sensors*, *U Mobile 5G link*, *battery for power cuts*.
5. **A data-flow strip:** Sense »» Send »» Think »» Act.
6. **One real number:** *"8 lift breakdowns in one month at one PPR"* (cite *The Star*, 2025).
7. **Footer:** the U-Lift mark, the text "Built for U Mobile ULTRA5G" (text only, no logo), a QR code to the demo or repo, and the disclaimer in small type.

**Reuse these:** [ulift-box.svg](assets/ulift-box.svg), [wiring.svg](assets/wiring.svg), [placement.svg](assets/placement.svg), [system-architecture.svg](assets/system-architecture.svg), [banner.svg](assets/banner.svg), [ulift-mark.svg](assets/ulift-mark.svg). SVGs scale to any size without blurring.

**Photo tips:** shoot the real box on a dark cloth with one warm side light. Keep the Pi's board and wires visible, because judges like seeing real hardware.

**Thumbnails:** one idea only, large type readable on a phone, and at most 6 words.

## 8. Brand use

- **Our mark:** [assets/ulift-mark.svg](assets/ulift-mark.svg), an orange rounded square with a white lift door and a pulse line. Leave clear space around it of at least half its width. Don't stretch or recolour it.
- **Wordmark:** "U-Lift" with an orange hyphen: U**-**Lift.
- **Do:** write "Built for U Mobile ULTRA5G" or "Runs on U Mobile 5G" as plain text.
- **Don't:** use U Mobile's logo or font, or copy their photos or campaign artwork.
- **Disclaimer** (add to posters, the README and the demo site): *"Hackathon prototype for AI NXT 2026. Not an official U Mobile product."*

## 9. Contrast check (WCAG 2.1)

Checked with the WCAG formula. AA needs **4.5:1** for normal text and **3:1** for large text (≥ 24 px, or ≥ 19 px bold) and for icons and chart shapes.

| Text / shape | Background | Ratio | OK for |
|---|---|---|---|
| Ink `#2B2B2B` | White | 14.2 | All text |
| Body `#4D4D4D` | White | 8.5 | All text |
| Muted `#757575` | White | 4.6 | Small text |
| Muted `#757575` | Page `#F5F5F7` | 4.2 | Large text only, so use Body on grey |
| Orange text `#B84E00` | White | 5.1 | Small text |
| Orange text `#B84E00` | Orange tint `#FDF2E4` | 4.6 | Small text |
| White | Orange deep `#D35F00` | 3.9 | Large / bold button labels only |
| White | Orange `#FF7300` | 2.7 | Don't use for text |
| Orange `#FF7300` | ULTRA black `#0B0B0B` | 7.2 | All text (dark theme) |
| White | ULTRA black `#0B0B0B` | 19.7 | All text |
| White | Good text `#087F1C` | 5.2 | Pills, small text |
| White | Good `#0AAC23` | 3.0 | Icons and chart shapes only |
| Ink `#2B2B2B` | Watch `#FBB315` | 7.8 | Pills, small text |
| White | Act text `#C62F30` | 5.5 | Pills, small text |
| White | Act `#DC3C3D` | 4.4 | Large text, icons, chart shapes |
| White | Info `#2F6A9A` | 5.8 | Small text |
