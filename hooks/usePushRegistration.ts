import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, InteractionManager, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { registerPushToken } from "@/services/telemetry";
import { isPostPurchaseQuiet } from "@/stores/postPurchaseStore";
import { track } from "@/services/analytics";
import { useCreditStore } from "@/stores/creditStore";

/**
 * APNs registration (V63).
 *
 * **Where the permission prompt goes, and why it matters more than the code.**
 * iOS grants one chance: a user who taps "Don't Allow" cannot be asked again
 * from inside the app, ever. So the ask is deferred to
 * {@link usePushPermissionAsk}, which fires after a user has seen real value —
 * not at launch, where a cold prompt gets refused by most people and closes the
 * channel permanently.
 *
 * This hook does the part that needs no permission: if the user has *already*
 * granted it, make sure the backend has a current token. iOS rotates device
 * tokens without warning, so that has to happen on every cold start.
 *
 * **Device token, not Expo token.** `getDevicePushTokenAsync()` returns the raw
 * APNs token our own backend delivers against. `getExpoPushTokenAsync()` would
 * route through Expo's service — a third party in the delivery path we do not
 * need and cannot debug.
 */

/** Which APNs host the token belongs to. Sandbox and production do not mix. */
function apnsEnvironment(): "SANDBOX" | "PRODUCTION" {
    // Debug builds and simulators talk to sandbox APNs; TestFlight and App
    // Store builds talk to production. Sending a token to the wrong host makes
    // Apple drop the notification silently, so this must not be a guess.
    return __DEV__ ? "SANDBOX" : "PRODUCTION";
}

/**
 * Whether notifications can be delivered: full permission, or iOS PROVISIONAL
 * (2.4.1). 🔴 expo-notifications reports provisional as top-level status
 * "undetermined" (only `ios.status` says PROVISIONAL), so a plain
 * `status === "granted"` check would never register a provisional token.
 */
export function canDeliverPush(perm: Notifications.NotificationPermissionsStatus): boolean {
    if (perm.status === "granted") return true;
    const ios = perm.ios?.status;
    return ios === Notifications.IosAuthorizationStatus.PROVISIONAL
        || ios === Notifications.IosAuthorizationStatus.EPHEMERAL;
}

/** Push the current device token to the backend, if permission already exists. */
export async function syncPushTokenIfPermitted(): Promise<void> {
    if (Platform.OS !== "ios") return;
    try {
        const perm = await Notifications.getPermissionsAsync();
        if (!canDeliverPush(perm)) return;

        const token = await Notifications.getDevicePushTokenAsync();
        if (typeof token?.data !== "string" || !token.data) return;

        await registerPushToken(token.data, apnsEnvironment());
    } catch {
        // No push this launch. Not worth surfacing.
    }
}

/**
 * Quiet notifications without a prompt (2.4.1, owner's call 12 Oct).
 *
 * <p>Only 6 of 269 new users held a push token (12 Oct), so the five reminder
 * tasks on the server — daily free credit, "try another style", unsaved design,
 * re-engagement, trial ending — reached almost nobody. iOS PROVISIONAL
 * authorization asks nothing: notifications are delivered quietly to
 * Notification Center, where the user can keep them or turn them off. Requested
 * only while permission is undetermined, so it never touches a user who already
 * answered Apple's sheet.
 */
async function ensureProvisionalPush(): Promise<void> {
    if (Platform.OS !== "ios" || Constants.appOwnership === "expo") return;
    try {
        const perm = await Notifications.getPermissionsAsync();
        if (perm.ios?.status !== Notifications.IosAuthorizationStatus.NOT_DETERMINED) return;
        const after = await Notifications.requestPermissionsAsync({
            ios: { allowAlert: true, allowBadge: true, allowSound: true, allowProvisional: true },
        });
        track("push_provisional", { provisional: after.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL });
    } catch {
        /* no quiet channel this launch */
    }
}

/** Cold-start: quiet permission if undetermined, then token refresh. Mount once, at the root. */
export function usePushTokenSync(enabled: boolean) {
    useEffect(() => {
        if (!enabled) return;
        (async () => {
            await ensureProvisionalPush();
            await syncPushTokenIfPermitted();
        })();
    }, [enabled]);
}

/**
 * Ask for notification permission at a moment the user is happy.
 *
 * Since 2.3.3 (103) it is called from the PROGRESS screen while the first
 * design is being made — "we'll tell you when it's done" is the natural
 * reading there, and it leaves the result screen to the rating alone (owner's
 * rule: the rating comes first and shares its screen with nothing). Guarded
 * so it is asked at most once per install: a second
 * `requestPermissionsAsync()` after a denial is a no-op on iOS anyway, and
 * re-running it just wastes a call.
 */
const PUSH_ASKED_KEY = "push_permission_asked";

/** True while our question or Apple's is up — the rating checks it before asking. */
let pushAskOnScreen = false;
export const isPushAskOnScreen = () => pushAskOnScreen;

/** Owner's test aid (Help → long-press the version): the next generation asks again. */
export async function resetPushAsk(): Promise<void> {
    await AsyncStorage.multiRemove([PUSH_ASKED_KEY, SUCCESS_COUNT_KEY, PUSH_LATER_AT_KEY]).catch(() => {});
}
/**
 * 1st generation (2.3.2 made it the 1st success; 2.3.3 moved it to the progress
 * screen). At "2nd" only 11 of 376 new users in 30 days held a push token
 * (2.9%, 2026-10-08): a free account makes one design a day and most never came
 * back for a second, so the daily-free-design reminder had almost nobody to
 * reach. The counter now counts generations started, not results viewed.
 */
const ASK_ON_NTH_SUCCESS = 1;
/** How long after the screen has settled the question waits before it appears. */
const ASK_SETTLE_MS = 900;
const SUCCESS_COUNT_KEY = "push_prompt_success_count";
/** When the user last answered "Later" on our question (epoch ms). */
const PUSH_LATER_AT_KEY = "push_preprompt_later_at";
/** How long "Later" holds before a later generation asks again. */
const LATER_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const ASK_DELAY_MS = 3500;

/**
 * @return true once this visit has decided to ask. Anything that must not
 *   stack a second system sheet on top of this one reads the return value
 *   rather than guessing from a counter — two hooks counting "successes" in
 *   two different Keychain keys do not agree for any user who predates one
 *   of them, and the rating prompt was burned twice on exactly that.
 */
/**
 * Ask for notification permission because the USER just asked for it.
 *
 * <p>Distinct from {@link usePushPermissionAsk}, which rations an unprompted
 * ask to one per install and only after the Nth success. This one is the
 * answer to a switch the user moved on the result screen: there is no
 * rationing, no pre-prompt and no counter, because the user has already said
 * yes to the idea and the OS sheet is confirming it.
 *
 * <p>Returns whether permission is actually held afterwards. The caller must
 * use that rather than assume — a toggle that shows "on" over a denied
 * permission promises a notification that will never arrive.
 */
export async function requestPushPermission(): Promise<boolean> {
    if (Platform.OS !== "ios") return false;
    // Expo Go cannot register for remote notifications.
    if (Constants.appOwnership === "expo") return false;
    try {
        const existing = await Notifications.getPermissionsAsync();
        if (existing.status === "granted") {
            await syncPushTokenIfPermitted();
            return true;
        }
        // iOS will not re-prompt after a hard denial; saying so beats a
        // sheet that never appears.
        if (!existing.canAskAgain) return canDeliverPush(existing);

        // The OS sheet is about to be spent. Mark it, so the rationed
        // pre-prompt (usePushPermissionAsk) never follows with "Get a
        // heads-up?" for a question the user has just answered — the room
        // video asks here, on the tap that starts the clip.
        await AsyncStorage.setItem(PUSH_ASKED_KEY, "1");
        const after = await Notifications.requestPermissionsAsync();
        track("push_permission", { status: after.status, source: "user_toggle" });
        await syncPushTokenIfPermitted();
        return after.status === "granted";
    } catch {
        return false;
    }
}

export function usePushPermissionAsk(generating: boolean): boolean {
    const { t } = useTranslation();
    // True while OUR question or Apple's is on screen — set before the
    // pre-prompt, cleared once the answer is in. 2.0.0: it used to stay true
    // for the rest of the visit, and the rating read that as "the visit is
    // taken" long after both alerts were gone. The rating now waits for this
    // to clear instead of giving up.
    const [onScreen, setOnScreen] = useState(false);
    /** True while the caller still wants the question — cleared on unmount or when it stops asking. */
    const wanted = useRef(false);

    const ask = useCallback(async () => {
        if (Platform.OS !== "ios") return;
        // Expo Go cannot register for remote notifications; asking there
        // teaches us nothing and burns the user's one prompt on a dev build.
        if (Constants.appOwnership === "expo") return;

        if ((await AsyncStorage.getItem(PUSH_ASKED_KEY)) != null) return;
        // "Later" on our own question no longer ends it forever (2.4.1): it waits
        // LATER_COOLDOWN_MS and asks again on a later generation.
        const laterAt = parseInt((await AsyncStorage.getItem(PUSH_LATER_AT_KEY)) ?? "0", 10) || 0;
        if (laterAt && Date.now() - laterAt < LATER_COOLDOWN_MS) return;
        // Right after a purchase the person is finishing what they paid for;
        // this ask waits for a later result (the counter does not move).
        if (isPostPurchaseQuiet()) return;

        const raw = await AsyncStorage.getItem(SUCCESS_COUNT_KEY);
        const count = (parseInt(raw ?? "0", 10) || 0) + 1;
        await AsyncStorage.setItem(SUCCESS_COUNT_KEY, String(count));
        if (count < ASK_ON_NTH_SUCCESS) return;

        const existing = await Notifications.getPermissionsAsync();
        if (existing.status === "granted") {
            await syncPushTokenIfPermitted();
            return;
        }
        // PROVISIONAL is not "granted": quiet delivery already works, and this ask
        // offers the upgrade to banners and sounds. Already denied? iOS will not
        // re-prompt. Mark it and stop trying.
        if (!existing.canAskAgain) {
            await AsyncStorage.setItem(PUSH_ASKED_KEY, "1");
            return;
        }

        // 🔴 Not during the screen's arrival (TestFlight 2.4.0, 11 Oct): the progress
        // screen asks the moment it mounts, and an alert presented while its push
        // transition is still running left the user on the composer with a spinning
        // Create button — the progress screen had been pushed underneath and only
        // showed after backing out. Wait for the transition, then a beat more so the
        // screen is seen before anything covers it.
        await new Promise<void>((resolve) => InteractionManager.runAfterInteractions(() => resolve()));
        await new Promise((resolve) => setTimeout(resolve, ASK_SETTLE_MS));

        // 🔴 Still wanted? Every await above can outlast the screen (simulator, 10 Oct): the
        // job finished while this was reading storage, the progress screen gave way to the
        // result and its first-result paywall, and the alert landed on top of the offer. A
        // global Alert survives navigation, so the check has to be here, just before it.
        // Nothing is marked yet — the next generation asks instead.
        if (!wanted.current) return;

        setOnScreen(true);
        pushAskOnScreen = true;
        try {
            // Our own question first. iOS grants one chance and a cold system
            // sheet is refused by most people; a sentence saying WHAT we would
            // send (the daily credit, a trial ending) lets the user decline here
            // without spending Apple's prompt, and reach it already decided.
            track("push_preprompt_shown", { provisional: canDeliverPush(existing) });
            const proceed = await new Promise<boolean>((resolve) =>
                Alert.alert(t("push.preprompt_title"), t(useCreditStore.getState().freeCreditRecurring ? "push.preprompt_body" : "push.preprompt_body_once"), [
                    { text: t("push.preprompt_later"), style: "cancel", onPress: () => resolve(false) },
                    { text: t("push.preprompt_yes"), onPress: () => resolve(true) },
                ]),
            );
            track("push_preprompt_answer", { answer: proceed ? "yes" : "later" });
            if (!proceed) {
                // 🔴 Until 2.4.1 "Later" was recorded as "asked" and Apple's sheet was
                // never offered again. Now it only starts a cooldown.
                await AsyncStorage.setItem(PUSH_LATER_AT_KEY, String(Date.now()));
                return;
            }

            // Apple's sheet is spent whatever the answer: one-shot from here.
            await AsyncStorage.setItem(PUSH_ASKED_KEY, "1");
            const after = await Notifications.requestPermissionsAsync();
            track("push_permission", { status: after.status, source: "preprompt" });
            await syncPushTokenIfPermitted();
        } finally {
            setOnScreen(false);
            pushAskOnScreen = false;
        }
    }, [t]);

    useEffect(() => {
        wanted.current = generating;
        if (!generating) return;
        let cancelled = false;
        const timer = setTimeout(() => {
            if (!cancelled) ask().catch(() => {});
        }, ASK_DELAY_MS);
        return () => {
            cancelled = true;
            wanted.current = false;
            clearTimeout(timer);
        };
    }, [generating, ask]);

    return onScreen;
}
