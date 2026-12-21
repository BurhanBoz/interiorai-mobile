import { I18nManager } from "react-native";
/**
 * Design tokens — the single source of truth for cross-component values
 * that can't be expressed in Tailwind classes alone (shadows, motion
 * durations, icon sizes, animated gradients).
 *
 * Usage:
 *   import { theme } from "@/config/theme";
 *   <View style={theme.elevation.md} />
 *   Animated.timing(v, { duration: theme.motion.base, ... })
 *
 * Rule: if you catch yourself typing a raw hex / duration / px value in a
 * component file, add it here first and reference the token. Discipline is
 * what separates "premium concept" from "premium execution".
 */

import { Easing } from "react-native";

/* ───── Light theme (2026-12-21) ─────
 *
 * The app follows roomframeai.com: daylight on plaster, bottle green for action, one warm
 * note. The values are the site's own tokens (site.css `:root`): page #FAFBF9, band #EFF3EE,
 * white, ink #14201A, body #3D4A43, dim #5F6C65, green #1E5C47 / #174836 / #103427, sun #F2C14E.
 *
 * 🔴 The KEY NAMES are the old ones on purpose (`goldDawn`, `umber`, `onGold`…). Every screen
 * reads its colours through these objects or the Tailwind classes mirrored from them, so
 * changing the values here moved the whole app at once; renaming would have meant touching
 * every file to change one decision. Read `gold*` as "the action colour".
 *
 * Measured (WCAG): ink on page 16.3:1 · body on page 9.0:1 · dim on page 5.4:1, on band 5.0:1 ·
 * green #1E5C47 on page 7.6:1, white on green 7.9:1. Text never goes lighter than `dim`.
 *
 * Anything drawn ON A PHOTOGRAPH does not use these: a photo can be any colour, so pills,
 * labels and scrims over pictures use `umber.photoChrome` / `umber.onPhoto` / `umber.sun`.
 */
export const color = {
  // Surface stack (matches tailwind.config.js)
  surface: "#FAFBF9",
  surfaceContainer: "#EFF3EE",
  surfaceContainerLow: "#F4F7F3",
  surfaceContainerHigh: "#E7EDE6",
  surfaceContainerHighest: "#DEE6DD",

  // The action colour (bottle green). Key names kept from the gold era.
  goldDawn: "#246B53",
  goldMidday: "#1E5C47",
  goldContainer: "#1E5C47",
  goldDusk: "#174836",
  onGold: "#FFFFFF",

  // Text
  onSurface: "#14201A",
  onSurfaceVariant: "#3D4A43",
  onSurfaceMuted: "#5F6C65",

  // Semantic — darkened for a light ground (each ≥ 4.5:1 on page)
  success: "#1F7A4D",
  warning: "#8A5A00",
  danger: "#B3402E",
  info: "#2B6A99",
  /** A pale danger ground and the ink that sits on it (error banners). */
  dangerContainer: "#F9E3DE",
  onDangerContainer: "#7A2114",

  // Outline / dividers
  outline: "#6B776F",
  outlineVariant: "#D5DDD4",
  divider: "rgba(20,32,26,0.10)",

  // Overlays
  scrim: "rgba(20,32,26,0.55)",
  scrimSoft: "rgba(20,32,26,0.35)",
} as const;

/* ───── Signature gradients ───── */
export const gradient = {
  // Primary CTA — the site's green, almost flat
  primary: [color.goldDawn, color.goldMidday] as const,
  primaryDeep: [color.goldContainer, color.goldDusk] as const,
  // Shimmer / loading — a faint ink wash
  shimmer: [
    "rgba(20,32,26,0)",
    "rgba(20,32,26,0.07)",
    "rgba(20,32,26,0)",
  ] as const,
  // Card border — diagonal green-to-transparent
  cardBorder: [
    "rgba(30,92,71,0.28)",
    "rgba(30,92,71,0.06)",
  ] as const,
  // Image caption overlay — darkens the bottom of gallery tiles (sits on photos: stays dark)
  imageCaption: [
    "rgba(20,32,26,0)",
    "rgba(20,32,26,0.72)",
  ] as const,
  // Destructive
  destructive: ["#B3402E", "#96301F"] as const,
  // Muted CTA — the same button shape as the primary, chroma pulled out. PrimaryButton's
  // label is `onGold` (white): white on these is 5.2:1 and 6.3:1.
  mutedCta: ["#66736B", "#58655E"] as const,
} as const;

/* ───── Elevation / shadow scale ─────
 * On a light ground a shadow is a hint, not a slab: ink-tinted and soft, as the site's
 * `--shadow` (0 18px 48px -18px rgba(20,32,26,.22)).
 */
export const elevation = {
  none: {},
  sm: {
    shadowColor: "#14201A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  md: {
    shadowColor: "#14201A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 4,
  },
  lg: {
    shadowColor: "#14201A",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
    elevation: 8,
  },
  // Soft green glow for focused/selected elements
  goldGlow: {
    shadowColor: color.goldMidday,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 0,
  },
  goldGlowSoft: {
    shadowColor: color.goldMidday,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 0,
  },
} as const;

/* ───── Motion tokens ─────
 * One signature timing across the app so every screen transition,
 * press feedback, and reveal feels part of the same product.
 */
export const motion = {
  duration: {
    instant: 80,
    fast: 160,
    base: 240,
    slow: 360,
    glacial: 560,
  },
  stagger: {
    // Delay between sibling reveals on screen mount (header → hero → CTA)
    base: 80,
    comfortable: 120,
  },
  easing: {
    // Signature: material standard (similar to iOS default)
    standard: Easing.bezier(0.4, 0, 0.2, 1),
    // Exits — faster deceleration
    exit: Easing.bezier(0.4, 0, 1, 1),
    // Entrances — slower start, smooth land
    enter: Easing.bezier(0, 0, 0.2, 1),
    // Bouncy — for emphasis moments (purchase success, tier upgrade)
    emphasize: Easing.bezier(0.2, 0, 0, 1),
  },
  spring: {
    // Drawer, bottom sheet — firm but not stiff
    drawer: { damping: 24, stiffness: 220 } as const,
    // Toggle, chip select — snappy
    snappy: { damping: 16, stiffness: 320 } as const,
    // Gentle — count-ups, card morphs
    gentle: { damping: 20, stiffness: 160 } as const,
  },
} as const;

/* ───── Corner radii ─────
 * Four steps, nothing else. The audit (2026-08-07) counted FOURTEEN distinct
 * radii in use — 8/10/12/14/16/18/20/22/24 all appearing within a few screens
 * of each other. The eye cannot name that difference but it reads it as
 * hand-made rather than designed, which is the opposite of the brief.
 *
 * Mapping is gentle and upward (softer, never sharper):
 *   8,10,12 → sm · 14,16,18 → md · 20,22,24 → lg · 999,9999 → pill
 *
 * Hairline values (1–4) are deliberately NOT in the scale: they belong to
 * progress bars and stroke caps, not to surfaces, and rounding those to 10
 * would visibly deform them.
 */
export const radius = {
  /** Chips, inputs, small controls. */
  sm: 10,
  /** Elements inside a card — thumbnails, inline media, nested tiles. */
  md: 16,
  /** Cards, sheets, modals — the product's signature softness. */
  lg: 22,
  /** Fully round: pills, avatars, badges. */
  pill: 999,
} as const;

/* ───── Spacing ─────
 * The page gutter is the single most visible consistency tell: when it
 * changes between screens, content shifts sideways during navigation. The
 * audit found seven different values, including a lone `paddingHorizontal: 25`
 * that is plainly a typo — and looked exactly like one.
 */
export const space = {
  /** THE page gutter. Every screen's horizontal padding is this value. */
  gutter: 24,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
} as const;

/* ───── Icon sizes ───── */
export const iconSize = {
  xs: 12,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
  "2xl": 40,
} as const;

/* ───── Tap targets ───── */
export const tapTarget = {
  // iOS HIG minimum
  min: 44,
  comfortable: 48,
} as const;

/* ───── Type scale ─────
 * EIGHT steps. Not nine, not sixteen. Every piece of text in the app resolves
 * to one of these, and a raw `fontSize:` in a component file is a bug.
 *
 * ── Why this was rewritten (audit 2026-08-07) ──
 * The previous scale had sixteen steps and **zero** references: `theme.text.*`
 * appeared nowhere in 46 screens. Components carried 447 hand-written
 * `fontSize` values across 24 distinct sizes — including 9.5, 12.5 and 14.5,
 * which exist in no design system anywhere and are simply someone nudging a
 * number until it looked right. The same role rendered at five different
 * sizes: the screen title was 36pt in review, 34 in upload, 32 in studio, 30
 * in options, 28 in onboarding. Nobody can name that difference; everybody
 * feels it, as "hand-made" rather than "designed".
 *
 * ── How the anchors were chosen ──
 * Each step sits at the median of an observed cluster, then rounds DOWN.
 * Downward is deliberate: shrinking text can never introduce a new line wrap,
 * so the migration cannot break a layout it wasn't already breaking. It also
 * serves the compactness half of the brief. The single exception is `caption`,
 * which pulls 9–11pt body copy UP to 12 — the audit found 48% of all text at
 * or below 12.5pt, and sub-12 sentence-case copy is where "dense" comes from.
 *
 * ── Two voices ──
 * NotoSerif carries the editorial voice (hero → title). Inter carries the UI
 * voice (subtitle → label). A step's family is part of the step: overriding
 * `fontFamily` next to one of these spreads re-opens the exact drift this
 * scale closes.
 *
 * ── Tracking ──
 * Only `label` is tracked, and at 1.4 rather than the old 1.65–2.0. Wide
 * tracking on 9pt uppercase reads as an airline boarding pass; the brief is
 * a design magazine.
 *
 * Usage — spread it, never copy values out of it:
 *   <Text style={{ ...theme.text.body, color: theme.color.onSurfaceVariant }}>
 */
export const text = {
  /** Hero numerals and landing statements. One per screen, at most. */
  hero: {
    fontFamily: "Inter-SemiBold",
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -1.3,
  },
  /** Screen title. Absorbs the old 28/30/32/34/36 spread. */
  display: {
    fontFamily: "Inter-SemiBold",
    fontSize: 27,
    lineHeight: 32,
    letterSpacing: -0.8,
  },
  /** Section heading within a screen. Absorbs 20/21/22/24/26. */
  headline: {
    fontFamily: "Inter-SemiBold",
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.5,
  },
  /** Card title in the editorial voice — the FeatureCard register. 17/18/19. */
  title: {
    fontFamily: "Inter-SemiBold",
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  /** Emphasised UI text: list-row titles, field labels, button-adjacent. 15–18 sans. */
  subtitle: {
    fontFamily: "Inter-SemiBold",
    fontSize: 15,
    lineHeight: 21,
  },
  /** Primary body copy. Line-height is generous on purpose — that IS "soft". */
  body: {
    fontFamily: "Inter",
    fontSize: 14,
    lineHeight: 21,
  },
  /** Secondary copy, helper text, metadata. The floor for sentence case. */
  caption: {
    fontFamily: "Inter",
    fontSize: 12,
    lineHeight: 17,
  },
  /** THE uppercase label. If a second uppercase style appears, delete it. */
  label: {
    fontFamily: "Inter-SemiBold",
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 1.4,
    textTransform: "uppercase" as const,
  },
} as const;

/* ───── The v2 palette — light since 2026-12-21 ─────
 *
 * Still exported as `umber` (ninety files say `theme.umber`); the values are the website's.
 * `ground` is the page, `surface` the quieter band that cards, inputs and photo placeholders
 * sit on, `sheetSurface` white for anything that rises over the page.
 *
 * 🔴 Measured, not picked: `ink` on `ground` 16.3:1, `inkMuted` 5.4:1 (5.0:1 on `surface`),
 * `accent` 7.6:1, `buttonInk` on `buttonFill` 7.9:1. Lightening `inkMuted` costs AA.
 *
 * `photoChrome`, `onPhoto` and `sun` are deliberately NOT theme colours. Pills and labels that
 * sit on top of a photograph have to work on any photograph, so they carry their own dark
 * fill, white ink and warm highlight rather than a token that assumes a known background.
 */
export const umber = {
  ground: "#FAFBF9",
  surface: "#EFF3EE",
  sheetSurface: "#FFFFFF",
  ink: "#14201A",
  inkMuted: "#5F6C65",
  accent: "#1E5C47",
  accentBright: "#174836",
  buttonFill: "#1E5C47",
  buttonInk: "#FFFFFF",
  lineAccent: "rgba(30,92,71,0.18)",
  lineNeutral: "rgba(20,32,26,0.10)",
  productPlate: "#FFFFFF",
  overlayScrim: "rgba(20,32,26,0.45)",
  sheetScrim: "rgba(20,32,26,0.45)",
  /** Pills over photography. Pair with `photoChromeBorder`, write on them with `onPhoto`. */
  photoChrome: "rgba(20,32,26,0.62)",
  photoChromeBorder: "rgba(255,255,255,0.2)",
  /** Ink on a photograph or on `photoChrome`. */
  onPhoto: "#FFFFFF",
  /** The light pill over a photograph (the site's "After" tag); write on it with `ink`. */
  photoPlate: "rgba(255,255,255,0.92)",
  /** The one warm note: NEW / PRO marks, a highlight on a photograph. Ink on it is `ink`. */
  sun: "#F2C14E",
  /** White, for a card that must lift off `surface`. */
  white: "#FFFFFF",
  /** Pressed / deepest green. */
  accentDeep: "#103427",
  /** The darkening under a label that sits on a photograph (top → bottom). */
  photoShade: ["rgba(20,32,26,0)", "rgba(20,32,26,0.78)"] as readonly [string, string],
} as const;

/* ───── v2 type scale ─────
 *
 * The v1 scale above is eight steps and forbids raw `fontSize` in components.
 * The redesign spec fixes exact sizes per element, which would otherwise mean
 * exactly the raw values that rule exists to prevent — so they live here as
 * tokens instead. Both scales are valid; v2 is for redesigned screens.
 *
 * 🔴 Faces reverted to NotoSerif + Inter on 2026-09-19, one day after the
 * switch to Instrument Serif + Archivo. Founder call on how it read.
 *
 * The files were not at fault — metrics, hinting and gasp all checked out.
 * They simply sit differently: Archivo carries 878/-210 on a 1000 em, Inter
 * 1984/-494 on 2048, so at the same point size Archivo renders smaller and
 * tighter. The spec's SIZES, line heights and tracking are unchanged; only
 * the faces moved back.
 *
 * assets/fonts/InstrumentSerif-*.ttf and Archivo-*.ttf are still in the repo
 * and no longer required(), so they do not ship. Coming back is this map plus
 * six lines in app/_layout.tsx.
 */
/**
 * Harf aralığı — RTL'de sıfır.
 *
 * <p>🔴 Arap alfabesi BİTİŞİK yazılır: harfler komşularına bağlanır ve
 * aralarına boşluk koymak kelimeyi kopartır. Latin tipografisinde "tracking"
 * bir vurgu aracıdır, Arapça'da ise okunaklılığı bozan bir hatadır.
 * 2026-09-20'de simülatörde Arapça paywall'da görüldü: "أسبوعي" ekranda
 * "أسـبـوعـي" gibi, harfleri ayrılmış hâlde çiziliyordu.
 *
 * <p>Tek yerden çözülüyor çünkü sorun tek tek ekranlarda değil ölçeğin
 * kendisinde: kicker, tier, button ve brand'in hepsi pozitif tracking
 * taşıyor. I18nManager.isRTL modül yüklenirken zaten kesinleşmiş oluyor
 * (forceRTL bir sonraki açılışta etkili), yani burada okumak güvenli.
 *
 * <p>NEGATİF değerlere dokunulmuyor: onlar başlıklardaki optik sıkılaştırma
 * ve serif başlıkta Arapça'yı bozmuyor.
 */
export const track = (v: number) => (v > 0 && I18nManager.isRTL ? 0 : v);

export const v2 = {
  /** Onboarding headline. */
  displayXL: { fontFamily: "Inter-SemiBold", fontSize: 40, lineHeight: 42, letterSpacing: -1.5 },
  /** Paywall headline; the Settings credit numeral also uses 44. */
  displayL: { fontFamily: "Inter-SemiBold", fontSize: 33, lineHeight: 36, letterSpacing: -1.1 },
  /** Gallery title. */
  displayM: { fontFamily: "Inter-SemiBold", fontSize: 31, lineHeight: 35, letterSpacing: -1 },
  /** Section headers, sheet titles, the account name. */
  displayS: { fontFamily: "Inter-SemiBold", fontSize: 24, lineHeight: 29, letterSpacing: -0.7 },
  /** Prices. */
  price: { fontFamily: "Inter-SemiBold", fontSize: 26, lineHeight: 30, letterSpacing: -0.6 },
  /** "Put this sofa in your room". */
  displayXS: { fontFamily: "Inter-SemiBold", fontSize: 19, lineHeight: 24, letterSpacing: -0.4 },
  /** Onboarding body. */
  body: { fontFamily: "Inter", fontSize: 16, lineHeight: 23 },
  /** Primary button labels. */
  button: { fontFamily: "Inter-SemiBold", fontSize: 16, letterSpacing: 0 },
  /** Feature tile labels, plan tier labels. */
  tile: { fontFamily: "Inter-Bold", fontSize: 12.5, lineHeight: 16 },
  tier: { fontFamily: "Inter-Bold", fontSize: 12, letterSpacing: track(1.6), textTransform: "uppercase" as const },
  /** List rows, chips, style labels. */
  row: { fontFamily: "Inter-SemiBold", fontSize: 13, lineHeight: 18 },
  rowQuiet: { fontFamily: "Inter", fontSize: 12.5, lineHeight: 17 },
  /** Screen kickers. */
  kicker: { fontFamily: "Inter-SemiBold", fontSize: 11.5, letterSpacing: track(2.2), textTransform: "uppercase" as const },
  /** The brand lockup — wider tracking than a kicker. */
  brand: { fontFamily: "Inter-SemiBold", fontSize: 11.5, letterSpacing: track(2.6), textTransform: "uppercase" as const },
  /** Captions, dimensions, tab labels. 10.5 is the floor; nothing goes below. */
  caption: { fontFamily: "Inter", fontSize: 11, lineHeight: 15 },
  captionStrong: { fontFamily: "Inter-SemiBold", fontSize: 10.5, lineHeight: 14 },
} as const;

/* ───── v2 geometry ─────
 * Every redesigned screen must fit 393 x 852 with no vertical scroll. These
 * are the fixed chrome heights that budget is measured against.
 */
export const v2Layout = {
  statusBar: 52,
  tabBar: 78,
  gutterWide: 20,
  gutterNarrow: 18,
  radius: { card: 22, button: 100, tile: 18, inline: 14, thumb: 12, pill: 100, sheet: 28 },
} as const;

export const theme = {
  color,
  umber,
  v2,
  v2Layout,
  gradient,
  elevation,
  motion,
  radius,
  space,
  iconSize,
  tapTarget,
  text,
} as const;

export type Theme = typeof theme;
