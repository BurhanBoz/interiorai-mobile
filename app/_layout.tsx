import { useFonts } from "expo-font";
import { SKIP_WELCOME } from "@/utils/launch";
import { Stack, useRouter, useSegments } from "expo-router";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/stores/authStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useCreditStore } from "@/stores/creditStore";
import { useStorePricesStore } from "@/stores/storePricesStore";
import { initializeIAP } from "@/services/iap";
import { initAnalytics } from "@/services/analytics";
import { sendHeartbeat, submitAttributionToken } from "@/services/telemetry";
import { syncPushTokenIfPermitted } from "@/hooks/usePushRegistration";
import { AppSplash } from "@/components/ui/AppSplash";
import { AiConsentSheet } from "@/components/ui/AiConsentSheet";
import { CancelReasonSheet } from "@/components/ui/CancelReasonSheet";
import { TrialLimitSheet } from "@/components/ui/TrialLimitSheet";
import { useCancellationDetect } from "@/hooks/useCancellationDetect";
import { useEntitlementReconcile } from "@/hooks/useEntitlementReconcile";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import i18n from "@/i18n";
import "../global.css";
import { theme } from "@/config/theme";

// How long to dwell on the branded splash AFTER fonts/bootstrap are ready.
// Adjust for feel — <1200ms feels rushed, >2500ms feels slow on subsequent launches.
const SPLASH_DWELL_MS = 1800;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 5 * 60 * 1000,
    },
  },
});

export default function RootLayout() {
  // Subscribing to useTranslation here guarantees the entire app tree
  // re-renders when the language changes (via i18n.changeLanguage), because
  // every child that uses t() is descendant of the root <Stack /> below.
  const { i18n: i18nInstance } = useTranslation();

  // Real weight TTFs now land in assets/fonts/ — no more synthesized
  // bold. Previously every non-regular alias pointed at the Regular
  // file and the OS faked the boldness, which degrades anti-aliasing
  // noticeably on dark backgrounds. Source TTFs:
  //   - NotoSerif-Bold from notofonts/NotoSerif (hinted/instance_ttf)
  //   - Inter-{Medium,SemiBold,Bold} from rsms/inter v4.1 extras/ttf
  // sha256 verified against the remote-agent report.
  const [fontsLoaded, fontError] = useFonts({
    NotoSerif: require("../assets/fonts/NotoSerif-Regular.ttf"),
    "NotoSerif-Medium": require("../assets/fonts/NotoSerif-Regular.ttf"),
    "NotoSerif-Bold": require("../assets/fonts/NotoSerif-Bold.ttf"),
    Inter: require("../assets/fonts/Inter-Regular.ttf"),
    "Inter-Light": require("../assets/fonts/Inter-Regular.ttf"),
    "Inter-Medium": require("../assets/fonts/Inter-Medium.ttf"),
    "Inter-SemiBold": require("../assets/fonts/Inter-SemiBold.ttf"),
    "Inter-Bold": require("../assets/fonts/Inter-Bold.ttf"),
  });

  const { isAuthenticated, isLoading, hydrate, user } = useAuthStore();
  // 2.0.0: once per subscription period, ask why auto-renew was turned off.
  useCancellationDetect(isAuthenticated && !isLoading);
  // 3.0.0: a payment Apple took is never left unsettled on our server.
  useEntitlementReconcile(isAuthenticated && !isLoading);
  const storedLanguage = useSettingsStore((s) => s.language);
  const fetchPlans = useSubscriptionStore((s) => s.fetchPlans);
  const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
  const fetchBalance = useCreditStore((s) => s.fetchBalance);
  const segments = useSegments();
  const router = useRouter();
  const [splashVisible, setSplashVisible] = useState(true);

  useEffect(() => {
    hydrate();
  }, []);

  // Foreground token refresh (2026-07-18): the JWT lives 24h, so a user who
  // reopens the app the next day used to race an expired token into their
  // first request and get bounced to login. On every return to foreground we
  // silently exchange the token (backend accepts expired ones within a
  // 30-day sliding window), so the session just continues.
  //
  // V63: the same foreground event is also the session signal. Ordering is not
  // incidental — the heartbeat must run AFTER the token refresh, or the first
  // request of the day races an expired JWT and the session is lost exactly on
  // the returning-user days that D1/D7 retention is measured from.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        import("@/services/api")
          .then(({ ensureFreshSession }) => ensureFreshSession())
          .then(() => {
            if (useAuthStore.getState().isAuthenticated) {
              sendHeartbeat();
              // Every return, not only cold start (V183). The room video
              // finishes while the user is away and the push is how they
              // hear it; on 2026-09-25 the backend pushed to the tokens it
              // had while this install's token arrived six minutes later.
              // Cheap (one upsert), and it also catches permission granted
              // in iOS Settings while the app was in the background.
              syncPushTokenIfPermitted();
            }
          })
          .catch(() => {});
      } else if (state === "background") {
        // Stamp the END of the session. Until this existed the only beats
        // were on launch and on returning to foreground, so last_beat_at
        // meant "when they last opened the app", not "when they left" —
        // and any question about time spent in a session was unanswerable.
        // It cost a real misreading on 2026-09-09: eighteen users looked
        // like they had abandoned their result within seconds, when the
        // truth was the opposite, that they never backgrounded the app at
        // all and so no later beat was ever sent.
        //
        // One request per session, not a timer: a poll would multiply
        // traffic all day to learn the same thing this learns once. The
        // server extends the existing row when a beat lands within thirty
        // minutes (SessionServiceImpl.SESSION_GAP), so this moves the end
        // marker rather than opening a second session.
        //
        // "inactive" is deliberately excluded — iOS fires it for the app
        // switcher, Control Centre and incoming calls, none of which mean
        // the user left.
        if (useAuthStore.getState().isAuthenticated) sendHeartbeat();
      }
    });
    return () => sub.remove();
  }, []);

  // Cold-start telemetry (V63). All three are fire-and-forget: none of them
  // may delay or break the first screen.
  //
  //   • heartbeat   — opens/extends the session that retention is computed from
  //   • attribution — one-shot per install; without it Search Ads spend is blind
  //   • push token  — iOS rotates device tokens silently, so it is re-synced on
  //                   every launch for users who already granted permission
  //                   (the permission ASK lives on the result screen instead,
  //                    where the user has just seen something they liked)
  useEffect(() => {
    if (!isAuthenticated || isLoading) return;
    sendHeartbeat();
    submitAttributionToken();
    syncPushTokenIfPermitted();
  }, [isAuthenticated, isLoading]);

  // A tapped push opens the screen it names (V183). The room video renders
  // in the background and "your video is ready" carries `arg_route` —
  // NotificationServiceImpl prefixes every arg — pointing at the clip; a
  // failed clip points back at the render. Any other push has no route and
  // simply opens the app, as before.
  //
  // Two entry points, because iOS delivers the tap two ways: a listener
  // while the app is alive, and the "last response" when the tap is what
  // launched it. The banner handler is what lets a push SHOW while the app
  // is open — without it iOS delivers foreground pushes silently, and a
  // user browsing the gallery would never learn their clip landed.
  useEffect(() => {
    if (!isAuthenticated || isLoading) return;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    const open = (response: Notifications.NotificationResponse | null) => {
      const route = response?.notification?.request?.content?.data?.arg_route;
      if (typeof route === "string" && route.startsWith("/")) {
        router.push(route as never);
      }
      // Consume it. iOS keeps handing back the response that launched the
      // app, so without this every later cold start would re-open the same
      // clip.
      if (response) Notifications.clearLastNotificationResponse();
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    return () => sub.remove();
  }, [isAuthenticated, isLoading]);

  // Dismiss the branded splash once fonts have loaded AND the dwell timer
  // has elapsed. This runs over the native Expo splash — user sees one
  // continuous brand moment, not a flash of black between the two.
  useEffect(() => {
    if (!fontsLoaded && !fontError) return;
    const timer = setTimeout(() => setSplashVisible(false), SPLASH_DWELL_MS);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  // Bootstrap subscription + credit data as soon as the user is authenticated.
  // Without this, the subscription store stays empty on first app-open and
  // MAX/Pro users see free-tier gating until they visit the profile screen.
  useEffect(() => {
    if (!isAuthenticated || isLoading) return;
    fetchPlans()
      .then(() => fetchSubscription())
      .catch(() => {});
    fetchBalance().catch(() => {});
  }, [isAuthenticated, isLoading]);

  // Initialize RevenueCat SDK once user identity is known. Linking RC's
  // customer record to our backend user UUID ensures purchases attribute
  // to the right wallet and that entitlements survive cross-device login.
  //
  // Dummy mode (no RC API key) is a no-op — initializeIAP returns early
  // and the rest of the app continues to use the backend's dummy
  // activation endpoint.
  useEffect(() => {
    if (isLoading) return;
    // Pass null for anonymous mode; RC creates an anonymous customer that
    // gets aliased to the real userId on the next initializeIAP call.
    initializeIAP(user?.id ?? null)
      // Warm the storefront-localized price map right after RC is
      // configured so the paywall opens with ₺/€/¥ prices already in
      // memory (screens keep a USD fallback + their own retry).
      .then(() => useStorePricesStore.getState().hydrate())
      .catch((e) => {
        console.warn("[ROOT] initializeIAP failed:", e);
      });
  }, [user?.id, isLoading]);

  // Product analytics, bound to the same backend user UUID RevenueCat uses
  // as its app_user_id — one identity across PostHog, RevenueCat and our own
  // tables, so a session here lines up with a wallet there without a join.
  //
  // No key configured means no client and no calls: a build ships and runs
  // identically whether or not the project exists yet.
  useEffect(() => {
    if (isLoading) return;
    initAnalytics(user?.id ?? null).catch(() => {
      // Deliberately silent. Analytics that can interrupt a boot is worse
      // than analytics that is missing.
    });
  }, [user?.id, isLoading]);

  // Sync i18next with the persisted language store on mount and on change.
  // The persist middleware rehydrates async after i18n.init runs, so
  // without this sync the first render would use the device locale.
  useEffect(() => {
    if (storedLanguage && i18nInstance.language !== storedLanguage) {
      i18nInstance.changeLanguage(storedLanguage).catch(() => {});
    }
  }, [storedLanguage, i18nInstance]);

  // Guard: redirect away from protected routes if not authed,
  // and away from auth routes if already authed.
  // This only fires AFTER hydration completes — initial route
  // is handled by app/index.tsx so +not-found never flashes.
  useEffect(() => {
    if (!fontsLoaded && !fontError) return;
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";
    // Password reset is reachable even for authed users — a reset email
    // tapped from the same device while still logged in should open the
    // form, not bounce to Studio.
    const isPasswordReset = (segments as string[])[1] === "reset-password";
    // V53 guest-first — a GUEST deliberately routed to register (the
    // 3rd-generation "secure your account" prompt) must not be bounced:
    // guests ARE authenticated, so without this exception the upgrade
    // screen closed itself instantly (founder-reported, 2026-08-03).
    // login is included so register's "Sign in" link keeps working for
    // returning account holders. Onboarding/trial screens stay guarded.
    const isUpgradeReachable =
      (segments as string[])[1] === "register" ||
      (segments as string[])[1] === "login";
    // Public legal screens — Terms of Service and Privacy Policy are
    // reachable BEFORE login (Apple §5.1.1(ix), GDPR Art. 13). The
    // LegalFooter on onboarding/login/register routes here, so the
    // pre-login user must be allowed to read them without being
    // bounced back to onboarding by the auth guard.
    const inPublicLegal =
      segments[0] === "settings" &&
      ((segments as string[])[1] === "terms" ||
        (segments as string[])[1] === "privacy");

    if (!isAuthenticated && !inAuthGroup && !inPublicLegal) {
      // Build 139: the launch gate (app/index.tsx) makes the silent guest account itself, so
      // an unauthenticated arrival goes there, not to the welcome screen. Already on the
      // index (no segments): leave it alone, or the replace would loop.
      if (!SKIP_WELCOME) router.replace("/(auth)/onboarding");
      else if ((segments as string[]).length > 0) router.replace("/");
    } else if (isAuthenticated && inAuthGroup && !isPasswordReset && !isUpgradeReachable) {
      router.replace("/(tabs)/studio");
    }
  }, [isAuthenticated, isLoading, segments, fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  if (splashVisible) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <AppSplash />
      </SafeAreaProvider>
    );
  }

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <StatusBar style="dark" />
            {/* `key` forces the whole tree to remount when language changes.
                This is a belt-and-suspenders guarantee on top of useTranslation()
                — any screen that forgot to hook into t() will still pick up
                the new language the next time it mounts. */}
            {/* Root is a real Stack (was Slot) — gives every pushed screen
                deterministic back behavior AND native iOS swipe-back
                (2026-07 tester findings: back from result landed on the
                wrong tab; no edge-swipe anywhere). */}
            <Stack
              key={i18nInstance.language}
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.color.surface },
              }}
            />
            <OfflineBanner />
            {/* AI-processing consent (5.1.2(i)) — mounted once, shown by
                aiConsentStore right before the first photo pick. */}
            <AiConsentSheet />
            {/* 2.0.0: "why are you leaving" — opened by useCancellationDetect
                and by the manage-subscription rows. */}
            <CancelReasonSheet />
            {/* 4.3.0: inside a free trial with too few credits for a design — opened by useGenerate. */}
            <TrialLimitSheet />
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
