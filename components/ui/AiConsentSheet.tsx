import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, Linking, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { theme } from "@/config/theme";

const PRIVACY_URL = "https://roomframeai.com/privacy";

const SHORT = ["summary"] as const;
/** "Details" swaps the short text for this one; it says everything the short one does. */
const FULL = ["body_what", "body_who", "body_privacy"] as const;

/**
 * AI-processing consent sheet (App Store Guideline 5.1.2(i)).
 *
 * <p>Mounted once at the root layout; visibility is driven by
 * {@link useAiConsentStore}. Appears right before the FIRST photo pick,
 * links the Privacy Policy, and blocks the upload until the user explicitly
 * agrees. Declining just dismisses — the flow that asked receives
 * {@code false} and stops.
 *
 * <p>Two sentences first, the rest behind "Details" (5.0.0 build 148): what is
 * sent, every company it goes to with its country, and what is never sent. That
 * is what the permission is about, so none of it may move under "Details";
 * company names in full, what each one does and how to withdraw are there.
 */
export function AiConsentSheet() {
    const { t } = useTranslation();
    const visible = useAiConsentStore((s) => s.visible);
    const accept = useAiConsentStore((s) => s.accept);
    const decline = useAiConsentStore((s) => s.decline);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (visible) setOpen(false);
    }, [visible]);

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={decline}
        >
            <View
                style={{
                    flex: 1,
                    backgroundColor: theme.umber.sheetScrim,
                    justifyContent: "flex-end",
                }}
            >
                <View
                    style={{
                        margin: 16,
                        marginBottom: 32,
                        borderRadius: 28,
                        backgroundColor: theme.umber.sheetSurface,
                        borderWidth: 1,
                        borderColor: "rgba(30,92,71,0.35)",
                        paddingHorizontal: theme.space.gutter,
                        paddingTop: 26,
                        paddingBottom: 22,
                        maxHeight: "86%",
                    }}
                >
                    {/* Only the text scrolls. The buttons sit below the scroll, so the
                        choice is on screen however long the copy runs — a longer
                        language or a larger text size moves the text, never the
                        buttons. */}
                    <ScrollView style={{ flexGrow: 0 }} bounces={false}>
                        {/* Icon + title */}
                        <View
                            style={{
                                width: 46,
                                height: 46,
                                borderRadius: theme.radius.lg,
                                backgroundColor: "rgba(30,92,71,0.1)",
                                borderWidth: 1,
                                borderColor: "rgba(30,92,71,0.35)",
                                alignItems: "center",
                                justifyContent: "center",
                                marginBottom: 16,
                            }}
                        >
                            <Ionicons
                                name="shield-checkmark-outline"
                                size={22}
                                color={theme.color.goldMidday}
                            />
                        </View>
                        <Text
                            style={{
                                ...theme.text.headline,
                                color: theme.color.onSurface,
                                marginBottom: 12,
                              }}
                        >
                            {t("ai_consent.title")}
                        </Text>

                        {(open ? FULL : SHORT).map((part) => (
                            <Text
                                key={part}
                                style={{
                                    ...theme.text.body,
                                    color: theme.color.onSurfaceVariant,
                                    marginBottom: 12,
                                }}
                            >
                                {t(`ai_consent.${part}`)}
                            </Text>
                        ))}

                        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 22, rowGap: 10, marginTop: 2 }}>
                            {!open && (
                                <TextLink
                                    label={t("ai_consent.details")}
                                    icon="chevron-down"
                                    onPress={() => setOpen(true)}
                                />
                            )}
                            <TextLink
                                label={t("ai_consent.privacy_link")}
                                icon="open-outline"
                                onPress={() => Linking.openURL(PRIVACY_URL)}
                            />
                        </View>
                    </ScrollView>

                    <View style={{ paddingTop: 20 }}>
                        {/* Accept — gold gradient, unmistakably the primary action */}
                        <Pressable onPress={accept} accessibilityRole="button">
                            <LinearGradient
                                colors={theme.gradient.primary}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={{
                                    height: 50,
                                    borderRadius: theme.radius.md,
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <Text
                                    style={{
                                        ...theme.text.subtitle,
                                        color: theme.color.onGold,
                                      }}
                                >
                                    {t("ai_consent.accept")}
                                </Text>
                            </LinearGradient>
                        </Pressable>

                        <Pressable
                            onPress={decline}
                            accessibilityRole="button"
                            style={{
                                height: 46,
                                marginTop: 10,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Text
                                style={{
                                    ...theme.text.body,
                                    color: theme.color.onSurfaceMuted,
                                  }}
                            >
                                {t("ai_consent.decline")}
                            </Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

function TextLink({ label, icon, onPress }: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            hitSlop={10}
            style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
        >
            <Text
                style={{
                    ...theme.text.subtitle,
                    color: theme.color.goldMidday,
                    textDecorationLine: "underline",
                }}
            >
                {label}
            </Text>
            <Ionicons name={icon} size={13} color={theme.color.goldMidday} />
        </Pressable>
    );
}
