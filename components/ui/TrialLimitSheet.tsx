import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Easing, Modal, Pressable, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";

import { theme } from "@/config/theme";
import { useTrialLimitStore } from "@/stores/trialLimitStore";
import { useTrialState } from "@/hooks/useTrialState";
import { designsFor } from "@/hooks/useCostLabel";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useStorePricesStore } from "@/stores/storePricesStore";
import { useCreditPacksStore } from "@/stores/creditPacksStore";
import { useCreditStore } from "@/stores/creditStore";
import { usePostPurchaseStore } from "@/stores/postPurchaseStore";
import { formatProductPrice } from "@/utils/price";
import * as iap from "@/services/iap";
import { recordPaywallEvent } from "@/services/telemetry";
import { purchaseAlertKeys, reportPurchaseOutcome, reportPurchaseSuccess } from "@/services/purchaseOutcome";
import { track } from "@/services/analytics";

const U = theme.umber;

/** Stored as {@code paywall_events.source}, so this sheet's taps can be read on their own. */
const SOURCE = "TRIAL_LIMIT";
const PACK_CODE = "CREDITS_20";
const PLAN_YEARLY = "PRO_V2_YEARLY";

/**
 * Inside a free trial, out of the trial's designs (4.3.0; owner, 16 Dec 2026).
 *
 * <p>A trial starts with a set number of designs; the plan's full weekly credits arrive when Apple
 * converts it. Someone who has used them and taps Generate gets this sheet instead of the paywall:
 * what the trial included, the day the rest arrives, and the two things that give credits today —
 * a one-off pack, or the yearly plan (an upgrade inside the same subscription group, so it starts
 * and is charged today). Apple has no way to end a trial early and start the paid week, so that is
 * not offered.
 *
 * <p>🔴 Nothing here charges by itself: each button names its price and opens Apple's own sheet,
 * which is where the purchase is confirmed. The purchase calls, the pending case and the outcome
 * classifier are the ones the paywall uses.
 */
export function TrialLimitSheet() {
    const { t, i18n } = useTranslation();
    const visible = useTrialLimitStore((s) => s.visible);
    const close = useTrialLimitStore((s) => s.close);
    const trial = useTrialState();

    const plans = useSubscriptionStore((s) => s.plans);
    const fetchPlans = useSubscriptionStore((s) => s.fetchPlans);
    const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
    const currentCode = useSubscriptionStore((s) => s.subscription?.planCode ?? null);
    const storePrices = useStorePricesStore((s) => s.prices);
    const packs = useCreditPacksStore((s) => s.packs);
    const fetchPacks = useCreditPacksStore((s) => s.fetchPacks);
    const purchasePack = useCreditPacksStore((s) => s.purchase);
    const fetchBalance = useCreditStore((s) => s.fetchBalance);
    const designCredits = useCreditStore((s) => s.designCredits);

    const [busy, setBusy] = useState<"PACK" | "YEARLY" | null>(null);
    const rise = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (!visible) return;
        setBusy(null);
        if (!plans) fetchPlans().catch(() => {});
        if (packs.length === 0) fetchPacks().catch(() => {});
        useStorePricesStore.getState().hydrate().catch(() => {});
        recordPaywallEvent("SHOWN", { source: SOURCE });
        track("trial_limit_shown", { designs: trial.designs });
        rise.setValue(0);
        Animated.timing(rise, {
            toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true,
        }).start();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    const pack = packs.find((p) => p.code === PACK_CODE) ?? null;
    const yearly = useMemo(() => plans?.find((p) => p.code === PLAN_YEARLY) ?? null, [plans]);
    // Never the plan the user is already on.
    const yearlyOffered = !!yearly && currentCode !== PLAN_YEARLY;
    const packPrice = pack ? formatProductPrice(storePrices, pack.appleProductId, pack.priceCents, pack.currency) : null;
    const yearlyPrice = yearly ? formatProductPrice(storePrices, yearly.appleProductId, yearly.priceCents, yearly.currency) : null;
    const packDesigns = designsFor(pack?.credits, designCredits);

    const date = (() => {
        if (!trial.endsAt) return null;
        try {
            return trial.endsAt.toLocaleDateString(i18n.language, { day: "numeric", month: "long" });
        } catch {
            return trial.endsAt.toDateString();
        }
    })();

    const dismiss = () => {
        if (busy) return;
        recordPaywallEvent("DISMISSED", { source: SOURCE });
        close();
    };

    const pending = () => {
        Alert.alert(t("paywall.pending_title"), t("paywall.pending_body"));
        close();
    };

    const failed = async (e: unknown, planCode: string) => {
        const result = await reportPurchaseOutcome(e, { source: SOURCE, planCode });
        if (!result.cancelled) {
            const named = purchaseAlertKeys(result);
            Alert.alert(
                t(named?.title ?? "paywall.purchase_failed_title"),
                t(named?.body ?? "paywall.purchase_failed"),
            );
        }
    };

    /** Bought: the wallet is read again and the screen underneath says "carry on" beside its button. */
    const bought = async (planCode: string) => {
        await reportPurchaseSuccess({ source: SOURCE, planCode });
        usePostPurchaseStore.getState().begin("GENERATE", planCode);
        close();
    };

    const buyPack = async () => {
        if (!pack || busy) return;
        setBusy("PACK");
        await recordPaywallEvent("PURCHASE_STARTED", { source: SOURCE, planCode: pack.code });
        try {
            const result = await purchasePack(pack.code);
            await fetchBalance().catch(() => {});
            if ((result as { pending?: boolean } | undefined)?.pending) {
                await recordPaywallEvent("PURCHASE_PENDING", { source: SOURCE, planCode: pack.code });
                pending();
                return;
            }
            await bought(pack.code);
        } catch (e) {
            await failed(e, pack.code);
        } finally {
            setBusy(null);
        }
    };

    const buyYearly = async () => {
        if (!yearly || busy) return;
        setBusy("YEARLY");
        await recordPaywallEvent("PURCHASE_STARTED", { source: SOURCE, planCode: yearly.code });
        let paid = false;
        try {
            const result = await iap.purchaseSubscription(yearly.code, yearly.appleProductId, () => { paid = true; });
            await fetchSubscription().catch(() => {});
            await fetchBalance().catch(() => {});
            // A plan change inside the group: the weekly trial already counts as "paid" on the server,
            // so "settled" alone does not say the yearly plan is on. Only that is a finished purchase.
            const now = useSubscriptionStore.getState().subscription?.planCode;
            if ((result as { settled?: boolean }).settled === false || now !== yearly.code) {
                await recordPaywallEvent("PURCHASE_PENDING", {
                    source: SOURCE, planCode: yearly.code,
                    failureCode: (result as { reason?: string }).reason ?? null,
                });
                pending();
                return;
            }
            await bought(yearly.code);
        } catch (e) {
            if (paid) {
                await recordPaywallEvent("PURCHASE_PENDING", { source: SOURCE, planCode: yearly.code, failureCode: "CLIENT_ERROR" });
                pending();
                return;
            }
            await failed(e, yearly.code);
        } finally {
            setBusy(null);
        }
    };

    const packLabel = pack
        ? packDesigns > 0
            ? t("paywall.pack_row_designs", { credits: pack.credits, count: packDesigns })
            : t("paywall.pack_row", { credits: pack.credits })
        : t("profile.buy_credits");

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
            <Pressable
                onPress={dismiss}
                accessibilityLabel={t("common.close")}
                style={{ flex: 1, backgroundColor: theme.umber.sheetScrim, justifyContent: "flex-end" }}
            >
                <Animated.View
                    style={{
                        opacity: rise,
                        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
                    }}
                >
                    {/* Swallows taps so only the dimmed area closes the sheet. */}
                    <Pressable onPress={() => {}} accessible={false}>
                        <LinearGradient
                            colors={[theme.color.surfaceContainer, theme.color.surface]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 0, y: 1 }}
                            style={{
                                marginHorizontal: 14, marginBottom: 28, borderRadius: 30,
                                borderWidth: 1, borderColor: "rgba(30,92,71,0.24)",
                                paddingHorizontal: 18, paddingTop: 22, paddingBottom: 12,
                            }}
                        >
                            <View style={{
                                alignSelf: "center", width: 38, height: 4, borderRadius: 2,
                                backgroundColor: "rgba(30,92,71,0.28)", marginBottom: 18,
                            }} />

                            <Text style={{ ...theme.text.title, fontSize: 19, lineHeight: 26, color: U.ink, textAlign: "center" }}>
                                {trial.designs
                                    ? t("trial_limit.title", { count: trial.designs })
                                    : t("trial_limit.title_plain")}
                            </Text>
                            <Text style={{
                                fontFamily: "Inter", fontSize: 14, lineHeight: 20, color: U.inkMuted,
                                textAlign: "center", marginTop: 8, marginBottom: 18, paddingHorizontal: 6,
                            }}>
                                {date ? t("trial_limit.body", { date }) : t("trial_limit.body_plain")}
                            </Text>

                            <View style={{ gap: 10 }}>
                                {/* The pack: credits now, bought once. */}
                                <Pressable
                                    onPress={buyPack}
                                    disabled={!pack || !!busy}
                                    accessibilityRole="button"
                                    accessibilityLabel={[packLabel, packPrice].filter(Boolean).join(", ")}
                                    accessibilityState={{ disabled: !pack || !!busy, busy: busy === "PACK" }}
                                    style={{ borderRadius: 26, opacity: !pack || (busy && busy !== "PACK") ? 0.5 : 1 }}
                                >
                                    <LinearGradient
                                        colors={theme.gradient.primary}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 1 }}
                                        style={{
                                            height: 52, borderRadius: 26, flexDirection: "row", alignItems: "center",
                                            justifyContent: "space-between", paddingHorizontal: 22, gap: 12,
                                        }}
                                    >
                                        {busy === "PACK" ? (
                                            <View style={{ flex: 1, alignItems: "center" }}><ActivityIndicator color={U.buttonInk} /></View>
                                        ) : (
                                            <>
                                                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter-SemiBold", fontSize: 15.5, color: U.buttonInk, flexShrink: 1 }}>
                                                    {packLabel}
                                                </Text>
                                                {packPrice ? (
                                                    <Text style={{ fontFamily: "Inter-Medium", fontSize: 15, color: U.buttonInk, opacity: 0.78 }}>{packPrice}</Text>
                                                ) : null}
                                            </>
                                        )}
                                    </LinearGradient>
                                </Pressable>

                                {/* Yearly: a plan change in the same group — starts today, charged today. */}
                                {yearlyOffered ? (
                                    <Pressable
                                        onPress={buyYearly}
                                        disabled={!!busy}
                                        accessibilityRole="button"
                                        accessibilityLabel={[
                                            t("trial_limit.switch_yearly"),
                                            yearlyPrice ? t("paywall.price_today", { price: yearlyPrice }) : null,
                                        ].filter(Boolean).join(", ")}
                                        accessibilityState={{ disabled: !!busy, busy: busy === "YEARLY" }}
                                        style={{
                                            height: 52, borderRadius: 26, flexDirection: "row", alignItems: "center",
                                            justifyContent: "space-between", paddingHorizontal: 22, gap: 12,
                                            backgroundColor: "rgba(30,92,71,0.1)", borderWidth: 1,
                                            borderColor: "rgba(30,92,71,0.4)",
                                            opacity: busy && busy !== "YEARLY" ? 0.5 : 1,
                                        }}
                                    >
                                        {busy === "YEARLY" ? (
                                            <View style={{ flex: 1, alignItems: "center" }}><ActivityIndicator color={U.accentBright} /></View>
                                        ) : (
                                            <>
                                                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter-SemiBold", fontSize: 15.5, color: U.ink, flexShrink: 1 }}>
                                                    {t("trial_limit.switch_yearly")}
                                                </Text>
                                                {yearlyPrice ? (
                                                    <Text style={{ fontFamily: "Inter-Medium", fontSize: 15, color: U.accentBright }}>
                                                        {t("paywall.price_today", { price: yearlyPrice })}
                                                    </Text>
                                                ) : null}
                                            </>
                                        )}
                                    </Pressable>
                                ) : null}
                            </View>

                            {/* App Store 3.1.2, beside the buttons: what renews and what does not. */}
                            <Text style={{ ...theme.v2.caption, color: U.inkMuted, textAlign: "center", marginTop: 12, paddingHorizontal: 4 }}>
                                {yearlyOffered && yearlyPrice
                                    ? t("trial_limit.terms", { price: yearlyPrice })
                                    : t("paywall.pack_terms")}
                            </Text>

                            <Pressable onPress={dismiss} disabled={!!busy} hitSlop={12} accessibilityRole="button"
                                style={{ paddingTop: 14, paddingBottom: 8, alignItems: "center" }}>
                                <Text style={{ ...theme.text.label, color: U.inkMuted }}>{t("common.not_now")}</Text>
                            </Pressable>
                        </LinearGradient>
                    </Pressable>
                </Animated.View>
            </Pressable>
        </Modal>
    );
}
