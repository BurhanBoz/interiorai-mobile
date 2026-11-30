import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import type { ShareSummary } from "@/types/api";

const U = theme.umber;
const L = theme.v2Layout;

/**
 * "Ask a friend" (4.0.0) — two to four designs of one room, one link, a vote.
 *
 * <p>Three faces, from what the room has:
 * <ul>
 *   <li>fewer than two versions — one line saying what is missing, no button
 *       that could only fail;</li>
 *   <li>no open share — what it is, and the door into choosing the designs
 *       (the choosing itself happens on the version cards above);</li>
 *   <li>an open share — each option with its votes as a bar, the total, the
 *       link again, and the way to stop it.</li>
 * </ul>
 *
 * <p>The bars are shares of the total, so one vote reads as a full bar: with
 * two friends asked, that IS the result. The leader is the bright one. No
 * names and no comments exist on the server, so none are hinted at here.
 */
export function AskFriendCard({
    versionCount, share, thumbs, labelOf, onChoose, onShareAgain, onStop,
}: {
    versionCount: number;
    share: ShareSummary | null;
    /** outputId → that design's picture and cache key, for the option rows. */
    thumbs: Record<string, { url: string; cacheKey: string }>;
    /** The option's label (a style's English name) in the user's language. */
    labelOf: (label: string) => string;
    onChoose: () => void;
    onShareAgain: () => void;
    onStop: () => void;
}) {
    const { t } = useTranslation();
    const top = share ? Math.max(0, ...share.options.map((o) => o.votes)) : 0;

    return (
        <View
            style={{
                borderRadius: L.radius.card, backgroundColor: U.surface,
                borderWidth: 1, borderColor: U.lineNeutral, padding: 16, gap: 12,
            }}
        >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="people-outline" size={20} color={U.accentBright} />
                <Text accessibilityRole="header" style={{ ...theme.v2.displayXS, color: U.ink, flex: 1 }}>
                    {t("my_room.ask_title")}
                </Text>
                {share ? (
                    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: L.radius.pill, backgroundColor: U.lineAccent }}>
                        <Text style={{ ...theme.v2.captionStrong, color: U.accentBright }}>{t("my_room.ask_live")}</Text>
                    </View>
                ) : null}
            </View>

            {share ? (
                <>
                    <View style={{ gap: 10 }}>
                        {share.options.map((o) => {
                            const label = labelOf(o.label);
                            const thumb = thumbs[o.outputId];
                            const pct = share.totalVotes > 0 ? Math.round((o.votes / share.totalVotes) * 100) : 0;
                            const leads = o.votes > 0 && o.votes === top;
                            return (
                                <View
                                    key={o.outputId}
                                    accessible
                                    accessibilityLabel={`${label}: ${o.votes}`}
                                    style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                                >
                                    <View style={{ width: 40, height: 40, borderRadius: L.radius.thumb, overflow: "hidden", backgroundColor: U.sheetSurface }}>
                                        {thumb ? (
                                            <Image
                                                source={{ uri: thumb.url, cacheKey: thumb.cacheKey }}
                                                style={{ width: "100%", height: "100%" }}
                                                contentFit="cover"
                                            />
                                        ) : null}
                                    </View>
                                    <View style={{ flex: 1, gap: 6 }}>
                                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                            <Text style={{ ...theme.v2.row, color: U.ink, flexShrink: 1 }} numberOfLines={1}>{label}</Text>
                                            <Text style={{ ...theme.v2.row, color: leads ? U.accentBright : U.inkMuted }}>{o.votes}</Text>
                                        </View>
                                        <View style={{ height: 6, borderRadius: 3, backgroundColor: U.lineNeutral, flexDirection: "row", overflow: "hidden" }}>
                                            <View style={{ width: `${pct}%`, borderRadius: 3, backgroundColor: leads ? U.accentBright : U.accent, opacity: leads ? 1 : 0.55 }} />
                                        </View>
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                    <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted }}>
                        {t("my_room.votes_total", { n: share.totalVotes })}
                    </Text>

                    <Pressable
                        onPress={onShareAgain}
                        accessibilityRole="button"
                        accessibilityLabel={t("my_room.share_again")}
                        style={{
                            height: 48, borderRadius: L.radius.button, backgroundColor: U.lineAccent,
                            flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
                        }}
                    >
                        <Ionicons name="share-outline" size={17} color={U.accentBright} />
                        <Text style={{ ...theme.v2.row, color: U.accentBright }} numberOfLines={1}>{t("my_room.share_again")}</Text>
                    </Pressable>
                    <Pressable
                        onPress={onStop}
                        accessibilityRole="button"
                        accessibilityLabel={t("my_room.stop_sharing")}
                        style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}
                    >
                        <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted, textDecorationLine: "underline" }}>
                            {t("my_room.stop_sharing")}
                        </Text>
                    </Pressable>
                </>
            ) : versionCount < 2 ? (
                <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted }}>{t("my_room.ask_need_two")}</Text>
            ) : (
                <>
                    <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted }}>{t("my_room.ask_sub")}</Text>
                    <Pressable
                        onPress={onChoose}
                        accessibilityRole="button"
                        accessibilityLabel={t("my_room.ask_choose")}
                        style={{
                            height: 48, borderRadius: L.radius.button, backgroundColor: U.lineAccent,
                            flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
                        }}
                    >
                        <Ionicons name="checkmark-circle-outline" size={18} color={U.accentBright} />
                        <Text style={{ ...theme.v2.row, color: U.accentBright }} numberOfLines={1}>{t("my_room.ask_choose")}</Text>
                    </Pressable>
                </>
            )}
        </View>
    );
}
