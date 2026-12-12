import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { theme } from "@/config/theme";
import { track } from "@/services/analytics";
import { useCatalogStore } from "@/stores/catalogStore";
import { catalogName } from "@/utils/catalogI18n";
import { useCostLabel } from "@/hooks/useCostLabel";
import {
    ensureLockedPreview, getLockedPreview, lockedPreviewImage, markLockedPreviewSeen, unlockLockedPreview,
    type LockedPreview,
} from "@/services/lockedPreview";

const U = theme.umber;
const POLL_MS = 5000;
const POLL_LIMIT = 36; // three minutes

/**
 * The locked preview (4.2.0): this room once more, in a style the user did not pick, already made — blurred,
 * under a lock. One tap unlocks it for the price of a design; an empty wallet goes to the purchase screen and
 * the unlock finishes by itself when the user comes back with credits.
 *
 * <p>The server decides who gets one (a never-paying account, once); for everyone else this renders nothing.
 * `fresh` means the screen was opened straight after the generation: only then is the preview asked for,
 * otherwise an existing one is only looked up.
 */
export function LockedPreviewCard({
    jobId, fresh, onUnlocked, onNeedCredits,
}: {
    jobId: string;
    fresh: boolean;
    onUnlocked: (jobId: string) => void;
    onNeedCredits: (styleCode: string | null) => void;
}) {
    const { t } = useTranslation();
    const styles = useCatalogStore((s) => s.designStyles);
    const [preview, setPreview] = useState<LockedPreview | null>(null);
    // Unlocking is a design: shown as "Free design" while the free one is there, else the price it will cost (4.3.0).
    const costText = useCostLabel()(preview?.cost, { design: true });
    const [image, setImage] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const seen = useRef(false);
    const wantsUnlock = useRef(false);
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        let polls = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const poll = async () => {
            if (!alive.current) return;
            try {
                const p = await getLockedPreview(jobId);
                if (!alive.current) return;
                setPreview(p);
                if (p.status === "PENDING" && ++polls < POLL_LIMIT) timer = setTimeout(poll, POLL_MS);
            } catch {
                if (++polls < POLL_LIMIT) timer = setTimeout(poll, POLL_MS);
            }
        };
        (async () => {
            try {
                const p = fresh ? await ensureLockedPreview(jobId) : await getLockedPreview(jobId);
                if (!alive.current) return;
                setPreview(p);
                if (p.status === "PENDING") timer = setTimeout(poll, POLL_MS);
            } catch {
                // The start request can outlast the connection while the server still makes it: look once more.
                if (fresh) timer = setTimeout(poll, POLL_MS);
            }
        })();
        return () => {
            alive.current = false;
            if (timer) clearTimeout(timer);
        };
    }, [jobId, fresh]);

    const ready = preview?.status === "READY";
    const styleCode = preview?.styleCode ?? null;

    useEffect(() => {
        if (!ready || image) return;
        lockedPreviewImage(jobId).then((uri) => {
            if (alive.current && uri) setImage(uri);
        });
    }, [ready, image, jobId]);

    useEffect(() => {
        if (!ready || !image || seen.current) return;
        seen.current = true;
        track("locked_preview_shown", { style: styleCode });
        markLockedPreviewSeen(jobId).catch(() => {});
    }, [ready, image, jobId, styleCode]);

    const unlock = useCallback(async (afterPaywall: boolean) => {
        if (busy) return;
        setBusy(true);
        try {
            if (afterPaywall) {
                // A purchase can change what a design costs this account. Never charge a price the card
                // did not show: put the new one on the card and wait for a tap.
                const now = await getLockedPreview(jobId);
                if (!alive.current) return;
                if (now.status === "READY" && now.cost !== preview?.cost) {
                    wantsUnlock.current = false;
                    setPreview(now);
                    return;
                }
            }
            const p = await unlockLockedPreview(jobId);
            if (!alive.current) return;
            setPreview(p);
            if (p.status === "UNLOCKED" && p.jobId) {
                wantsUnlock.current = false;
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                track("locked_preview_unlocked", { style: styleCode, after_paywall: afterPaywall });
                onUnlocked(p.jobId);
            } else if (p.status === "READY" && !afterPaywall) {
                wantsUnlock.current = true;
                track("locked_preview_paywall", { style: styleCode });
                onNeedCredits(styleCode);
            } else {
                wantsUnlock.current = false;
            }
        } catch {
            wantsUnlock.current = false;
        } finally {
            if (alive.current) setBusy(false);
        }
    }, [busy, jobId, styleCode, preview?.cost, onUnlocked, onNeedCredits]);

    // Back from the purchase screen: finish the unlock they asked for, once. Without credits it stays locked.
    useFocusEffect(
        useCallback(() => {
            if (wantsUnlock.current && ready) unlock(true);
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [ready]),
    );

    if (!ready || !image) return null;

    const style = styles.find((s) => s.code?.toUpperCase() === styleCode?.toUpperCase());
    const name = style ? catalogName(t, "style", style) : preview?.styleName ?? "";

    return (
        <Pressable
            onPress={() => {
                Haptics.selectionAsync();
                track("locked_preview_tapped", { style: styleCode });
                unlock(false);
            }}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t("result.locked_preview_a11y", { style: name })}
            accessibilityState={{ disabled: busy, busy }}
            style={{
                height: 132, borderRadius: theme.v2Layout.radius.card, overflow: "hidden", backgroundColor: U.surface,
            }}
        >
            <Image source={{ uri: image }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            <View style={{
                position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: U.overlayScrim,
                alignItems: "center", justifyContent: "center",
            }}>
                <View style={{
                    width: 40, height: 40, borderRadius: 20, backgroundColor: U.photoChrome,
                    alignItems: "center", justifyContent: "center",
                }}>
                    {busy
                        ? <ActivityIndicator size="small" color={U.accentBright} />
                        : <Ionicons name="lock-closed" size={18} color={U.accentBright} />}
                </View>
            </View>
            <View style={{
                position: "absolute", left: 12, right: 12, bottom: 10,
                flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8,
            }}>
                <Text style={{ ...theme.v2.row, color: "#FFFFFF", flexShrink: 1 }} numberOfLines={1}>{name}</Text>
                {costText ? (
                    <Text style={{ ...theme.v2.captionStrong, color: U.accentBright }}>
                        {costText}
                    </Text>
                ) : null}
            </View>
        </Pressable>
    );
}
