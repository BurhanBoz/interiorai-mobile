import { View, Text, type ViewStyle } from "react-native";
import { theme } from "@/config/theme";

/**
 * General-purpose small badge. For tier markers use <TierBadge/>.
 *
 * Variants:
 *   - neutral — quiet muted text on dark (default)
 *   - gold    — gold pill for "POPULAR"-style highlights
 *   - status  — colored dot + label for job statuses (completed, failed…)
 */

export type BadgeTone =
  | "neutral"
  | "gold"
  | "success"
  | "warning"
  | "danger"
  | "info";

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  /** Adds a leading coloured dot. Useful for status rows. */
  dot?: boolean;
  style?: ViewStyle;
}

const TONE_MAP: Record<BadgeTone, { bg: string; fg: string; border: string }> = {
  neutral: {
    bg: "rgba(20,32,26,0.132)",
    fg: theme.color.onSurfaceVariant,
    border: "rgba(20,32,26,0.21)",
  },
  gold: {
    bg: "rgba(30,92,71,0.14)",
    fg: theme.color.goldMidday,
    border: "rgba(30,92,71,0.45)",
  },
  success: {
    bg: "rgba(31,122,77,0.14)",
    fg: theme.color.success,
    border: "rgba(31,122,77,0.4)",
  },
  warning: {
    bg: "rgba(138,90,0,0.14)",
    fg: theme.color.warning,
    border: "rgba(138,90,0,0.4)",
  },
  danger: {
    bg: "rgba(179,64,46,0.14)",
    fg: theme.color.danger,
    border: "rgba(179,64,46,0.4)",
  },
  info: {
    bg: "rgba(43,106,153,0.14)",
    fg: theme.color.info,
    border: "rgba(43,106,153,0.4)",
  },
};

export function Badge({ label, tone = "neutral", dot = false, style }: BadgeProps) {
  const palette = TONE_MAP[tone];
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          alignSelf: "flex-start",
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: theme.radius.pill,
          backgroundColor: palette.bg,
          borderWidth: 1,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {dot ? (
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: palette.fg,
          }}
        />
      ) : null}
      <Text
        style={{
          ...theme.text.caption,
          color: palette.fg,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
