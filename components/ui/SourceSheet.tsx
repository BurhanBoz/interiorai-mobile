import { useEffect, useRef, useState } from "react";
import { Modal, View, Text, Pressable, Animated, Easing, Dimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/stores/authStore";
import * as Haptics from "expo-haptics";
import { theme } from "@/config/theme";
import { recordAcquisitionSource, type AcquisitionSource } from "@/services/telemetry";
import { isFlagSet, setFlag } from "@/utils/oneShotFlag";

/**
 * Asked once per USER, not once per device.
 *
 * <p>The first version keyed on the device alone. The flag lives in the
 * Keychain — chosen so a reinstall would not re-ask a returning user — but the
 * Keychain belongs to the bundle id, not to the account, so it also silenced
 * the question for the NEXT person on that device. Guests are the common case
 * here: logging out mints a brand new user id, and that person would never have
 * been asked at all. It also made the sheet untestable, since a skip on one
 * build muted it on every later one.
 *
 * <p>Keying by user id keeps the property that was wanted (a reinstall does not
 * re-ask the same person) and drops the one that was accidental. The same user
 * on a NEW device is asked again; the backend's per-user unique key absorbs the
 * duplicate, so the cost of that is one request, not a bad row.
 */
const flagFor = (userId: string) => `acquisition_source_asked:${userId}`;

/** Let the render land before asking anything. */
const DELAY_MS = 2200;

type Option = {
    key: AcquisitionSource;
    labelKey: string;
    icon: keyof typeof Ionicons.glyphMap;
};

/**
 * Order matters: two per row, so the App Store sits with Instagram and TikTok
 * with Pinterest — the four channels we can actually act on, ahead of the two
 * we cannot (a friend, the open web) and the escape hatch alone on the last
 * row. Pinterest was added 2026-09-08: 37% of all Pins are home decor, so it
 * is the one platform whose biggest category IS our product, and without a
 * tile of its own its traffic would land in WEB_SEARCH and be unreadable.
 *
 * The label lives on for accessibility only. Sighted users get the icon; a
 * screen reader still hears "Instagram" rather than "button".
 */
const OPTIONS: Option[] = [
    { key: "APP_STORE_SEARCH", labelKey: "source.app_store", icon: "storefront" },
    { key: "INSTAGRAM", labelKey: "source.instagram", icon: "logo-instagram" },
    { key: "TIKTOK", labelKey: "source.tiktok", icon: "logo-tiktok" },
    { key: "PINTEREST", labelKey: "source.pinterest", icon: "logo-pinterest" },
    { key: "FRIEND", labelKey: "source.friend", icon: "chatbubble-ellipses" },
    { key: "WEB_SEARCH", labelKey: "source.web", icon: "globe-outline" },
    { key: "OTHER", labelKey: "source.other", icon: "ellipsis-horizontal" },
];

/**
 * Two per row, three rows — the grid derives from this, nothing is laid out by
 * hand. Three-across was tried on device and read as a toolbar: the tiles were
 * wide, short and edge-to-edge, so the eye ran along them instead of choosing
 * between them. Two-across gives square tiles with air around them, which is
 * what makes six options feel like a question rather than a menu bar.
 */
const PER_ROW = 2;

/**
 * Tile edge, derived rather than fixed.
 *
 * <p>Roughly a third of the screen so two tiles plus the gap between them sit
 * centred with margin either side, and clamped so the sheet looks the same on a
 * 320pt phone as on a Pro Max: never so small the glyph loses weight, never so
 * large the pair fills the width and the air disappears.
 */
const TILE = Math.round(
    Math.min(112, Math.max(84, Dimensions.get("window").width * 0.29)),
);

/** Gap between tiles, in both directions — one number keeps the grid square. */
const TILE_GAP = 20;

/**
 * "How did you hear about us?" — one tap, once per user.
 *
 * <p><b>Why it exists.</b> Apple resolves per-user attribution for Search Ads
 * and nothing else. The site, Instagram, a friend's recommendation — each
 * reaches App Store Connect as a count with no users attached, so a channel can
 * look like it delivered installs while we stay unable to say whether those
 * people generated anything, came back, or paid.
 *
 * <p><b>Why after the first render.</b> The first screen already carries the
 * paywall; a second ask there would be charged against activation, the number
 * this release exists to move. Asked once the user has seen what the app does,
 * the question reads as curiosity rather than a toll.
 *
 * <p><b>Layout.</b> Two columns of cards rather than a list of rows. Six full
 * width rows made the sheet as tall as the screen for a question worth two
 * seconds, and the grid keeps every option on one glance. Each card sizes to
 * the row, so a long translation (German, Arabic) wraps inside its own card
 * instead of pushing the layout — nothing here is measured in characters.
 */
/**
 * Will this sheet actually ask, for this user, right now?
 *
 * <p>{@code enabled} is ELIGIBILITY, not visibility: the sheet keeps its own
 * once-per-identity flag and stays silent after the first answer. Anything
 * that needs to stand aside for it — the rating prompt does — has to ask this
 * question rather than read the prop, and has to ask it HERE, because a
 * second copy of the flag key in another file is exactly how these two would
 * drift apart again.
 */
export async function sourceSheetWillAsk(userId: string | null): Promise<boolean> {
    if (!userId) return false;
    try {
        return !(await isFlagSet(flagFor(userId)));
    } catch {
        // Unreadable flag: assume it WILL ask, so a collision is avoided at
        // the cost of one deferred rating rather than risked at the cost of
        // two sheets at once.
        return true;
    }
}

export function SourceSheet({ enabled }: { enabled: boolean }) {
    const { t } = useTranslation();
    const userId = useAuthStore((s) => s.user?.id ?? null);
    const [visible, setVisible] = useState(false);
    const [chosen, setChosen] = useState<AcquisitionSource | null>(null);
    const rise = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        // No identity yet means no flag to check and nobody to attribute the
        // answer to — wait rather than ask into the void.
        if (!enabled || !userId) return;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;

        (async () => {
            if (await isFlagSet(flagFor(userId))) return;
            if (cancelled) return;
            timer = setTimeout(() => {
                if (!cancelled) setVisible(true);
            }, DELAY_MS);
        })();

        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [enabled, userId]);

    useEffect(() => {
        if (!visible) return;
        rise.setValue(0);
        Animated.timing(rise, {
            toValue: 1,
            duration: 320,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [visible]);

    // Marked seen on the way out, whichever exit was taken. Answering and
    // dismissing are both final: re-asking someone who skipped is the fastest
    // way to turn a harmless question into an irritation.
    const close = (answer?: AcquisitionSource) => {
        if (userId) setFlag(flagFor(userId)).catch(() => {});
        if (answer) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            recordAcquisitionSource(answer).catch(() => {});
            // Hold the selected state briefly so the tap is acknowledged before
            // the sheet leaves — a panel that vanishes on touch reads as a
            // mis-tap even when it worked.
            setChosen(answer);
            setTimeout(() => {
                setVisible(false);
                setChosen(null);
            }, 420);
            return;
        }
        setVisible(false);
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={() => close()}
        >
            <View
                style={{
                    flex: 1,
                    backgroundColor: theme.umber.sheetScrim,
                    justifyContent: "flex-end",
                }}
            >
                <Animated.View
                    style={{
                        opacity: rise,
                        transform: [
                            {
                                translateY: rise.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [28, 0],
                                }),
                            },
                        ],
                    }}
                >
                    <LinearGradient
                        colors={[theme.color.surfaceContainer, theme.color.surface]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={{
                            marginHorizontal: 14,
                            marginBottom: 28,
                            borderRadius: 30,
                            borderWidth: 1,
                            borderColor: "rgba(30,92,71,0.24)",
                            paddingHorizontal: 18,
                            paddingTop: 24,
                            paddingBottom: 10,
                        }}
                    >
                        {/* Grabber — signals "this is dismissible" before the
                            user reads a word of it. */}
                        <View
                            style={{
                                alignSelf: "center",
                                width: 38,
                                height: 4,
                                borderRadius: 2,
                                backgroundColor: "rgba(30,92,71,0.28)",
                                marginBottom: 20,
                            }}
                        />

                        <Text
                            style={{
                                ...theme.text.title,
                                fontSize: 20,
                                lineHeight: 27,
                                color: theme.color.onSurface,
                                textAlign: "center",
                            }}
                        >
                            {t("source.title")}
                        </Text>
                        {/* No subtitle. The question is one line long and the
                            icons are self-evident; a sentence explaining why we
                            ask turns a two-second tap into something to read. */}
                        <View style={{ height: 30 }} />

                        {/* Icon-only grid, PER_ROW across, chunked from OPTIONS
                            rather than hand-laid — changing PER_ROW or adding a
                            channel needs no layout edit. Rows are centred and
                            tiles are a fixed square, so a short final row keeps
                            its columns under the row above instead of stretching
                            to fill and breaking the grid.

                            Labels are gone by design: six words under six icons
                            made a two-second question look like a form, and the
                            translated ones were the longest thing on the sheet.
                            They survive as accessibilityLabel, so a screen reader
                            still hears "Instagram" rather than "button". */}
                        <View style={{ gap: TILE_GAP, alignItems: "center" }}>
                            {Array.from(
                                { length: Math.ceil(OPTIONS.length / PER_ROW) },
                                (_, row) => OPTIONS.slice(row * PER_ROW, row * PER_ROW + PER_ROW),
                            ).map((rowOptions, rowIndex) => (
                                <View
                                    key={rowIndex}
                                    style={{ flexDirection: "row", gap: TILE_GAP, justifyContent: "center" }}
                                >
                                    {rowOptions.map((opt) => {
                                        const active = chosen === opt.key;
                                        return (
                                            <Pressable
                                                key={opt.key}
                                                onPress={() => close(opt.key)}
                                                disabled={chosen !== null}
                                                accessibilityRole="button"
                                                accessibilityLabel={t(opt.labelKey)}
                                                style={({ pressed }) => ({
                                                    width: TILE,
                                                    height: TILE,
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    // Squircle rather than a circle:
                                                    // brand glyphs are square-ish and
                                                    // a circle crops their optical mass.
                                                    borderRadius: Math.round(TILE * 0.28),
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? "rgba(30,92,71,0.55)"
                                                        : "rgba(20,32,26,0.10)",
                                                    backgroundColor: active
                                                        ? "rgba(30,92,71,0.16)"
                                                        : pressed
                                                            ? "rgba(30,92,71,0.1)"
                                                            : "rgba(20,32,26,0.04)",
                                                })}
                                            >
                                                <Ionicons
                                                    name={active ? "checkmark-circle" : opt.icon}
                                                    size={Math.round(TILE * 0.36)}
                                                    color={active ? theme.color.goldMidday : theme.color.onSurfaceVariant}
                                                />
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            ))}
                        </View>

                        <Pressable
                            onPress={() => close()}
                            disabled={chosen !== null}
                            hitSlop={14}
                            style={{ paddingTop: 28, paddingBottom: 14, alignItems: "center" }}
                        >
                            <Text
                                style={{
                                    // The house uppercase label — the same one every
                                    // other dismissive action in the app uses. Keeps
                                    // this sheet from inventing a seventh text style.
                                    ...theme.text.label,
                                    color: theme.color.onSurfaceMuted,
                                }}
                            >
                                {t("source.skip")}
                            </Text>
                        </Pressable>
                    </LinearGradient>
                </Animated.View>
            </View>
        </Modal>
    );
}
