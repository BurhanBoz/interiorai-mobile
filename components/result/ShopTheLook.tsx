import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import { getJobShopItems } from "@/services/shop";
import { getRoomByFile, removeShopItem, saveShopItem } from "@/services/rooms";
import { track } from "@/services/analytics";
import { openShopSearch } from "@/utils/openShopSearch";
import type { ShopCategory, ShopItem } from "@/types/api";

const U = theme.umber;

/**
 * "Shop this look" (4.0.0) — the pieces this design was prompted with, each as
 * a search for something like it.
 *
 * <p>Not there at all unless there is something to show: a design made before
 * 4.0.0 has no list, the list is best-effort on the server, and a failed read
 * is not this screen's problem to report — the design and its actions are. So
 * empty and error render nothing; a design made minutes ago keeps the row's
 * place while its pieces are read (5.0.0).
 *
 * <p><b>4.1.0 (owner, 8 Dec 2026): more visible.</b> As the last block of the
 * screen, a stack of rows under five actions, it was not found — one piece
 * saved and none opened in 30 days. It now sits directly under Save and Share
 * as ONE swipeable row of cards: a bag mark and the title in gold, each piece a
 * card whose whole face opens the search, with its bookmark in the corner. The
 * row has a fixed height, so a list that arrives a moment late moves the
 * actions under it once and by a known amount. `shop_list_shown` reports that
 * the row was on screen — the denominator `opened` and `saved` never had.
 *
 * <p><b>Second pass the same day (owner, on the device):</b> the title is gone —
 * the cards say what they are — and each card is a product card: a small picture
 * (the piece itself, cut out of the design; the category's mark when there is
 * none), the piece's name, and "Find similar" as a
 * button rather than a line of gold text.
 *
 * <p>The caption is the honest part: the picture is generated, so nothing in
 * it can be bought. These are real products that resemble it.
 *
 * <p>Saving needs the room's id, and a room row is created by the first read
 * of it — so it is asked for on the first bookmark, not on every result that
 * is merely looked at.
 */
export function ShopTheLook({ jobId, inputFileId, fresh = false }: {
    jobId: string;
    inputFileId: string | null;
    /** The design was made minutes ago: its pieces may still be being read from the picture. */
    fresh?: boolean;
}) {
    const { t } = useTranslation();
    const [items, setItems] = useState<ShopItem[]>([]);
    /**
     * 5.0.0: a new design keeps the row's place from the start. The server reads the pieces from the finished
     * picture (about ten seconds), and a row that arrived that late pushed the paid card under it down, right
     * where a thumb was going.
     */
    const [reading, setReading] = useState(fresh);
    /** Labels whose save / remove is out — a row is busy on its own. */
    const [pending, setPending] = useState<string[]>([]);
    const roomId = useRef<string | null>(null);
    /** The job whose list has been reported as shown — once per job, not per focus. */
    const shownFor = useRef<string | null>(null);

    // On every focus, the mount included: a piece taken off the list on the
    // room screen must not come back here still bookmarked.
    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            let again: ReturnType<typeof setTimeout> | null = null;
            const read = (last: boolean) => {
                getJobShopItems(jobId)
                    .then((list) => {
                        if (cancelled || !Array.isArray(list)) return;
                        setItems(list);
                        if (list.length > 0 && shownFor.current !== jobId) {
                            shownFor.current = jobId;
                            track("shop_list_shown", { count: list.length, surface: "result" });
                        }
                        // No picture on any piece of a new design: the server answered before its reading
                        // was over. Asked once more; the names stay on screen meanwhile.
                        const early = fresh && !last && !list.some((item) => item.imageUrl);
                        if (early) again = setTimeout(() => read(true), READ_AGAIN_MS);
                        if (!early || list.length > 0) setReading(false);
                    })
                    .catch(() => {
                        if (cancelled) return;
                        if (fresh && !last) again = setTimeout(() => read(true), READ_AGAIN_MS);
                        else setReading(false);
                    });
            };
            read(false);
            return () => {
                cancelled = true;
                if (again) clearTimeout(again);
            };
        }, [jobId, fresh]),
    );

    const toggle = async (item: ShopItem) => {
        if (!inputFileId || pending.includes(item.label)) return;
        Haptics.selectionAsync();
        setPending((p) => [...p, item.label]);
        try {
            if (!roomId.current) roomId.current = (await getRoomByFile(inputFileId)).id;
            let next: ShopItem;
            if (item.saved && item.id) {
                await removeShopItem(roomId.current, item.id);
                next = { ...item, id: null, saved: false };
            } else {
                const saved = await saveShopItem(roomId.current, {
                    label: item.label, category: item.category, jobId,
                });
                // The search stays the one already on screen; the row only gains its id.
                next = { ...item, id: saved.id, saved: true };
                track("shop_item_saved", { category: item.category ?? null, surface: "result" });
            }
            setItems((list) => list.map((x) => (x.label === item.label ? next : x)));
        } catch {
            Alert.alert(t("errors.generic"));
        } finally {
            setPending((p) => p.filter((l) => l !== item.label));
        }
    };

    if (items.length === 0 && !reading) return null;

    if (items.length === 0) {
        return (
            <View
                style={{ marginTop: 16, gap: 10 }}
                accessible
                accessibilityLabel={t("shop.title")}
                accessibilityState={{ busy: true }}
            >
                <View style={{ flexDirection: "row", gap: 10, marginRight: -GUTTER, overflow: "hidden" }}>
                    <ShopCardPlace />
                    <ShopCardPlace />
                </View>
                <Text style={{ ...theme.v2.caption, color: U.inkMuted }}>{t("shop.caption")}</Text>
            </View>
        );
    }

    return (
        <View style={{ marginTop: 16, gap: 10 }} accessibilityLabel={t("shop.title")}>
            {/* Bleeds to the screen's edges so the next card is visibly cut off — the cue to swipe. */}
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -GUTTER }}
                contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 10 }}
            >
                {items.map((item) => (
                    <ShopCard
                        key={item.label}
                        label={item.label}
                        category={item.category}
                        imageUrl={item.imageUrl ?? null}
                        saved={item.saved}
                        busy={pending.includes(item.label)}
                        onOpen={() => openShopSearch(item, "result")}
                        onToggle={inputFileId ? () => toggle(item) : undefined}
                    />
                ))}
            </ScrollView>
            <Text style={{ ...theme.v2.caption, color: U.inkMuted }}>{t("shop.caption")}</Text>
        </View>
    );
}

const GUTTER = theme.v2Layout.gutterWide;
const CARD_W = 252;
const CARD_H = 104;
const PLATE = 76;
/** The server holds the list up to 20 s for its reading; past that the second question finds it done. */
const READ_AGAIN_MS = 8000;

/** A card's place while its piece is being read: the same size, nothing to press. */
function ShopCardPlace() {
    return (
        <View
            style={{
                width: CARD_W, height: CARD_H, borderRadius: theme.v2Layout.radius.tile,
                backgroundColor: U.surface, borderWidth: 1.5, borderColor: U.lineNeutral,
                padding: 12, flexDirection: "row", alignItems: "center", gap: 12,
            }}
        >
            <View
                style={{
                    width: PLATE, height: PLATE, borderRadius: 12, backgroundColor: U.lineNeutral,
                    alignItems: "center", justifyContent: "center",
                }}
            >
                <ActivityIndicator size="small" color={U.accentBright} />
            </View>
            <View style={{ flex: 1, height: PLATE, justifyContent: "space-between" }}>
                <View style={{ height: 12, borderRadius: 6, width: "80%", backgroundColor: U.lineNeutral }} />
                <View style={{ height: 28, borderRadius: 14, width: 96, backgroundColor: U.lineNeutral }} />
            </View>
        </View>
    );
}

/** The mark a kind of piece gets when there is no picture for it. */
const MARK: Record<ShopCategory, keyof typeof MaterialCommunityIcons.glyphMap> = {
    SOFA: "sofa-outline",
    CHAIR: "chair-rolling",
    TABLE: "table-furniture",
    BED: "bed-outline",
    LAMP: "floor-lamp-outline",
    RUG: "rug",
    PLANT: "sprout-outline",
    STORAGE: "wardrobe-outline",
    DECOR: "candle",
    CURTAIN: "curtains",
    ART: "image-frame",
    OTHER: "tag-outline",
};

/**
 * One piece as a product card: its picture, its name, "Find similar" as a button, the
 * bookmark in the corner. The whole face opens the search. The label is the server's
 * English phrase and also the search it opens (see ShopItemRow, which the room's
 * shopping list still uses). Static styles on the Pressables: the function form is
 * dropped by this app's NativeWind setup.
 */
function ShopCard({
    label, category, imageUrl, saved, busy, onOpen, onToggle,
}: {
    label: string; category: ShopCategory | null; imageUrl: string | null;
    saved: boolean; busy: boolean; onOpen: () => void; onToggle?: () => void;
}) {
    const { t } = useTranslation();
    const [broken, setBroken] = useState(false);
    const text = label ? label.charAt(0).toUpperCase() + label.slice(1) : "";
    const picture = imageUrl && !broken ? imageUrl : null;
    return (
        <Pressable
            onPress={onOpen}
            accessibilityRole="link"
            accessibilityLabel={`${t("shop.find_similar")}: ${text}`}
            style={{
                width: CARD_W, height: CARD_H, borderRadius: theme.v2Layout.radius.tile,
                backgroundColor: U.surface, borderWidth: 1.5, borderColor: "rgba(30,92,71,0.6)",
                padding: 12, flexDirection: "row", alignItems: "center", gap: 12,
            }}
        >
            <View
                style={{
                    width: PLATE, height: PLATE, borderRadius: 12, overflow: "hidden",
                    backgroundColor: U.lineAccent,
                    alignItems: "center", justifyContent: "center",
                }}
            >
                {picture ? (
                    <Image
                        source={{ uri: picture }}
                        // Cut out of the design itself since 27 Dec 2026, so it fills the plate.
                        style={{ width: PLATE, height: PLATE }}
                        contentFit="cover"
                        transition={120}
                        onError={() => setBroken(true)}
                        accessible={false}
                    />
                ) : (
                    <MaterialCommunityIcons name={MARK[category ?? "OTHER"] ?? "tag-outline"} size={34} color={U.accentBright} />
                )}
            </View>
            <View style={{ flex: 1, height: PLATE, justifyContent: "space-between" }}>
                <Text style={{ ...theme.v2.row, color: U.ink, paddingEnd: onToggle ? 22 : 0 }} numberOfLines={2}>{text}</Text>
                <View
                    style={{
                        alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5,
                        height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: U.accentBright,
                    }}
                >
                    <Text style={{ ...theme.v2.captionStrong, fontSize: 12, lineHeight: 16, color: U.ground }} numberOfLines={1}>
                        {t("shop.find_similar")}
                    </Text>
                    <Ionicons name="open-outline" size={13} color={U.ground} />
                </View>
            </View>
            {onToggle ? (
                <Pressable
                    onPress={onToggle}
                    disabled={busy}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(saved ? "shop.remove" : "shop.save")}: ${text}`}
                    accessibilityState={{ selected: saved, disabled: busy, busy }}
                    style={{ position: "absolute", top: 4, end: 4, width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
                >
                    {busy ? (
                        <ActivityIndicator size="small" color={U.accentBright} />
                    ) : (
                        <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={19} color={saved ? U.accentBright : U.inkMuted} />
                    )}
                </Pressable>
            ) : null}
        </Pressable>
    );
}
