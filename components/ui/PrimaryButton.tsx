import { Pressable, Text, View, ActivityIndicator, ViewStyle } from "react-native";
import { theme } from "@/config/theme";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";

/**
 * The primary call-to-action used across the app. Since the light theme (2026-12-21) it is
 * the website's button: a green pill with a white sentence-case label.
 *
 * Visual contract:
 *   - height 56, fully round
 *   - the action green, almost flat (theme.gradient.primary)
 *   - label Inter-SemiBold 16, white (theme.color.onGold)
 *   - right-aligned caret icon (overrideable)
 *   - scale 0.98 on press for tactile feedback
 *
 * Use this for every primary call-to-action so the app reads as one product.
 * If you need a secondary look (outline / text-only) don't override here —
 * build a sibling component instead.
 */
type IconName = ComponentProps<typeof Ionicons>["name"];

interface PrimaryButtonProps {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
    /** Right-side icon. Pass `null` to hide completely. Defaults to arrow-forward. */
    icon?: IconName | null;
    /** Put the icon on the left and hide the default right icon. */
    leftIcon?: IconName;
    /** Extra margin/width overrides. Avoid overriding the visual contract here. */
    style?: ViewStyle;
    /** Rare override for the accent palette (e.g. destructive — red). Default stays. */
    colors?: readonly [string, string];
    /** Slot for custom content above the label (e.g. sub-label). */
    children?: ReactNode;
}

const DEFAULT_COLORS: readonly [string, string] = [theme.color.goldDawn, theme.color.goldMidday];

export function PrimaryButton({
    label,
    onPress,
    disabled = false,
    loading = false,
    icon = "arrow-forward",
    leftIcon,
    style,
    colors = DEFAULT_COLORS,
    children,
}: PrimaryButtonProps) {
    const isDisabled = disabled || loading;

    return (
        <Pressable
            onPress={onPress}
            disabled={isDisabled}
            style={({ pressed }) => ({
                opacity: isDisabled ? 0.55 : 1,
                transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
                ...style,
            })}
        >
            <LinearGradient
                colors={colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    height: 56,
                    borderRadius: theme.radius.pill,
                    paddingHorizontal: theme.space.gutter,
                }}
            >
                <View className="flex-row items-center flex-1" style={{ gap: 12 }}>
                    {leftIcon && <Ionicons name={leftIcon} size={20} color={theme.color.onGold} />}
                    <View style={{ flex: 1 }}>
                        {children}
                        <Text
                            numberOfLines={1}
                            style={{
                                ...theme.v2.button,
                                color: theme.color.onGold,
                              }}
                        >
                            {label}
                        </Text>
                    </View>
                </View>
                {loading ? (
                    <ActivityIndicator color={theme.color.onGold} />
                ) : icon && !leftIcon ? (
                    <Ionicons name={icon} size={20} color={theme.color.onGold} />
                ) : null}
            </LinearGradient>
        </Pressable>
    );
}

export default PrimaryButton;
