import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, InteractionManager, ActivityIndicator, I18nManager, type ImageSourcePropType } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";

import { theme } from "@/config/theme";
import { Ionicons } from "@expo/vector-icons";
import { useCatalogStore } from "@/stores/catalogStore";
import { useCreditStore } from "@/stores/creditStore";
import { useStudioStore } from "@/stores/studioStore";
import { useImagePicker } from "@/hooks/useImagePicker";
import { useEffectivePlanCode, useEffectiveFeatures } from "@/hooks/useEntitlement";
import { STUDIO_FEATURES, type StudioFeature } from "@/components/studio/featureCatalog";
import { HexMark } from "@/components/brand/HexMark";
import { TAB_BAR_HEIGHT, BOTTOM_SAFE_GAP } from "@/components/layout/GlassNavBar";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { StarIcon } from "@/components/studio/StudioIcons";
import { LockedToolSheet } from "@/components/studio/LockedToolSheet";
import { PhotoSourceSheet } from "@/components/studio/PhotoSourceSheet";
import { listRooms } from "@/services/rooms";
import { BeforeAfterSlider } from "@/components/studio/BeforeAfterSlider";
import { seasonMedia, seasonTitle, themeImage } from "@/components/studio/seasonMedia";
import { resolveFeatureCode } from "@/utils/featureCode";
import { track } from "@/services/analytics";
import type { DesignMode, RoomSummary, SeasonResponse } from "@/types/api";

const U = theme.umber;
const V = theme.v2;
const R = theme.v2Layout.radius;
const GUTTER = theme.v2Layout.gutterWide;

/**
 * Studio — the home screen, v4 (build 114, owner 14 Oct 2026).
 *
 * <p><b>What changed and why.</b> v3 asked for the photo first and showed the tools dimmed
 * underneath. The competitor pass of 14 Oct (12 apps, 1,700 reviews) and our own numbers said
 * the problem was not the order but the pitch: Style Transfer ran 6 times in 60 days against
 * 301 redesigns because its tile did not show what it does. So this screen now does one thing:
 * it shows what each tool makes, as a before/after, and asks "what shall we make?". The photo
 * comes on the next screen (add-room.tsx), with the chosen tool's own before/after still in
 * view. Oda tipi / stil / tema seçimi (the composer) is unchanged.
 *
 * <p><b>Seasons lead (V202).</b> The server lists the open seasons; the first is the hero — a
 * full-width before/after whose handle drifts on its own, the season's title from the server,
 * its theme thumbnails in a row — and any further season is an ordinary tile. No season, no
 * tile: a season ends as data.
 *
 * <p><b>Text.</b> One kicker, the tool names (verbs now: "Copy this look", "Furnish an empty
 * room"), PRO tags. No descriptions on tiles (owner: the descriptions in the design doc were
 * for him, not for the screen). This screen scrolls — it is a menu to browse, not a form. The
 * first-run coach marks left with the photo card; the intro screen (app/intro.tsx) does that
 * job now.
 *
 * <p><b>3.0.0 (owner, 20–21 Oct 2026).</b> One decision, for everyone, every time: "Add your room"
 * with the camera and the library as two doors on top, and the tools under it as SELECTABLE tiles —
 * the open season first and wide, pre-selected — so the photo goes straight to the chosen tool's
 * composer. The add-room screen (a tool's before/after plus the sample rooms) is no longer in the
 * flow: the owner did not want a second screen between the tile and the photo. The files stay for
 * the sample-result route, which nothing reaches from here any more.
 *
 * <p><b>Light theme and shelves (21 Dec 2026).</b> The screen follows roomframeai.com's feature
 * catalog: the same three groups in the same words (change the whole room / change one thing /
 * after the design), the same example room, white cards on the page with the label under the
 * picture instead of on a dark fade. Nothing about the flow changed: a tile still opens its
 * photo sheet, the season still leads, My Home is the third shelf.
 */
export default function Studio() {
    const { t, i18n } = useTranslation();
    const reduceMotion = useReduceMotion();
    const balance = useCreditStore((s) => s.balance);
    const planCode = useEffectivePlanCode();
    const features = useEffectiveFeatures();
    const seasons = useCatalogStore((s) => s.seasons);
    const ensureCatalog = useCatalogStore((s) => s.ensureLoaded);

    useFocusEffect(useCallback(() => { void ensureCatalog(); }, [ensureCatalog]));

    const isLocked = (mode: DesignMode) => {
        const code = resolveFeatureCode(mode, "STANDARD");
        return features.length > 0 && !(features.find((f) => f.featureCode === code)?.enabled ?? true);
    };

    /** The locked tool whose sample is on screen, or null. */
    const [lockedPreview, setLockedPreview] = useState<{ mode: string; season: SeasonResponse | null } | null>(null);

    /**
     * Arrival with a tool already chosen (2.3.0): the welcome screen after a purchase sends
     * "Empty Room", "Style Transfer"… as `intent`. 4.1.0: it opens that tool's photo sheet.
     */
    const { intent } = useLocalSearchParams<{ intent?: string }>();
    const handledIntent = useRef<string | null>(null);
    useEffect(() => {
        if (!intent || handledIntent.current === intent) return;
        handledIntent.current = intent;
        router.setParams({ intent: undefined } as never);
        const feature = STUDIO_FEATURES.find((f) => f.key === intent);
        if (feature) InteractionManager.runAfterInteractions(() => choose(feature, null));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [intent]);

    const seasonal = STUDIO_FEATURES.find((f) => f.key === "SEASONAL")!;
    const redesign = STUDIO_FEATURES.find((f) => f.key === "REDESIGN")!;
    const roomTools = STUDIO_FEATURES.filter((f) => f.key !== "SEASONAL" && f.aisle === 0);
    const pieceTools = STUDIO_FEATURES.filter((f) => f.aisle === 1);
    const [hero, ...moreSeasons] = seasons;
    const seasonLocked = isLocked("SEASONAL");

    /*
     * My Home: the rooms this account has, newest activity first. Read on every focus — a
     * design finished since the last visit is a new room or a new cover. A failure, or a
     * server that does not know rooms, leaves the tile in its empty state, which still works.
     */
    const [rooms, setRooms] = useState<RoomSummary[]>([]);
    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            listRooms(0, 6)
                .then((res) => { if (!cancelled && Array.isArray(res?.content)) setRooms(res.content); })
                .catch(() => {});
            return () => { cancelled = true; };
        }, []),
    );

    /**
     * What a tap asked for: a tool (and the season, for a seasonal tile). `home` marks the
     * My Home tile's "first room" — it runs as a redesign but keeps the tile's own name and ring.
     */
    type Target = { feature: StudioFeature; season: SeasonResponse | null; home?: boolean };
    /** The tile whose photo sheet is open. Nothing is selected until a tile is tapped. */
    const [sheet, setSheet] = useState<Target | null>(null);
    /** The tile whose photo is being picked or uploaded — it carries the spinner. */
    const [busy, setBusy] = useState<Target | null>(null);
    const sameTarget = (a: Target | null, feature: StudioFeature, season: SeasonResponse | null, home = false) =>
        a != null && a.feature.id === feature.id && (a.season?.code ?? null) === (season?.code ?? null) && Boolean(a.home) === home;

    const { pickImage, isUploading } = useImagePicker();
    const [previewUri, setPreviewUri] = useState<string | null>(null);

    const choose = (feature: StudioFeature, season: SeasonResponse | null) => {
        if (busy) return;
        Haptics.selectionAsync();
        if (isLocked(feature.key)) {
            track("locked_preview_shown", { mode: feature.key, season: season?.code ?? null });
            setLockedPreview({ mode: feature.key, season });
            return;
        }
        track("tool_tile_select", { mode: feature.key, tool: feature.tool ?? null, season: season?.code ?? null });
        setSheet({ feature, season });
    };

    /** My Home: the rooms when there are any (the one room itself when it is the only one), the first photo when there are none. */
    const openHome = () => {
        if (busy) return;
        Haptics.selectionAsync();
        track("home_tile_tapped", { rooms: rooms.length });
        if (rooms.length === 1) router.push(`/my-room/${rooms[0].inputFileId}` as never);
        else if (rooms.length > 1) router.navigate("/(tabs)/gallery" as never);
        else setSheet({ feature: redesign, season: null, home: true });
    };

    const closeSheet = () => {
        if (sheet) track("photo_sheet_closed", { mode: sheet.feature.key, season: sheet.season?.code ?? null });
        setSheet(null);
    };

    /** The sheet's answer: the photo goes to the tapped tool. Pushed, not replaced — this is the tab's root. */
    const addPhoto = async (kind: "camera" | "gallery") => {
        const target = sheet;
        if (!target || busy) return;
        Haptics.selectionAsync();
        const { feature, season } = target;
        track("add_room_source", { mode: feature.key, source: kind, season: season?.code ?? null, from: target.home ? "home_tile" : "sheet" });
        setSheet(null);
        setBusy(target);
        // The sheet is an RN Modal: the consent sheet, the permission prompt and the system
        // picker are all presented natively, and a presentation started while another is
        // still going away is dropped by iOS. Let the sheet leave first.
        await new Promise<void>((resolve) => InteractionManager.runAfterInteractions(() => resolve()));
        const picked = await pickImage(kind, { onPreview: setPreviewUri }).catch(() => null);
        setPreviewUri(null);
        setBusy(null);
        if (!picked) return;
        track("photo_added", { mode: feature.key, source: kind, season: season?.code ?? null });
        const st = useStudioStore.getState();
        st.setPhoto(picked);
        st.setMode(feature.key);
        st.setSeasonCode(season?.code ?? null);
        if (feature.key === "INPAINT") {
            router.push((feature.tool ? `/studio/smart-edit?tool=${feature.tool}` : "/studio/smart-edit") as never);
        } else if (feature.key === "STYLE_TRANSFER") {
            router.push("/studio/style-transfer" as never);
        } else {
            router.push("/studio/composer" as never);
        }
    };

    /** Ringed while its sheet is open or its photo is on the way; never before a tap. */
    const tileState = (feature: StudioFeature, season: SeasonResponse | null, home = false) => {
        const uploading = sameTarget(busy, feature, season, home);
        return {
            selected: uploading || sameTarget(sheet, feature, season, home),
            busy: uploading && isUploading,
            previewUri: uploading ? previewUri : null,
        };
    };

    const sheetMedia = (() => {
        if (!sheet) return null;
        if (sheet.season) {
            const m = seasonMedia(sheet.season);
            return m ? { before: m.before, after: m.after } : null;
        }
        const m = sheet.feature.media as { before?: number; after?: number };
        return m.before && m.after ? { before: m.before, after: m.after } : null;
    })();
    const sheetTitle = !sheet ? ""
        : sheet.home ? t("my_room.kicker")
        : sheet.season ? seasonTitle(sheet.season, i18n.language)
        : t(sheet.feature.titleKey);

    const toolTile = (f: StudioFeature) => {
        const m = f.media as { before?: number; after?: number; image?: number; reference?: number };
        return (
            <ToolTile
                key={f.id}
                label={t(f.titleKey)}
                before={m.before ?? m.image!}
                after={m.after ?? m.image!}
                reference={m.reference}
                locked={isLocked(f.key)}
                {...tileState(f, null)}
                onPress={() => choose(f, null)}
            />
        );
    };

    return (
        <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: U.ground }}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: TAB_BAR_HEIGHT + BOTTOM_SAFE_GAP + 8, gap: 12 }}
            >
                <Header balance={balance} planCode={planCode} />

                <Text style={{ ...V.displayM, color: U.ink, marginTop: 8 }} accessibilityRole="header">
                    {t("studio.pick_what_to_make")}
                </Text>

                <ShelfHead text={t("studio.aisle_room")} first />

                {hero && (
                    <SeasonHero
                        season={hero}
                        locale={i18n.language}
                        locked={seasonLocked}
                        newTag={isNew(hero) ? t("studio.seasonal_new") : undefined}
                        reduceMotion={reduceMotion}
                        {...tileState(seasonal, hero)}
                        onPress={() => choose(seasonal, hero)}
                    />
                )}

                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                    {roomTools.map(toolTile)}
                    {moreSeasons.map((s) => {
                        const m = seasonMedia(s);
                        return m ? (
                            <ToolTile
                                key={s.code}
                                label={seasonTitle(s, i18n.language)}
                                before={m.before}
                                after={m.after}
                                locked={seasonLocked}
                                newTag={isNew(s) ? t("studio.seasonal_new") : undefined}
                                {...tileState(seasonal, s)}
                                onPress={() => choose(seasonal, s)}
                            />
                        ) : null;
                    })}
                </View>

                <ShelfHead text={t("studio.aisle_piece")} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                    {pieceTools.map(toolTile)}
                </View>

                <ShelfHead text={t("studio.aisle_after")} />
                <HomeTile
                    label={t("my_room.kicker")}
                    rooms={rooms}
                    {...tileState(redesign, null, true)}
                    onPress={openHome}
                />
            </ScrollView>

            {sheet && (
                <PhotoSourceSheet
                    title={sheetTitle}
                    before={sheetMedia?.before as never}
                    after={sheetMedia?.after as never}
                    onPick={addPhoto}
                    onClose={closeSheet}
                />
            )}

            {lockedPreview && (
                <LockedToolSheet
                    mode={lockedPreview.mode}
                    season={lockedPreview.season}
                    onClose={() => setLockedPreview(null)}
                    onUnlock={() => {
                        track("locked_preview_upgrade", { mode: lockedPreview.mode });
                        setLockedPreview(null);
                        // The sheet is an RN Modal: open the paywall once it has gone, so the
                        // push does not land in the same frame as the dismissal (sekme-gezgini).
                        InteractionManager.runAfterInteractions(() =>
                            router.push("/paywall?source=FEATURE_TILE" as never),
                        );
                    }}
                />
            )}
        </SafeAreaView>
    );
}

/** "NEW" for the first two weeks of a season. */
function isNew(season: SeasonResponse): boolean {
    if (!season.startsAt) return false;
    const started = Date.parse(season.startsAt);
    return Number.isFinite(started) && Date.now() - started < 14 * 24 * 3_600_000;
}

/* ── hero ───────────────────────────────────────────────────────────── */

const HERO_HEIGHT = 196;

/**
 * The leading season, full width: its before/after with a drifting handle (the sweep is the
 * invitation; a touch anywhere opens the flow), the title bottom-left, the theme thumbnails
 * bottom-right so the choice inside is visible before the tap, a NEW tag and a PRO tag when
 * the plan does not include it. It lifts off the page with a shadow; the green ring appears
 * only while it is selected.
 */
function SeasonHero({
    season, locale, locked, newTag, reduceMotion, selected, busy, previewUri, onPress,
}: {
    season: SeasonResponse; locale: string; locked: boolean; newTag?: string; reduceMotion: boolean;
    selected?: boolean; busy?: boolean; previewUri?: string | null; onPress: () => void;
}) {
    const m = seasonMedia(season);
    const title = seasonTitle(season, locale);
    if (!m) return null;
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={locked ? `${title}, PRO` : title}
            accessibilityState={selected ? { selected: true } : undefined}
            style={{ height: HERO_HEIGHT, borderRadius: R.card, backgroundColor: U.surface, ...theme.elevation.md }}
        >
          <View style={{ flex: 1, borderRadius: R.card, overflow: "hidden" }}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <BeforeAfterSlider
                    before={m.before as never}
                    after={m.after as never}
                    radius={R.card}
                    initial={0.5}
                    interactive={false}
                    autoSweep
                    reduceMotion={reduceMotion}
                />
            </View>
            <LinearGradient
                pointerEvents="none"
                colors={U.photoShade}
                style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }}
            />
            <View pointerEvents="none" style={{ position: "absolute", left: 14, right: 14, bottom: 12, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ ...V.displayS, fontSize: 22, lineHeight: 26, color: U.onPhoto, flexShrink: 1 }} numberOfLines={2}>{title}</Text>
                <View style={{ flexDirection: "row" }}>
                    {season.themes.slice(0, 4).map((th, i) => {
                        const src = themeImage(th);
                        return src ? (
                            <View key={th.code} style={{ width: 30, height: 30, borderRadius: 15, overflow: "hidden", borderWidth: 1.5, borderColor: U.onPhoto, marginLeft: i ? -8 : 0, backgroundColor: U.surface }}>
                                <ExpoImage source={src as never} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                            </View>
                        ) : null;
                    })}
                </View>
            </View>
            {newTag && !locked ? <Tag text={`✦ ${newTag}`} /> : null}
            {locked ? <Tag text="PRO" dark /> : null}
            {busy ? <Uploading previewUri={previewUri} /> : null}
            {selected && !busy ? <Check topLeft /> : null}
            {selected ? <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, borderRadius: R.card, borderWidth: 2.5, borderColor: U.accent }} /> : null}
          </View>
        </Pressable>
    );
}

function Tag({ text, dark }: { text: string; dark?: boolean }) {
    return (
        <View pointerEvents="none" style={{ position: "absolute", top: 10, right: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.pill, backgroundColor: dark ? U.photoChrome : U.sun }}>
            <Text style={{ ...V.captionStrong, fontSize: 10, letterSpacing: 1.2, color: dark ? U.onPhoto : U.ink }}>{text}</Text>
        </View>
    );
}

/* ── tool tiles ─────────────────────────────────────────────────────── */

const TILE_PHOTO = 132;

/**
 * Two across, a card as on the website's shelves: white, the tool's result on top with the room
 * as it was inset top-left (and the reference photo beside it for "Copy this look"), the name
 * underneath in ink. Every tile reads before → after without a tap. PRO tag top-right. A green
 * ring while pressed, and while the tile's photo sheet is open or its photo is uploading.
 */
function ToolTile({
    label, before, after, reference, locked, newTag, selected, busy, previewUri, onPress,
}: {
    label: string;
    before: ImageSourcePropType | { uri: string };
    after: ImageSourcePropType | { uri: string };
    reference?: ImageSourcePropType;
    locked: boolean;
    newTag?: string;
    /** 4.1.0: its photo sheet is open, or its photo is on the way — a ring and a check. */
    selected?: boolean;
    /** The photo for this tool is being read or uploaded. */
    busy?: boolean;
    previewUri?: string | null;
    onPress: () => void;
}) {
    const [pressed, setPressed] = useState(false);
    const inner = R.tile - 5;
    return (
        <Pressable
            onPress={onPress}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            accessibilityRole="button"
            accessibilityLabel={locked ? `${label}, PRO` : label}
            accessibilityState={selected ? { selected: true } : undefined}
            style={{ width: "48.5%", flexGrow: 1, borderRadius: R.tile, padding: 5, backgroundColor: U.white, ...theme.elevation.sm }}
        >
            <View style={{ height: TILE_PHOTO, borderRadius: inner, overflow: "hidden", backgroundColor: U.surface }}>
                <ExpoImage source={after as never} style={StyleSheet.absoluteFill} contentFit="cover" />
                {/* The inset(s): before, and the reference for the transfer tool. */}
                <View pointerEvents="none" style={{ position: "absolute", top: 7, left: 7, flexDirection: "row", gap: 4 }}>
                    <Inset source={before} />
                    {reference ? <Inset source={reference} /> : null}
                </View>
                {locked ? <Tag text="PRO" dark /> : null}
                {!locked && newTag ? <Tag text={`✦ ${newTag}`} /> : null}
                {busy ? <Uploading previewUri={previewUri} /> : null}
                {selected && !busy ? <Check /> : null}
            </View>
            <View style={{ minHeight: 44, paddingHorizontal: 7, paddingTop: 8, paddingBottom: 6 }}>
                <Text style={{ ...V.row, fontSize: 13.5, lineHeight: 17, letterSpacing: -0.1, color: U.ink }} numberOfLines={2}>
                    {label}
                </Text>
            </View>
            <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, borderRadius: R.tile, borderWidth: selected ? 2.5 : pressed ? 1.5 : StyleSheet.hairlineWidth, borderColor: selected || pressed ? U.accent : U.lineNeutral }} />
        </Pressable>
    );
}

/** The room the user just chose, dimmed under a spinner, on the tile it was chosen for. */
function Uploading({ previewUri }: { previewUri?: string | null }) {
    return (
        <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, backgroundColor: U.overlayScrim, alignItems: "center", justifyContent: "center" }}>
            {previewUri ? <ExpoImage source={{ uri: previewUri }} style={{ ...StyleSheet.absoluteFillObject, opacity: 0.5 }} contentFit="cover" /> : null}
            <ActivityIndicator color={U.onPhoto} />
        </View>
    );
}

/* ── my home ────────────────────────────────────────────────────────── */

const HOME_HEIGHT = 112;

/**
 * My Home, full width under the season (4.1.0). Until here its only door was a 13pt
 * heading in the gallery. The tile is the user's own work: the newest room's latest
 * design fills it, the other rooms sit bottom-right as the season's themes do on the
 * hero. Before the first room it shows the redesign sample and a plus — the tap then
 * asks for the first photo. One label, no description.
 */
function HomeTile({
    label, rooms, selected, busy, previewUri, onPress,
}: {
    label: string; rooms: RoomSummary[]; selected?: boolean; busy?: boolean; previewUri?: string | null; onPress: () => void;
}) {
    const covers = rooms.filter((r) => r.coverUrl);
    const lead = covers[0];
    const others = covers.slice(1, 4);
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={selected ? { selected: true } : undefined}
            style={{ height: HOME_HEIGHT, borderRadius: R.card, overflow: "hidden", backgroundColor: U.surface }}
        >
            <ExpoImage
                // A room's cover is a presigned URL that changes on every read; keyed by the
                // room, the picture is not fetched again on each return to the tab.
                source={lead ? { uri: lead.coverUrl!, cacheKey: `room-cover-${lead.id}-${lead.lastActivityAt}` } : require("@/assets/catalog/room-boho.webp")}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={200}
            />
            <LinearGradient
                pointerEvents="none"
                colors={["rgba(20,32,26,0.12)", "rgba(20,32,26,0.78)"]}
                style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={{ position: "absolute", left: 14, right: 14, bottom: 12, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
                    <Ionicons name="home-outline" size={18} color={U.onPhoto} />
                    <Text style={{ ...V.displayS, fontSize: 22, lineHeight: 26, color: U.onPhoto, flexShrink: 1 }} numberOfLines={1}>{label}</Text>
                </View>
                {lead ? (
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                        {others.map((r, i) => (
                            <View key={r.id} style={{ width: 34, height: 34, borderRadius: 9, overflow: "hidden", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.7)", marginLeft: i ? -8 : 0, backgroundColor: U.surface }}>
                                <ExpoImage source={{ uri: r.coverUrl!, cacheKey: `room-cover-${r.id}-${r.lastActivityAt}` }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                            </View>
                        ))}
                        <Ionicons name={I18nManager.isRTL ? "chevron-back" : "chevron-forward"} size={18} color="#fff" style={{ marginLeft: 6 }} />
                    </View>
                ) : (
                    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: U.photoPlate, alignItems: "center", justifyContent: "center" }}>
                        <Ionicons name="add" size={20} color={U.ink} />
                    </View>
                )}
            </View>
            {busy ? <Uploading previewUri={previewUri} /> : null}
            <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, borderRadius: R.card, borderWidth: selected ? 2.5 : 0, borderColor: U.accent }} />
        </Pressable>
    );
}

/** A shelf's heading: the website's three groups, in its words. */
function ShelfHead({ text, first }: { text: string; first?: boolean }) {
    return (
        <Text
            accessibilityRole="header"
            style={{ fontFamily: "Inter-SemiBold", fontSize: 17, lineHeight: 22, letterSpacing: -0.3, color: U.ink, marginTop: first ? 4 : 14 }}
        >
            {text}
        </Text>
    );
}

/** The green check on the selected tile: bottom-right on a tile, top-left on the season hero (its theme thumbnails sit bottom-right, the NEW tag top-right). */
function Check({ topLeft }: { topLeft?: boolean }) {
    return (
        <View pointerEvents="none" style={{ position: "absolute", ...(topLeft ? { left: 10, top: 10 } : { right: 10, bottom: 10 }), width: 24, height: 24, borderRadius: 12, backgroundColor: U.accent, borderWidth: 1.5, borderColor: U.onPhoto, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={14} color={U.buttonInk} />
        </View>
    );
}

function Inset({ source }: { source: ImageSourcePropType | { uri: string } }) {
    return (
        <View style={{ width: 50, height: 40, borderRadius: 8, overflow: "hidden", borderWidth: 1.5, borderColor: U.onPhoto, backgroundColor: U.surface }}>
            <ExpoImage source={source as never} style={{ width: "100%", height: "100%" }} contentFit="cover" />
        </View>
    );
}

/* ── header ─────────────────────────────────────────────────────────── */

/**
 * The credit pill is the ONLY place credits appear on this screen; since 2.5.0 no outline
 * either, just the star and the number (owner, 14 Oct). Drawn 34pt tall, hitSlop to 44.
 */
function Header({ balance, planCode }: { balance: number; planCode: string | null }) {
    const { t } = useTranslation();
    // The next FREE credit's date comes from the server (FreeCreditClock: seven days
    // after the later of the last grant and the last spend). The app used to assume
    // "next UTC midnight", which stopped being true when the drip went weekly.
    const nextFreeCreditAt = useCreditStore((s) => s.nextFreeCreditAt);
    const ceiling = useCreditStore((s) => s.freeCreditCeiling);
    const refillLabel = (() => {
        if (!nextFreeCreditAt) return null;
        const ms = new Date(nextFreeCreditAt).getTime() - Date.now();
        if (!Number.isFinite(ms) || ms <= 0) return null;
        const hours = Math.ceil(ms / 3_600_000);
        if (hours <= 24) return t("studio.refill_in", { hours });
        return t("studio.refill_in_days", { count: Math.ceil(ms / 86_400_000) });
    })();
    // At or above the ceiling the drip does not fire. FREE only — a subscriber's credits do not trickle.
    const showRefill = planCode === "FREE" && balance < ceiling && refillLabel != null;

    return (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <HexMark width={16} height={18} color={U.accent} />
                <Text style={{ fontFamily: "Inter-SemiBold", fontSize: 17, letterSpacing: -0.4, color: U.ink }}>Roomframe AI</Text>
            </View>

            <Pressable
                onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/paywall?source=CREDIT_PILL" as never);
                }}
                accessibilityRole="button"
                accessibilityLabel={t("credits.balance_label", { count: balance })}
                hitSlop={{ top: 5, bottom: 5, left: 8, right: 8 }}
                style={{ height: 34, minWidth: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4 }}
            >
                <StarIcon color={U.accentBright} />
                <Text style={{ fontFamily: "Inter-SemiBold", fontSize: 13, color: U.accentBright }}>{balance}</Text>
                {showRefill && (
                    <Text style={{ fontFamily: "Inter-Medium", fontSize: 11, color: U.inkMuted }}>
                        {refillLabel}
                    </Text>
                )}
            </Pressable>
        </View>
    );
}
