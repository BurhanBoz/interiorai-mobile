import { useMemo } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import { useCatalogStore } from "@/stores/catalogStore";
import { seasonOfTheme } from "@/components/studio/seasonMedia";
import { catalogName } from "@/utils/catalogI18n";
import { getStyleImage } from "@/components/studio/styleImages";
import { useCostLabel } from "@/hooks/useCostLabel";

const U = theme.umber;
const THUMB = 44;

/**
 * "Try another style" (redesign v3) — the old four-tile strip, folded into one
 * row under the video card.
 *
 * <p>Same doors as before, smaller: two styles the user has not used on this
 * room (each tap re-runs the generation through the screen's handleRestyle —
 * one charge path, see useGenerate), Reference — "Copy this look": the paywall
 * for a plan without it, the reference step itself for a plan that has it
 * (until 4.1.0 it opened the paywall for Pro subscribers too) — and "+",
 * every other style, which opens the composer with the same photo still
 * loaded. The current style is excluded: offering the thing they are already
 * looking at is the one option that cannot be interesting.
 *
 * <p>Every tap here is a charge, so the price sits under the label, beside the
 * tap.
 */
export function AnotherStyleRow({
    currentStyleCode, cost, onPick, onLocked, onReference, referenceLocked, onMore, busy, pendingCode, seasonal = false,
    outOfCredits = false,
}: {
    /**
     * The wallet cannot pay for another look (4.2.0, one free credit and no refill): three styles
     * instead of two, each under a small lock, in the same four slots — "Copy this look" gives its
     * slot to the third style. A tap still goes through onPick, which opens the paywall naming it.
     */
    outOfCredits?: boolean;
    /** Cozy Christmas (2.5.0): offer the other themes instead of styles, no PRO door. */
    seasonal?: boolean;
    currentStyleCode: string | null;
    cost: number | null | undefined;
    onPick: (code: string) => void;
    onLocked: () => void;
    /** The plan includes "Copy this look": the thumbnail opens the reference step. */
    onReference: () => void;
    referenceLocked: boolean;
    onMore: () => void;
    busy: boolean;
    /** The style whose render is being submitted — it carries the spinner. */
    pendingCode: string | null;
}) {
    const { t } = useTranslation();
    // A restyle is a design: a free account that has spent its free one sees the price it will pay (4.3.0).
    const costLabel = useCostLabel()(cost, { design: true });
    const styleList = useCatalogStore((s) => s.designStyles);
    const seasons = useCatalogStore((s) => s.seasons);
    const leading = useCatalogStore((s) => s.seasonalThemes);
    // V202: the themes of the SEASON this render belongs to — a Christmas render
    // offers Christmas themes while Halloween leads the Studio.
    const themes = seasonOfTheme(seasons, currentStyleCode)?.themes ?? leading;
    const styles = seasonal ? themes : styleList;

    const picks = useMemo(() => {
        const preferred = seasonal
            ? themes.map((th) => th.code?.toUpperCase()).filter((c): c is string => Boolean(c))
            : ["MINIMALIST", "SCANDINAVIAN", "WARM_MOCHA", "MODERN", "INDUSTRIAL"];
        const byCode = new Map(styles.map((s) => [s.code?.toUpperCase(), s]));
        const out: { code: string; name: string }[] = [];
        for (const code of preferred) {
            if (out.length === (outOfCredits && !seasonal ? 3 : 2)) break;
            if (code === currentStyleCode?.toUpperCase()) continue;
            const s = byCode.get(code);
            // The composer's name for it, in the user's language.
            if (s) out.push({ code: s.code, name: catalogName(t, "style", s) });
        }
        return out;
    }, [styles, themes, seasonal, currentStyleCode, outOfCredits, t]);

    return (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flexShrink: 1 }}>
                <Text style={{ ...theme.v2.row, color: U.ink }} numberOfLines={2}>
                    {t(seasonal ? "result.try_another_theme" : "result.try_another_style")}
                </Text>
                {costLabel ? (
                    <Text style={{ ...theme.v2.captionStrong, color: U.accentBright, marginTop: 2 }}>
                        {costLabel}
                    </Text>
                ) : null}
            </View>

            <View style={{ flexDirection: "row", gap: 8 }}>
                {picks.map((p) => (
                    <Pressable
                        key={p.code}
                        onPress={() => onPick(p.code)}
                        disabled={busy}
                        accessibilityRole="button"
                        accessibilityLabel={costLabel ? `${p.name}. ${costLabel}` : p.name}
                        accessibilityState={{ disabled: busy, busy: pendingCode === p.code }}
                        style={{ width: THUMB, height: THUMB, borderRadius: theme.v2Layout.radius.thumb, overflow: "hidden", backgroundColor: U.surface, opacity: busy && pendingCode !== p.code ? 0.5 : 1 }}
                    >
                        {getStyleImage(p.code) ? (
                            <Image source={getStyleImage(p.code)!} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                        ) : null}
                        {outOfCredits && pendingCode !== p.code ? (
                            <View style={{
                                position: "absolute", right: 3, bottom: 3, width: 16, height: 16, borderRadius: 8,
                                backgroundColor: U.photoChrome, alignItems: "center", justifyContent: "center",
                            }}>
                                <Ionicons name="lock-closed" size={9} color={U.accentBright} />
                            </View>
                        ) : null}
                        {pendingCode === p.code ? (
                            <View style={{
                                position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
                                backgroundColor: U.overlayScrim, alignItems: "center", justifyContent: "center",
                            }}>
                                <ActivityIndicator size="small" color={U.accentBright} />
                            </View>
                        ) : null}
                    </Pressable>
                ))}

                {!seasonal && !outOfCredits && <Pressable
                    onPress={referenceLocked ? onLocked : onReference}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={referenceLocked ? `${t("result.reference_style")}. PRO` : t("result.reference_style")}
                    style={{ width: THUMB, height: THUMB, borderRadius: theme.v2Layout.radius.thumb, overflow: "hidden", backgroundColor: U.surface, opacity: busy ? 0.5 : 1 }}
                >
                    <Image
                        source={require("@/assets/features/style_after.jpg")}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                    />
                    {referenceLocked ? (
                        <View style={{
                            position: "absolute", left: 0, right: 0, bottom: 0,
                            backgroundColor: U.photoChrome, paddingVertical: 1, alignItems: "center",
                        }}>
                            <Text style={{ fontFamily: "Inter-Bold", fontSize: 7.5, letterSpacing: 0.8, color: U.accentBright }}>
                                PRO
                            </Text>
                        </View>
                    ) : null}
                </Pressable>}

                <Pressable
                    onPress={onMore}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={t("result.more_styles")}
                    style={{
                        width: THUMB, height: THUMB, borderRadius: theme.v2Layout.radius.thumb,
                        backgroundColor: U.surface, borderWidth: 1, borderColor: U.lineNeutral,
                        alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1,
                    }}
                >
                    <Ionicons name="add" size={20} color={U.ink} />
                </Pressable>
            </View>
        </View>
    );
}
