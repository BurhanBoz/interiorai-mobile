import type { ComponentProps } from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/config/theme";

const U = theme.umber;

/** A round 44pt button in a screen's header — back, and the "…" menu. */
export function HeaderButton({
    icon, label, onPress, tint, selected,
}: {
    icon: ComponentProps<typeof Ionicons>["name"];
    label: string;
    onPress: () => void;
    /** The glyph's colour, when it carries a state (the favourite heart). */
    tint?: string;
    selected?: boolean;
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={selected === undefined ? undefined : { selected }}
            style={{
                width: 44, height: 44, borderRadius: 22,
                backgroundColor: U.surface,
                borderWidth: 1, borderColor: U.lineNeutral,
                alignItems: "center", justifyContent: "center",
            }}
        >
            <Ionicons name={icon} size={18} color={tint ?? U.ink} />
        </Pressable>
    );
}
