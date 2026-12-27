/**
 * "My Home" — one room (4.0.0).
 *
 * <p>A room is a photo and everything made from it. The gallery already groups
 * designs that way; this is the screen a group opens into, and the place a
 * push about the room lands ("try another style", "a friend voted"). Top to
 * bottom: the room's name (the user's own, editable in place), the photo it
 * started from, every version newest first, the door to another style, the
 * friends' vote, and the pieces saved from its designs.
 *
 * <p>Opened by the PHOTO's file id, because that is what a job, a gallery
 * group and a notification all carry; the server creates its room row on that
 * first read and everything written from here uses the id it answers with.
 *
 * <p>A root-stack screen, like the result: it is pushed over the tabs and
 * leaves through utils/tabNavigation, never by replacing into a tab. Opened
 * cold from a notification it needs nothing from the stores — the request
 * carries its own token (services/api) and the root layout only routes a tap
 * once the session is hydrated.
 *
 * <p>Read again on every focus (a design opened from here can be restyled, a
 * piece saved, and both change this screen) and, while a vote is open, every
 * twenty seconds — votes arrive from people who are not in the app.
 */
import { useCallback, useMemo, useRef, useState } from "react";
import {
  View, Text, ScrollView, Pressable, RefreshControl, Alert, Share, Platform, useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useCatalogLabel } from "@/hooks/useCatalogLabel";
import { getFileDownloadUrl } from "@/services/files";
import {
  createShare, getRoomByFile, removeShopItem, renameRoom, revokeShare,
} from "@/services/rooms";
import { backToTab } from "@/utils/tabNavigation";
import { restyleRoom } from "@/utils/restyleRoom";
import { openShopSearch } from "@/utils/openShopSearch";
import { outputCacheKey } from "@/utils/outputCacheKey";
import { HeaderButton } from "@/components/ui/HeaderButton";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { RoomTitle } from "@/components/room/RoomTitle";
import { VersionCard } from "@/components/room/VersionCard";
import { AskFriendCard } from "@/components/room/AskFriendCard";
import { ShopItemRow } from "@/components/shop/ShopItemRow";
import { track } from "@/services/analytics";
import type { RoomDetail, ShopItem } from "@/types/api";

const U = theme.umber;
const V = theme.v2;
const L = theme.v2Layout;

/** A friends' vote takes two to four designs (the server's rule). */
const SHARE_MIN = 2;
const SHARE_MAX = 4;
/** How often an open vote is read again while the screen is in front. */
const VOTE_POLL_MS = 20_000;
const GRID_GAP = 10;

interface Version {
  outputId: string;
  jobId: string;
  url: string;
  cacheKey: string;
  styleName: string;
  createdAt: string;
}

export default function MyRoomScreen() {
  const { t, i18n } = useTranslation();
  const catalogLabel = useCatalogLabel();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const authHeaders = useAuthHeaders();
  const { fileId } = useLocalSearchParams<{ fileId: string }>();

  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const roomRef = useRef<RoomDetail | null>(null);
  roomRef.current = room;
  const openedReported = useRef(false);

  /**
   * Read the room. A failure only becomes the error state when there is
   * nothing on screen yet: a refresh that fails leaves the room as it was.
   */
  const load = useCallback(async () => {
    if (!fileId) {
      setFailed(true);
      return;
    }
    try {
      const data = await getRoomByFile(fileId);
      setRoom(data);
      setFailed(false);
      // 4.1.0 — the room was on screen, once per visit (the read repeats on every focus
      // and every vote poll). My Home had no event of any kind until here.
      if (!openedReported.current) {
        openedReported.current = true;
        track("room_opened", {
          versions: data.designs?.length ?? 0,
          has_share: Boolean(data.share),
          saved_items: data.shopList?.length ?? 0,
        });
      }
    } catch {
      if (!roomRef.current) setFailed(true);
    }
  }, [fileId]);

  // Every focus, the first included; and the open vote on a timer between.
  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(() => {
        if (roomRef.current?.share) load();
      }, VOTE_POLL_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const retry = () => {
    setFailed(false);
    load();
  };

  // A notification can open this screen as the only one on the stack.
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else backToTab("gallery");
  };

  /* ── Versions: every picture made from this photo, newest first ── */
  const versions: Version[] = useMemo(
    () =>
      (room?.designs ?? []).flatMap((j) =>
        (j.outputs ?? [])
          .filter((o) => !(o.mimeType ?? "").startsWith("video/"))
          .map((o) => ({
            outputId: o.id,
            jobId: j.id,
            // Presigned, like every output — no auth header (S3 refuses both at once).
            url: o.url,
            cacheKey: outputCacheKey(o),
            styleName: j.designStyleName ?? "",
            createdAt: j.finishedAt || j.createdAt,
          })),
      ),
    [room?.designs],
  );
  const thumbs = useMemo(() => {
    const map: Record<string, { url: string; cacheKey: string }> = {};
    for (const v of versions) map[v.outputId] = { url: v.url, cacheKey: v.cacheKey };
    return map;
  }, [versions]);

  const dateOf = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
  };

  /* ── Rename ── */
  const handleRename = async (name: string | null) => {
    if (!room) return;
    try {
      const saved = await renameRoom(room.id, name);
      setRoom((r) => (r ? { ...r, name: saved.name } : r));
      track("room_renamed");
    } catch (e) {
      Alert.alert(t("errors.generic"));
      throw e;
    }
  };

  /* ── Ask a friend ──────────────────────────────────────────────────
   * Choosing happens on the version cards: the door in the card below
   * turns them into checkboxes, brings them into view, and a bar pinned to
   * the bottom carries the count and "Create link" — the cards and the
   * button are never on screen apart.
   */
  const scrollRef = useRef<ScrollView>(null);
  const versionsY = useRef(0);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [stopping, setStopping] = useState(false);

  const startSelecting = () => {
    Haptics.selectionAsync();
    track("friend_vote_choose_tapped", { versions: versions.length });
    setPicked([]);
    setSelecting(true);
    scrollRef.current?.scrollTo({ y: Math.max(0, versionsY.current - 12), animated: true });
  };

  const togglePick = (outputId: string) => {
    setPicked((p) => {
      if (p.includes(outputId)) return p.filter((x) => x !== outputId);
      if (p.length >= SHARE_MAX) return p;
      return [...p, outputId];
    });
    Haptics.selectionAsync();
  };

  /** The system share sheet with the vote's link. iOS takes the link on its own; Android only reads `message`. */
  const openShareSheet = (url: string) => {
    const message = t("my_room.share_message");
    Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}` }).catch(() => {});
  };

  const handleCreate = async () => {
    if (!room || creating || picked.length < SHARE_MIN) return;
    setCreating(true);
    try {
      const share = await createShare(room.id, picked);
      setRoom((r) => (r ? { ...r, share } : r));
      setSelecting(false);
      setPicked([]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      track("friend_vote_created", { options: picked.length });
      track("friend_vote_shared", { again: false });
      openShareSheet(share.url);
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setCreating(false);
    }
  };

  const handleStop = async () => {
    if (!room || stopping) return;
    setStopping(true);
    try {
      const totalVotes = room.share?.totalVotes ?? null;
      await revokeShare(room.id);
      track("friend_vote_stopped", { total_votes: totalVotes });
      setRoom((r) => (r ? { ...r, share: null } : r));
      setConfirmStop(false);
    } catch {
      setConfirmStop(false);
      Alert.alert(t("errors.generic"));
    } finally {
      setStopping(false);
    }
  };

  /* ── Shopping list ── */
  const [removing, setRemoving] = useState<string[]>([]);
  const handleRemoveItem = async (item: ShopItem) => {
    if (!room || !item.id || removing.includes(item.id)) return;
    const id = item.id;
    Haptics.selectionAsync();
    setRemoving((x) => [...x, id]);
    try {
      await removeShopItem(room.id, id);
      setRoom((r) => (r ? { ...r, shopList: r.shopList.filter((x) => x.id !== id) } : r));
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setRemoving((x) => x.filter((y) => y !== id));
    }
  };

  const cardW = Math.floor((width - L.gutterWide * 2 - GRID_GAP) / 2);
  const cardH = Math.round(cardW * 1.22);

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 4, paddingBottom: 12, gap: 8 }}>
      <HeaderButton icon="chevron-back" label={t("common.back")} onPress={goBack} />
      <Text style={{ ...V.kicker, color: U.accent, flex: 1, textAlign: "center" }} numberOfLines={1}>
        {t("my_room.kicker")}
      </Text>
      {/* The back button's twin, so the kicker sits on the screen's centre. */}
      <View style={{ width: 44 }} />
    </View>
  );

  /* ── Nothing to show yet: the error, or the skeleton ── */
  if (!room) {
    return (
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: U.ground }}>
        <View style={{ flex: 1, paddingHorizontal: L.gutterWide }}>
          {header}
          {failed ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingBottom: 80 }}>
              <Ionicons name="alert-circle-outline" size={40} color={U.inkMuted} />
              <Text style={{ ...V.body, fontSize: 15, color: U.ink, textAlign: "center" }}>
                {t("my_room.load_failed")}
              </Text>
              <Pressable
                onPress={retry}
                accessibilityRole="button"
                accessibilityLabel={t("common.retry")}
                style={{
                  height: 48, paddingHorizontal: 28, borderRadius: L.radius.button,
                  borderWidth: 1, borderColor: U.accent, alignItems: "center", justifyContent: "center",
                }}
              >
                <Text style={{ ...V.row, color: U.accentBright }}>{t("common.retry")}</Text>
              </Pressable>
            </View>
          ) : (
            <View accessible accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} style={{ gap: 16 }}>
              <Bone width="62%" height={30} />
              <Bone width="100%" height={98} radius={L.radius.card} />
              <Bone width="34%" height={18} />
              <View style={{ flexDirection: "row", gap: GRID_GAP }}>
                <Bone width={cardW} height={cardH} radius={L.radius.card} />
                <Bone width={cardW} height={cardH} radius={L.radius.card} />
              </View>
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const roomTypeLabel = catalogLabel("room", room.roomTypeName);
  const fallbackName = roomTypeLabel || t("my_room.default_name");
  // The photo: presigned by the server; the authenticated proxy if it ever comes without one.
  const beforeSource = room.beforeUrl
    ? { uri: room.beforeUrl, cacheKey: `input-${room.inputFileId}` }
    : { uri: getFileDownloadUrl(room.inputFileId), headers: authHeaders, cacheKey: `input-${room.inputFileId}` };
  const canCreate = picked.length >= SHARE_MIN && !creating;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: U.ground }}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: L.gutterWide,
          // Room for the pinned bar while choosing; the home indicator otherwise.
          paddingBottom: (selecting ? 96 : 24) + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={U.accent} colors={[U.accent]} />
        }
      >
        {header}

        <RoomTitle name={room.name} fallback={fallbackName} onRename={handleRename} />

        {/* The photo it all started from — small: the designs are the subject. */}
        <View
          accessible
          accessibilityLabel={[t("result.before"), roomTypeLabel].filter(Boolean).join(", ")}
          style={{
            marginTop: 14, padding: 10, gap: 14, flexDirection: "row", alignItems: "center",
            borderRadius: L.radius.card, backgroundColor: U.surface,
            borderWidth: 1, borderColor: U.lineNeutral,
          }}
        >
          <Image
            source={beforeSource}
            style={{ width: 104, height: 78, borderRadius: L.radius.thumb, backgroundColor: U.sheetSurface }}
            contentFit="cover"
            transition={200}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ ...V.kicker, color: U.inkMuted }}>{t("result.before")}</Text>
            {roomTypeLabel ? (
              <Text style={{ ...V.row, color: U.ink }} numberOfLines={1}>{roomTypeLabel}</Text>
            ) : null}
            <Text style={{ ...V.rowQuiet, color: U.inkMuted }} numberOfLines={1}>
              {t("gallery.v3_count", { count: versions.length })}
            </Text>
          </View>
        </View>

        {/* Versions */}
        <View
          onLayout={(e) => { versionsY.current = e.nativeEvent.layout.y; }}
          style={{ marginTop: 24, gap: 12 }}
        >
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
            <Text accessibilityRole="header" style={{ ...V.displayXS, color: U.ink }}>
              {t("my_room.versions")}
            </Text>
            {selecting ? (
              <Text style={{ ...V.rowQuiet, color: U.accentBright }}>{t("my_room.ask_pick_hint")}</Text>
            ) : null}
          </View>

          {versions.length === 0 ? (
            <Text style={{ ...V.rowQuiet, color: U.inkMuted }}>{t("my_room.empty")}</Text>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP }}>
              {versions.map((v) => {
                const selected = picked.includes(v.outputId);
                return (
                  <VersionCard
                    key={v.outputId}
                    width={cardW}
                    height={cardH}
                    imageUrl={v.url}
                    cacheKey={v.cacheKey}
                    title={catalogLabel("style", v.styleName) || t("gallery.design_fallback")}
                    caption={dateOf(v.createdAt)}
                    selecting={selecting}
                    selected={selected}
                    full={selecting && !selected && picked.length >= SHARE_MAX}
                    onPress={() => {
                      if (selecting) {
                        togglePick(v.outputId);
                      } else {
                        Haptics.selectionAsync();
                        router.push(`/result/${v.jobId}` as never);
                      }
                    }}
                  />
                );
              })}
            </View>
          )}
        </View>

        {/* The way back into the product from a room: the same photo, another style. */}
        <Pressable
          onPress={() => restyleRoom({
            inputFileId: room.inputFileId,
            designMode: room.designs[0]?.designMode,
            roomTypeName: room.roomTypeName ?? room.designs[0]?.roomTypeName,
            designStyleName: room.designs[0]?.designStyleName,
          })}
          accessibilityRole="button"
          accessibilityLabel={t("gallery.another_style_on_room")}
          style={{ marginTop: 20 }}
        >
          <LinearGradient
            colors={[U.accentBright, U.accent]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              height: 56, borderRadius: L.radius.button, paddingHorizontal: 16,
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            <Ionicons name="add" size={20} color={U.buttonInk} />
            <Text style={{ ...V.button, color: U.buttonInk, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>
              {t("gallery.another_style_on_room")}
            </Text>
          </LinearGradient>
        </Pressable>

        <View style={{ marginTop: 24 }}>
          <AskFriendCard
            versionCount={versions.length}
            share={room.share}
            thumbs={thumbs}
            labelOf={(label) => catalogLabel("style", label)}
            onChoose={startSelecting}
            onShareAgain={() => {
              if (!room.share) return;
              track("friend_vote_shared", { again: true });
              openShareSheet(room.share.url);
            }}
            onStop={() => setConfirmStop(true)}
          />
        </View>

        {/* Shopping list — what was saved from this room's designs. */}
        <View style={{ marginTop: 28, gap: 10 }}>
          <Text accessibilityRole="header" style={{ ...V.displayXS, color: U.ink }}>
            {t("my_room.shopping_title")}
          </Text>
          {room.shopList.length === 0 ? (
            <Text style={{ ...V.rowQuiet, color: U.inkMuted }}>{t("my_room.shopping_empty")}</Text>
          ) : (
            <>
              <Text style={{ ...V.caption, color: U.inkMuted }}>{t("shop.caption")}</Text>
              {room.shopList.map((item) => (
                <ShopItemRow
                  key={item.id ?? item.label}
                  label={item.label}
                  saved
                  busy={!!item.id && removing.includes(item.id)}
                  onOpen={() => openShopSearch(item, "room")}
                  onToggle={() => handleRemoveItem(item)}
                />
              ))}
            </>
          )}
        </View>
      </ScrollView>

      {/* Choosing what to send: pinned, so the count and the button stay with the cards. */}
      {selecting ? (
        <View
          style={{
            position: "absolute", left: 0, right: 0, bottom: 0,
            paddingHorizontal: L.gutterWide, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12),
            backgroundColor: U.sheetSurface, borderTopWidth: 1, borderTopColor: U.lineNeutral,
            flexDirection: "row", alignItems: "center", gap: 12,
          }}
        >
          <Pressable
            onPress={() => { setSelecting(false); setPicked([]); }}
            disabled={creating}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ ...V.row, color: U.inkMuted }}>{t("common.cancel")}</Text>
          </Pressable>
          <Text
            accessibilityLiveRegion="polite"
            style={{ ...V.rowQuiet, color: U.ink, flex: 1, textAlign: "center" }}
            numberOfLines={1}
          >
            {t("my_room.ask_selected", { n: picked.length })}
          </Text>
          <Pressable
            onPress={handleCreate}
            disabled={!canCreate}
            accessibilityRole="button"
            accessibilityLabel={t("my_room.ask_create")}
            accessibilityHint={t("my_room.ask_pick_hint")}
            accessibilityState={{ disabled: !canCreate, busy: creating }}
            style={{
              height: 48, paddingHorizontal: 20, borderRadius: L.radius.button,
              backgroundColor: U.buttonFill, alignItems: "center", justifyContent: "center",
              opacity: canCreate ? 1 : 0.45,
            }}
          >
            <Text style={{ ...V.button, fontSize: 13, color: U.buttonInk }} numberOfLines={1}>
              {t("my_room.ask_create")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {confirmStop ? (
        <ConfirmSheet
          title={t("my_room.stop_title")}
          body={t("my_room.stop_body")}
          confirmLabel={t("my_room.stop_sharing")}
          keepLabel={t("my_room.stop_keep")}
          busy={stopping}
          onConfirm={handleStop}
          onClose={() => setConfirmStop(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** One block of the loading skeleton. */
function Bone({ width, height, radius = 8 }: { width: number | `${number}%`; height: number; radius?: number }) {
  return <View style={{ width, height, borderRadius: radius, backgroundColor: U.surface }} />;
}
