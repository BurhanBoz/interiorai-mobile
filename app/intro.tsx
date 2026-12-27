import { useEffect, useRef, useState } from "react";
import { View, Text, useWindowDimensions, FlatList, type ViewToken } from "react-native";
import Reanimated, { ZoomIn, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";

import { theme } from "@/config/theme";
import { BeforeAfterSlider } from "@/components/studio/BeforeAfterSlider";
import { STUDIO_FEATURES } from "@/components/studio/featureCatalog";
import { seasonMedia, seasonTitle } from "@/components/studio/seasonMedia";
import { useCatalogStore } from "@/stores/catalogStore";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { HexMark } from "@/components/brand/HexMark";
import { ShimmerButton } from "@/components/ui/ShimmerButton";
import { track } from "@/services/analytics";
import { useCreditStore } from "@/stores/creditStore";

const U = theme.umber;
const V = theme.v2;
const R = theme.v2Layout.radius;

/**
 * The very first screen (build 114, owner 14 Oct — "ilk açılış: tam ekran sürüklenen önce/sonra").
 *
 * <p>Shown once, on an identity's first launch (app/index.tsx routes here instead of Studio).
 * Three cards, swiped: Redesign, the leading season when one is open, Replace. Each is a real
 * result of the app on a real room with a handle the user drags — the one gesture the result
 * screen will ask of them later. One button; no skip (owner, 2.2.0: "Geç YOK"). No copy beyond
 * the tool's name and the button: the pictures are the pitch.
 *
 * <p>The cards page VERTICALLY. A horizontal swipe on the picture is the slider's — the first
 * build paged sideways and every swipe moved the handle instead (simulator, 14 Oct) — so the
 * next card is a swipe up, like stories.
 */
export default function Intro() {
    const { t, i18n } = useTranslation();
    const { width } = useWindowDimensions();
    const [pageH, setPageH] = useState(0);
    const reduceMotion = useReduceMotion();
    const seasons = useCatalogStore((s) => s.seasons);
    const [page, setPage] = useState(0);
    const [hintGone, setHintGone] = useState(false);

    // "Your first design is free" only while it is: the free design can be switched off on the
    // server (4.3.0), and then the first result comes through the plan's trial.
    // Since 22 Dec 2026 the free design can also be credits given once on arrival (firstDesignFree).
    const freeDesign = useCreditStore((s) => s.firstDesignFree || (s.flatRateApplies && s.freeCreditCeiling > 0 && s.balance > 0));

    const season = seasons[0] ?? null;
    const media = season ? seasonMedia(season) : null;
    const redesign = STUDIO_FEATURES.find((f) => f.id === "REDESIGN")!;
    const replace = STUDIO_FEATURES.find((f) => f.id === "INPAINT_REPLACE")!;
    const pair = (m: (typeof redesign)["media"]) => (m.kind === "pair" || m.kind === "paint" ? { before: m.before, after: m.after } : null);

    const cards = [
        { key: "redesign", title: t(redesign.titleKey), ...pair(redesign.media)! },
        ...(season && media ? [{ key: "season", title: seasonTitle(season, i18n.language), before: media.before, after: media.after }] : []),
        { key: "replace", title: t(replace.titleKey), ...pair(replace.media)! },
    ];

    const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
        const i = viewableItems[0]?.index;
        if (typeof i === "number") setPage(i);
    }).current;

    const start = () => {
        Haptics.selectionAsync();
        track("intro_done", { page });
        router.replace("/(tabs)/studio" as never);
    };


    return (
        <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: U.ground }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingTop: 10 }}>
                <HexMark width={16} height={18} color={U.accent} />
                <Text style={{ ...V.brand, color: U.accentBright }}>ROOMFRAME</Text>
            </View>

            <FlatList
                data={cards}
                keyExtractor={(c) => c.key}
                pagingEnabled
                showsVerticalScrollIndicator={false}
                decelerationRate="fast"
                onViewableItemsChanged={onViewable}
                viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
                style={{ flex: 1, marginTop: 14 }}
                onLayout={(e) => setPageH(e.nativeEvent.layout.height)}
                renderItem={({ item, index }) => (
                    <View style={{ width, height: pageH || undefined, paddingHorizontal: 16, paddingBottom: 10 }}>
                        {/* 17 Oct: the card settles in (scale + fade) and the slider carries the first-run
                            shine until the first touch; the first drag gets a haptic tick. */}
                        <Reanimated.View
                            entering={reduceMotion ? undefined : ZoomIn.duration(520).springify().damping(16).withInitialValues({ transform: [{ scale: 0.94 }], opacity: 0 })}
                            style={{ flex: 1, borderRadius: R.card, overflow: "hidden", ...theme.elevation.lg }}
                        >
                            <BeforeAfterSlider
                                before={item.before as never}
                                after={item.after as never}
                                radius={R.card}
                                beforeLabel={t("result.before")}
                                afterLabel={t("result.after")}
                                initial={0.5}
                                autoSweep={!hintGone}
                                sweep={[0.12, 0.88]}
                                glow={!hintGone && index === page}
                                reduceMotion={reduceMotion}
                                onInteract={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setHintGone(true); }}
                            />
                            {/* The tool's name, on the picture, bottom left. */}
                            <LinearGradient
                                pointerEvents="none"
                                colors={["rgba(14,13,12,0)", "rgba(14,13,12,0.75)"]}
                                style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 110, justifyContent: "flex-end", padding: 16 }}
                            >
                                <Text style={{ ...V.displayS, color: "#fff" }} numberOfLines={2}>{item.title}</Text>
                                {!hintGone && (
                                    <PulsingHint text={t("intro.drag_hint")} reduceMotion={reduceMotion} />
                                )}
                            </LinearGradient>
                        </Reanimated.View>
                    </View>
                )}
            />

            <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: 14 }}>
                {cards.map((c, i) => (
                    <View key={c.key} style={{ width: i === page ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? U.accentBright : U.lineNeutral }} />
                ))}
            </View>

            <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                <ShimmerButton onPress={start} reduceMotion={reduceMotion}>
                    <View style={{ height: 56, alignItems: "center", justifyContent: "center" }}>
                        {/* One line in every language: French and Dutch run long in capitals. */}
                        <Text style={{ ...V.button, color: U.buttonInk, paddingHorizontal: 16 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                            {t(freeDesign ? "intro.cta" : "auth.trial_cta_primary")}
                        </Text>
                    </View>
                </ShimmerButton>
            </View>
        </SafeAreaView>
    );
}

/** "Drag to compare", breathing, until the first touch removes it. */
function PulsingHint({ text, reduceMotion }: { text: string; reduceMotion: boolean }) {
    const o = useSharedValue(1);
    useEffect(() => {
        if (reduceMotion) { o.value = 1; return; }
        o.value = withRepeat(withSequence(withTiming(0.45, { duration: 800 }), withTiming(1, { duration: 800 })), -1, false);
        return () => cancelAnimation(o);
    }, [reduceMotion, o]);
    const style = useAnimatedStyle(() => ({ opacity: o.value }));
    return (
        <Reanimated.Text style={[{ ...V.caption, color: U.accentBright, marginTop: 4 }, style]}>{text}</Reanimated.Text>
    );
}
