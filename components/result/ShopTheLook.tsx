import { useCallback, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import { getJobShopItems } from "@/services/shop";
import { getRoomByFile, removeShopItem, saveShopItem } from "@/services/rooms";
import { track } from "@/services/analytics";
import { openShopSearch } from "@/utils/openShopSearch";
import { ShopItemRow } from "@/components/shop/ShopItemRow";
import type { ShopItem } from "@/types/api";

const U = theme.umber;

/**
 * "Shop this look" (4.0.0) — the pieces this design was prompted with, each as
 * a search for something like it.
 *
 * <p>Not there at all unless there is something to show: a design made before
 * 4.0.0 has no list, the list is best-effort on the server, and a failed read
 * is not this screen's problem to report — the design and its actions are. So
 * empty, loading and error all render nothing, and nothing shifts when the
 * list does arrive because the section is the last thing on the screen.
 *
 * <p>The caption is the honest part: the picture is generated, so nothing in
 * it can be bought. These are real products that resemble it.
 *
 * <p>Saving needs the room's id, and a room row is created by the first read
 * of it — so it is asked for on the first bookmark, not on every result that
 * is merely looked at.
 */
export function ShopTheLook({ jobId, inputFileId }: { jobId: string; inputFileId: string | null }) {
    const { t } = useTranslation();
    const [items, setItems] = useState<ShopItem[]>([]);
    /** Labels whose save / remove is out — a row is busy on its own. */
    const [pending, setPending] = useState<string[]>([]);
    const roomId = useRef<string | null>(null);

    // On every focus, the mount included: a piece taken off the list on the
    // room screen must not come back here still bookmarked.
    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            getJobShopItems(jobId)
                .then((list) => { if (!cancelled && Array.isArray(list)) setItems(list); })
                .catch(() => {});
            return () => { cancelled = true; };
        }, [jobId]),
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

    if (items.length === 0) return null;

    return (
        <View style={{ marginTop: 28, gap: 10 }}>
            <View style={{ gap: 4 }}>
                <Text accessibilityRole="header" style={{ ...theme.v2.displayXS, color: U.ink }}>
                    {t("shop.title")}
                </Text>
                <Text style={{ ...theme.v2.caption, color: U.inkMuted }}>{t("shop.caption")}</Text>
            </View>
            {items.map((item) => (
                <ShopItemRow
                    key={item.label}
                    label={item.label}
                    saved={item.saved}
                    busy={pending.includes(item.label)}
                    onOpen={() => openShopSearch(item, "result")}
                    onToggle={inputFileId ? () => toggle(item) : undefined}
                />
            ))}
        </View>
    );
}
