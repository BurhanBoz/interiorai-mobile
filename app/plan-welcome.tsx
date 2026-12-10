import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { theme } from "@/config/theme";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useCreditStore } from "@/stores/creditStore";
import { useStudioStore } from "@/stores/studioStore";
import { planTier } from "@/utils/planTier";
import { track } from "@/services/analytics";
import { listJobs } from "@/services/jobs";

const U = theme.umber;

/** Paywalls opened as the first screen: there is nothing behind them to go back to. */
const ENTRY_SOURCES = new Set(["ONBOARDING", "APP_OPEN"]);

/**
 * Right after a purchase (2.0.0).
 *
 * <p>Until 1.7.1 the paywall simply closed: the person landed back where they
 * were and had to start again the thing they had just paid to do. In
 * September three of four weekly buyers turned auto-renew off the next day,
 * and one hit the credits wall minutes after paying. This screen confirms the
 * purchase, shows the wallet, and puts them back into the exact task that
 * opened the paywall — one tap. Kept plain on purpose (owner, 26 Sep): no
 * "≈ designs or videos", no feature list.
 *
 * <p>The number is the whole wallet, not the plan's allowance: credits left
 * from a pack stay and are added to it.
 *
 * <p>No prompt of any kind appears in this visit (postPurchaseStore keeps the
 * rating, push and offer asks quiet), so nothing competes with it.
 */
export default function PlanWelcomeScreen() {
    const { t } = useTranslation();
    const params = useLocalSearchParams<{ source?: string; plan?: string }>();
    const source = typeof params.source === "string" ? params.source.toUpperCase() : "";
    const boughtCode = typeof params.plan === "string" ? params.plan : "";

    const subscription = useSubscriptionStore((s) => s.subscription);
    const balance = useCreditStore((s) => s.balance);
    const fetchBalance = useCreditStore((s) => s.fetchBalance);
    const setMode = useStudioStore((s) => s.setMode);

    // The webhook can land a moment after the purchase call returns; read the
    // wallet again rather than show a number from before the purchase.
    useEffect(() => {
        fetchBalance().catch(() => {});
        track("plan_welcome_viewed", { source, plan: boughtCode });
    }, []);

    // 4.2.0 — what a buyer got, in their own room: the photo they last designed, where every style
    // they make of it sits side by side (my-room "Versions").
    const [roomFileId, setRoomFileId] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        listJobs(0, 10).then((page) => {
            const done = page.content.find((j) => j.status === "COMPLETED" && !j.parentJobId && j.inputFile?.id);
            if (!cancelled && done?.inputFile?.id) setRoomFileId(done.inputFile.id);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, []);

    const isPack = boughtCode.startsWith("CREDITS");
    const tier = isPack ? planTier(subscription?.planCode) : planTier(boughtCode);
    const credits = balance ?? 0;
    // A pack makes the account a customer: everything it has made is served without the watermark.
    const clean = isPack || subscription?.watermark === false;

    const title = isPack
        ? t("plan_welcome.title_pack")
        : tier === "PRO" ? t("plan_welcome.title_pro") : t("plan_welcome.title_base");

    const entry = ENTRY_SOURCES.has(source);
    const primary = () => {
        track("plan_welcome_continue", { source, entry });
        // dismissTo, not replace: replace stacks a second tab navigator when the tabs
        // are already below (utils/tabNavigation). With nothing below it replaces.
        if (entry) router.dismissTo("/(tabs)/studio" as never);
        else router.back();
    };

    /**
     * A tool needs a room. Straight to the composer it opened on an empty frame (TestFlight,
     * 5 Oct), so the choice goes to the studio, which opens the photo library and then the tool
     * (studio `intent`).
     */
    const openMode = (mode: string) => {
        track("plan_welcome_try", { mode });
        setMode(mode as never);
        router.dismissTo({ pathname: "/(tabs)/studio", params: { intent: mode } } as never);
    };

    const tries: { key: string; icon: keyof typeof Ionicons.glyphMap; label: string; sub?: string; onPress: () => void }[] = [];
    if (roomFileId) {
        tries.push({
            key: "room", icon: "albums-outline", label: t("gallery.another_style_on_room"),
            onPress: () => {
                track("plan_welcome_try", { mode: "ROOM_STYLES" });
                router.dismissTo("/(tabs)/studio" as never);
                router.push(`/my-room/${roomFileId}` as never);
            },
        });
    }
    if (!isPack || tier !== "FREE") {
        tries.push({
            key: "video", icon: "film-outline", label: t("plan_welcome.try_video"),
            sub: t("plan_welcome.try_video_sub", { cta: t("result.video_cta") }),
            onPress: () => { track("plan_welcome_try", { mode: "ROOM_VIDEO" }); router.dismissTo("/(tabs)/gallery" as never); },
        });
    }
    tries.push({
        key: "empty", icon: "cube-outline", label: t("studio.mode_empty_room"),
        onPress: () => openMode("EMPTY_ROOM"),
    });
    if (tier === "PRO") {
        tries.push({
            key: "style", icon: "color-wand-outline", label: t("studio.mode_style_transfer"),
            onPress: () => openMode("STYLE_TRANSFER"),
        });
    } else {
        tries.push({
            key: "magic", icon: "brush-outline", label: t("studio.mode_inpaint"),
            onPress: () => openMode("INPAINT"),
        });
    }

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: U.ground }} edges={["top", "bottom"]}>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 36, paddingBottom: 24, gap: 22 }}>
                <View style={{ alignItems: "center", gap: 14 }}>
                    <View style={{
                        width: 64, height: 64, borderRadius: 32, backgroundColor: U.lineAccent,
                        borderWidth: 1, borderColor: U.accent, alignItems: "center", justifyContent: "center",
                    }}>
                        <Ionicons name="checkmark" size={32} color={U.accentBright} />
                    </View>
                    <Text style={{ ...theme.v2.displayS, color: U.ink, textAlign: "center" }}>{title}</Text>
                </View>

                <View style={{
                    borderRadius: 18, backgroundColor: U.surface, borderWidth: 1, borderColor: U.lineNeutral,
                    paddingVertical: 18, paddingHorizontal: 18, gap: 6,
                }}>
                    <Text style={{ ...theme.v2.price, color: U.ink }}>{t("plan_welcome.balance", { count: credits })}</Text>
                    {clean ? (
                        <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted }}>{t("plan_welcome.clean")}</Text>
                    ) : null}
                </View>


                <View style={{ gap: 10 }}>
                    <Text style={{ ...theme.v2.tier, color: U.inkMuted }}>{t("plan_welcome.try_title")}</Text>
                    {tries.map((x) => (
                        <Pressable
                            key={x.key}
                            onPress={x.onPress}
                            accessibilityRole="button"
                            // A plain style object: the function form was dropped
                            // by the styling layer here and the tile fell apart
                            // into a column (simulator, 26 Sep).
                            style={{
                                flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 16,
                                borderWidth: 1, borderColor: U.lineNeutral, paddingVertical: 14, paddingHorizontal: 16,
                            }}
                        >
                            <Ionicons name={x.icon} size={22} color={U.accentBright} />
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontFamily: "Inter-SemiBold", fontSize: 15, color: U.ink }}>{x.label}</Text>
                                {x.sub ? <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted, marginTop: 2 }}>{x.sub}</Text> : null}
                            </View>
                            <Text style={{ color: U.inkMuted, fontSize: 18 }}>›</Text>
                        </Pressable>
                    ))}
                </View>
            </ScrollView>

            <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
                <Pressable
                    onPress={primary}
                    accessibilityRole="button"
                    style={{
                        height: 56, borderRadius: 16, backgroundColor: U.buttonFill,
                        flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22,
                    }}
                >
                    <Text style={{ ...theme.v2.button, color: U.buttonInk }} numberOfLines={1}>
                        {entry ? t("plan_welcome.start") : t("plan_welcome.continue")}
                    </Text>
                    <Text style={{ color: U.buttonInk, fontSize: 18 }}>→</Text>
                </Pressable>
            </View>
        </SafeAreaView>
    );
}
