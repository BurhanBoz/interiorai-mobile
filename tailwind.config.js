/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      // Light theme (2026-12-21): the values mirror config/theme.ts, which mirrors
      // roomframeai.com's site.css. Class NAMES are unchanged on purpose.
      colors: {
        surface: {
          DEFAULT: "#FAFBF9",
          dim: "#EFF3EE",
          bright: "#FFFFFF",
          tint: "#1E5C47",
          variant: "#E7EDE6",
          "container-lowest": "#FFFFFF",
          "container-low": "#F4F7F3",
          container: "#EFF3EE",
          "container-high": "#E7EDE6",
          "container-highest": "#DEE6DD",
        },
        "on-surface": {
          DEFAULT: "#14201A",
          variant: "#3D4A43",
        },
        background: "#FAFBF9",
        "on-background": "#14201A",
        primary: {
          DEFAULT: "#1E5C47",
          container: "#1E5C47",
          fixed: "#246B53",
          "fixed-dim": "#1E5C47",
          "gradient-start": "#246B53",
          "gradient-mid": "#1E5C47",
          "gradient-end": "#174836",
          dawn: "#246B53",
          midday: "#1E5C47",
          dusk: "#174836",
        },
        "on-primary": {
          DEFAULT: "#FFFFFF",
          container: "#FFFFFF",
          fixed: "#FFFFFF",
          "fixed-variant": "#DCE9E2",
        },
        "inverse-primary": "#9CCDB8",
        secondary: {
          DEFAULT: "#5F6C65",
          container: "#E7EDE6",
          fixed: "#EFF3EE",
          "fixed-dim": "#DEE6DD",
        },
        "on-secondary": {
          DEFAULT: "#FFFFFF",
          container: "#3D4A43",
          fixed: "#14201A",
          "fixed-variant": "#3D4A43",
        },
        tertiary: {
          DEFAULT: "#5F6C65",
          container: "#E7EDE6",
          fixed: "#EFF3EE",
          "fixed-dim": "#DEE6DD",
        },
        "on-tertiary": {
          DEFAULT: "#FFFFFF",
          container: "#3D4A43",
          fixed: "#14201A",
          "fixed-variant": "#3D4A43",
        },
        error: {
          DEFAULT: "#B3402E",
          container: "#F9E3DE",
        },
        "on-error": {
          DEFAULT: "#FFFFFF",
          container: "#7A2114",
        },
        // Semantic status tokens (History, generation progress, etc.)
        status: {
          success: "#1F7A4D",
          warning: "#8A5A00",
          danger: "#B3402E",
          info: "#2B6A99",
        },
        outline: {
          DEFAULT: "#6B776F",
          variant: "#D5DDD4",
          muted: "#6B776F",
        },
        "inverse-surface": "#14201A",
        "inverse-on-surface": "#FAFBF9",
      },
      fontFamily: {
        // Display + headline voice — used sparingly, max 1x/screen
        headline: ["Inter-SemiBold"],
        "headline-bold": ["Inter-Bold"],
        // Body voice — the system default
        body: ["Inter"],
        "body-medium": ["Inter-Medium"],
        "body-semibold": ["Inter-SemiBold"],
        "body-bold": ["Inter-Bold"],
        // Labels / eyebrows — UPPERCASE tracked
        label: ["Inter-Medium"],
        "label-bold": ["Inter-SemiBold"],
        // Monospace — version strings, job IDs
        mono: ["Courier"],
      },
      // 4px grid system — every spacing value is a multiple of 4
      spacing: {
        "0.5": "2px",
        1: "4px",
        1.5: "6px",
        2: "8px",
        2.5: "10px",
        3: "12px",
        3.5: "14px",
        4: "16px",
        5: "20px",
        6: "24px", // standard content padding
        7: "28px",
        8: "32px", // section gap
        9: "36px",
        10: "40px", // major section
        11: "44px", // iOS HIG minimum tap target
        12: "48px", // hero spacing
        13: "52px",
        14: "56px", // button height
        16: "64px",
        20: "80px",
        24: "96px",
        28: "112px",
        32: "128px",
        36: "144px",
        40: "160px",
      },
      borderRadius: {
        none: "0",
        xs: "4px",
        sm: "6px",
        DEFAULT: "8px",
        md: "10px",
        lg: "12px",
        xl: "16px", // cards, primary buttons
        "2xl": "20px",
        "3xl": "24px",
        full: "9999px",
      },
      fontSize: {
        // Editorial display voice (NotoSerif)
        "display-xl": ["48px", { lineHeight: "52px", letterSpacing: "-0.5px" }],
        "display-lg": ["40px", { lineHeight: "44px", letterSpacing: "-0.4px" }],
        "display-md": ["32px", { lineHeight: "38px", letterSpacing: "-0.3px" }],
        "headline-lg": ["28px", { lineHeight: "34px", letterSpacing: "-0.2px" }],
        "headline-md": ["22px", { lineHeight: "28px", letterSpacing: "-0.1px" }],
        "title-lg": ["18px", { lineHeight: "24px" }],
        "title-md": ["16px", { lineHeight: "22px" }],
        // Body (Inter)
        "body-lg": ["16px", { lineHeight: "24px" }],
        "body-md": ["15px", { lineHeight: "22px" }],
        "body-sm": ["14px", { lineHeight: "20px" }],
        // Caption + label — sentence case OR uppercase tracked (sparingly)
        "caption-lg": ["13px", { lineHeight: "18px" }],
        "caption-md": ["12px", { lineHeight: "16px" }],
        "caption-sm": ["11px", { lineHeight: "14px" }],
        // Eyebrow labels — UPPERCASE TRACKED, max 1x/screen
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "1.8px" }],
        "label-sm": ["11px", { lineHeight: "14px", letterSpacing: "1.65px" }],
        "label-xs": ["10px", { lineHeight: "13px", letterSpacing: "1.5px" }],
        // Micro (badges, dense meta)
        "micro-md": ["10px", { lineHeight: "13px", letterSpacing: "1.2px" }],
        "micro-sm": ["9px", { lineHeight: "12px", letterSpacing: "1.8px" }],
      },
      letterSpacing: {
        // Normalized as em-like multiples (per-font computed px values)
        tightest: "-0.5px",
        tighter: "-0.3px",
        tight: "-0.1px",
        normal: "0",
        wide: "0.3px",
        wider: "0.5px",
        widest: "1px",
        // Editorial eyebrow tracks (specific to uppercase labels)
        eyebrow: "1.65px",
        "eyebrow-wide": "2.1px",
      },
      lineHeight: {
        tight: "1.1",
        snug: "1.3",
        normal: "1.5",
        relaxed: "1.6",
        loose: "1.75",
      },
    },
  },
  plugins: [],
};
