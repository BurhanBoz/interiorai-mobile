import { PostHog } from "posthog-react-native";
import type { PostHogEventProperties } from "@posthog/core";

/**
 * Product analytics — what happens INSIDE a screen.
 *
 * <p><b>What this is not for.</b> The server already knows who registered,
 * which campaign they came from, whether they generated, whether they saved
 * the result, whether they returned and whether they paid — see
 * {@code paywall_events}, {@code user_sessions}, {@code user_acquisition},
 * {@code jobs}. That is server truth and it stays the authority. Nothing here
 * duplicates it; every event below answers something the backend cannot see.
 *
 * <p><b>The rule for adding an event.</b> Name the decision the number will
 * change. If there is no such decision, there is no event. Four hundred button
 * taps produce a dataset nobody reads and, on some backends, a hard cap on
 * distinct event names. Prefer one event with properties over ten events:
 * {@code style_selected {style: "japandi"}}, never eighteen event names.
 *
 * <p><b>Identity.</b> distinctId is the backend user UUID — the same id
 * RevenueCat uses as its app_user_id and the same one our own tables key on.
 * One id across three systems means a session here can be lined up against a
 * wallet there without a join table.
 *
 * <p><b>Privacy.</b> Session replay runs with masking ON: images become
 * placeholders, text inputs are masked, and the system photo picker is
 * excluded. This app's screens are full of photographs of people's homes and
 * those are not ours to ship to a third party. What survives the mask —
 * layout, navigation, where a finger went, how long a screen held — is
 * exactly what we are trying to learn. No email, no name, no photo ever goes
 * into an event property.
 *
 * <p><b>Why there is no config plugin in app.json.</b> PostHog ships one
 * ("posthog-react-native/expo") and it was added, then removed on
 * 2026-09-16: everything it does on iOS is source-map and dSYM upload for
 * error-tracking symbolication, which we do not use. What it actually did
 * was add a build phase that shells out to {@code posthog-cli}, and an
 * archive died on "error: posthog-cli not found".
 *
 * <p>Session replay does NOT come from that plugin — it comes from the
 * {@code @posthog/react-native-plugin} pod, which Expo autolinking picks up
 * from package.json on its own. Podfile.lock carries it with the plugin
 * gone. Re-add the config plugin only alongside error tracking, and install
 * posthog-cli in the same change.
 *
 * <p><b>Failure contract.</b> Same as the rest of our instrumentation: it
 * cannot throw and it cannot block. Every call swallows. Measurement that can
 * break the thing it measures is worse than no measurement.
 */

const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY ?? "";
/**
 * EU cloud by default. Our users are in France, the Netherlands and Austria;
 * their events should not cross the Atlantic to be counted.
 */
const HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com";

/** No key, no analytics — and no crash. Lets a build ship before the project exists. */
export const isAnalyticsEnabled = KEY.length > 0;

let client: PostHog | null = null;

/**
 * Start PostHog and bind it to the signed-in account.
 *
 * <p>Called once at boot, after the user id is known (app/_layout.tsx), the
 * same place and for the same reason as RevenueCat's own init.
 */
export async function initAnalytics(userId: string | null): Promise<void> {
    if (!isAnalyticsEnabled) return;
    // Already started: the only thing left to do is bind the identity, which
    // usually arrives AFTER the first call. The early return used to skip
    // that too, so every event shipped under PostHog's own anonymous id and
    // the "one identity across three systems" promise was never kept —
    // visible in the console as a PERSON that is not our user UUID.
    if (client) {
        identifyUser(userId);
        return;
    }
    try {
        client = new PostHog(KEY, {
            host: HOST,
            // Foreground/background/launch, for free and without a call site.
            captureAppLifecycleEvents: true,
            enableSessionReplay: true,
            sessionReplayConfig: {
                // Written out rather than inherited. These are the defaults
                // today, but a default is a decision someone else can change
                // in a minor release, and the cost of that change here would
                // be other people's living rooms on a third-party server.
                maskAllImages: true,
                maskAllTextInputs: true,
                maskAllSandboxedViews: true,
                captureLog: false,
            },
        });
        if (userId) {
            client.identify(userId);
        }
    } catch {
        // A failed analytics init must not cost the user their first screen.
        client = null;
    }
}

/** Bind events to an account after a late sign-in or an account switch. */
export function identifyUser(userId: string | null): void {
    try {
        if (userId) client?.identify(userId);
    } catch {
        /* never throws */
    }
}

/** Unbind on sign-out so the next person on this device is not the last one. */
export function resetAnalytics(): void {
    try {
        client?.reset();
    } catch {
        /* never throws */
    }
}

/**
 * One event. Properties carry the detail; do not mint a new name per value.
 *
 * <p>The property type is PostHog's own rather than a loose record, so the
 * compiler refuses anything that is not JSON — an entity, a Date, a whole
 * user object. That is a privacy guard as much as a serialisation one.
 */
export function track(event: AnalyticsEvent, properties?: PostHogEventProperties): void {
    try {
        client?.capture(event, properties);
    } catch {
        /* never throws */
    }
}

/** A screen view, for the in-app funnel the server cannot reconstruct. */
export function trackScreen(name: string, properties?: PostHogEventProperties): void {
    try {
        client?.screen(name, properties);
    } catch {
        /* never throws */
    }
}

/**
 * The closed set of events, and the question each one exists to answer.
 *
 * <p>Adding to this list is a decision, not a convenience — which is the
 * whole point of it being a type rather than a free string.
 */
export type AnalyticsEvent =
    /**
     * How long the paywall actually held someone, and what they touched.
     * The server records that it was SHOWN and that it was DISMISSED; it
     * cannot record that 43 of 46 people were gone in under five seconds
     * without ever scrolling to the price.
     */
    | "paywall_viewed"
    /**
     * Which step of the studio flow someone was on when they stopped. The
     * server sees a job or no job; the abandoned middle is invisible to it.
     */
    | "studio_step_viewed"
    /**
     * Which of the eighteen styles and twenty room types people actually
     * choose — and, joined against the wallet, which ones lead to paying.
     */
    | "style_selected"
    | "theme_selected"
    /**
     * Whether the furniture catalogue is used at all, and whether people
     * reach for our pieces or their own photographs. It shipped in 1.5.0
     * with no way to tell.
     */
    | "furniture_used"
    /**
     * A result leaving the app, and by which door.
     *
     * <p>App Store Connect says 44 downloads came from "App Referrer" — a tap
     * inside some other app — and we cannot tell which. The share sheet is one
     * candidate, Pinterest-in-app is another, and they point at completely
     * different next moves.
     *
     * <p>🔴 It is worth knowing the answer is probably NOT the share sheet:
     * {@code useImageActions.shareImage} sends the image FILE and nothing else
     * — no message, no link — so whoever receives it has nothing to tap. Until
     * that changes, sharing cannot produce an install by construction. This
     * event measures how often people try anyway, which is what decides
     * whether adding a link is worth the change.
     */
    | "result_shared"
    /**
     * 2.3.3 (101) — the system rating sheet was requested; `trigger` says
     * which value signal earned it (save, share, video, second_result, dwell,
     * fullscreen) and `attempt` which of the three. iOS reports nothing back,
     * and until this event existed nothing did: 30 days, 152 people generated,
     * 6 saved, zero ratings — and no way to tell whether the sheet ever opened.
     */
    | "rating_asked"
    /** 2.3.3 — "Rate Roomframe" tapped in the "Saved to Photos" alert (opens the App Store review page). */
    | "rating_store_link"
    // 2.4.1: quiet (provisional) permission, our pre-prompt and its answer, Apple's result.
    | "push_provisional"
    | "push_preprompt_shown"
    | "push_preprompt_answer"
    | "push_permission"
    // 2.4.1: locked-tool preview sheet and the share card.
    | "locked_preview_shown"
    // Studio v4 (build 114): a tool tile tapped (mode, tool, season), the add-room screen's
    // source (camera / gallery / sample), and the first-open intro's button.
    | "tool_tile_tap"
    | "tool_tile_select"
    | "style_reference_set"
    | "room_guess_applied"
    | "add_room_source"
    | "intro_done"
    /** 17 Oct — a sample room opened on its bundled result instead of rendering (mode, sample, season). */
    | "sample_result_shown"
    | "locked_preview_upgrade"
    | "result_share_card"
    // 1.7.0 (82) — the clip's speaker button; `muted` is the new state.
    | "video_sound_toggled"
    /**
     * The first minutes after a purchase (2.0.0). In September three of four
     * weekly buyers turned auto-renew off the next day; whether the welcome
     * screen sends people back into a task — and which one — is the question.
     */
    | "plan_welcome_viewed"
    | "plan_welcome_continue"
    | "plan_welcome_try"
    /**
     * Where a paying user met the cancel question, and whether they answered
     * it. The answer itself goes to the server; this is the funnel around it.
     */
    | "cancel_survey_shown"
    /** 4.3.0 — inside a free trial, out of its designs: the sheet that offers a pack or the yearly plan. */
    | "trial_limit_shown"
    /**
     * 4.0.0 — "Shop this look". The furniture list costs a model call per
     * design and a section on the result screen; whether anyone taps through
     * to a search (`shop_item_opened`) or keeps a piece for later
     * (`shop_item_saved`) decides whether it earns that place. `category` is
     * the piece's kind, `surface` is "result" or "room". The server sees a
     * saved row; it cannot see the tap that left for the store.
     */
    | "shop_item_opened"
    | "shop_item_saved"
    /**
     * 4.1.0 — "saw it / used it / finished it" for every feature (audit of 8 Dec 2026).
     *
     * Until here the app could say which tile was tapped and that a paywall opened, and
     * nothing in between: a generation started, a result seen, a save, the clip, keep-layout,
     * My Home and the friends' vote left no trace in PostHog. Properties are codes and
     * numbers only — no text the user typed, no names, no pictures.
     */
    // Home (4.1.0: a tile opens the photo sheet; the two doors on top are gone).
    | "photo_sheet_closed"      // mode, season — the sheet left without a source
    | "photo_added"             // mode, source, season — a photo came back from the picker and uploaded
    // Decides whether the photo step still needs work: a refusal, a change of mind and a failed upload
    // looked the same until 5.0.0 (148).
    | "photo_not_added"         // source, why (cancelled / picker_failed / upload_failed)
    | "camera_permission"       // answer (granted / denied / blocked) — the library asks for nothing
    | "home_tile_tapped"        // rooms — the "My home" tile
    // The generation itself, whatever screen started it.
    | "generation_started"      // mode, style, room, preserve_layout, pieces, has_palette, has_note, model, size, from
    | "result_viewed"           // feature, mode, style, nth, balance, refills
    // The locked preview (4.2.0): made by the server, blurred under a lock on the result screen.
    | "locked_preview_shown"    // style
    | "locked_preview_tapped"   // style
    | "locked_preview_paywall"  // style — the wallet could not pay, the purchase screen opened
    | "locked_preview_unlocked" // style, after_paywall
    | "result_saved"            // style, feature
    | "result_fullscreen_opened" // feature
    | "result_restyle_tapped"   // style, seasonal, door (pick / more / reference), locked
    | "result_menu_action"      // action (add_furniture / new_design / reminder / open_room)
    | "watermark_remove_tapped" // clean
    | "favorite_toggled"        // on, surface (result / gallery_peek)
    // The clip.
    | "video_card_tapped"       // state, locked, affordable
    | "video_started"           // cost
    | "video_viewed"            // status
    // Composer.
    | "advanced_opened"         // mode
    | "preserve_layout_toggled" // on
    | "palette_selected"        // palette
    | "picture_model_picked"    // model (4.5.0: classic, nb3)
    | "picture_size_picked"     // size (2K, 4K)
    | "mask_saved"              // tool, mask_mode, strokes, typed_prompt
    | "tour_finished"           // tour, steps
    // Shop this look: the list was on screen (the denominator of opened / saved).
    | "shop_list_shown"         // count, surface
    // My Home and the friends' vote.
    | "room_opened"             // versions, has_share, saved_items
    | "room_renamed"
    | "friend_vote_choose_tapped" // versions
    | "friend_vote_created"     // options
    | "friend_vote_shared"      // again
    | "friend_vote_stopped"     // total_votes
    // Gallery.
    | "gallery_filter_selected" // filter (all / favorites / activity / room)
    | "gallery_restyle_tapped"  // designs
    // The edges of the first session.
    | "onboarding_viewed"
    | "onboarding_start_tapped" // ok
    | "welcome_skipped"         // ok — build 139: the launch made the guest account itself
    | "consent_answer"          // answer (accept / decline), version
    | "language_changed";       // from, to
