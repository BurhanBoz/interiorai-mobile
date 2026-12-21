import { View, Text, ScrollView, Pressable, ActivityIndicator, Alert } from "react-native";
import { theme } from "@/config/theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useCreditStore } from "@/stores/creditStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useStorePricesStore } from "@/stores/storePricesStore";
import { formatProductPrice } from "@/utils/price";
import { isDummyMode } from "@/config/revenuecat";
import * as iap from "@/services/iap";
import { recordPaywallEvent } from "@/services/telemetry";
import {
    purchaseAlertKeys,
    reportPurchaseOutcome,
    reportPurchaseSuccess,
} from "@/services/purchaseOutcome";
import type { PlanResponse } from "@/types/api";
import { SubscriptionDisclosure } from "@/components/ui/SubscriptionDisclosure";

interface PlanHighlight {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    description: string;
}

function highlightsFor(plan: PlanResponse | undefined, t: TFunction): PlanHighlight[] {
    if (!plan) return [];
    // V3: every plan runs the same best-in-class models — a "model tier"
    // row would be noise, so the highlights lead with credits.
    const rows: PlanHighlight[] = [
        {
            icon: "speedometer-outline",
            title: t("plans.highlight_credits_title", { count: plan.monthlyCredits }),
            description: t("plans.highlight_credits_desc"),
        },
    ];
    if (!plan.watermark) {
        rows.push({
            icon: "shield-checkmark-outline",
            title: t("plans.row_no_watermark"),
            description: t("plans.highlight_no_watermark_desc"),
        });
    }
    if (plan.permissions?.allow_commercial_spaces) {
        rows.push({
            icon: "business-outline",
            title: t("plans.row_commercial"),
            description: t("plans.highlight_commercial_desc"),
        });
    }
    const feat = (code: string) => plan.features?.find((f) => f.featureCode === code)?.enabled;
    if (feat("INPAINT")) {
        rows.push({
            icon: "brush-outline",
            title: t("plans.row_inpaint"),
            description: t("plans.highlight_inpaint_desc"),
        });
    }
    if (feat("STYLE_TRANSFER")) {
        rows.push({
            icon: "color-palette-outline",
            title: t("plans.row_style_transfer"),
            description: t("plans.highlight_style_desc"),
        });
    }
    return rows;
}

/** "/month" or "/ year" — must match the plan actually being confirmed. */
function periodSuffix(plan: PlanResponse, t: TFunction): string {
    if (plan.billingPeriod === "YEARLY") return t("plans.per_year");
    return plan.billingPeriod === "WEEKLY" ? t("plans.per_week") : t("plans.per_month");
}

export default function PlanConfirmScreen() {
    const { t, i18n } = useTranslation();
    const params = useLocalSearchParams<{ planCode?: string }>();
    const plans = useSubscriptionStore((s) => s.plans);
    const storePrices = useStorePricesStore((s) => s.prices);
    const hydrateStorePrices = useStorePricesStore((s) => s.hydrate);
    const fetchPlans = useSubscriptionStore((s) => s.fetchPlans);
    const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
    const fetchBalance = useCreditStore((s) => s.fetchBalance);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!plans) fetchPlans().catch(() => {});
        // Confirmation + Apple disclosure must show the storefront price the
        // payment sheet will actually charge — retry hydration if boot missed it.
        hydrateStorePrices();
    }, []);

    const plan = useMemo(
        () => plans?.find((p) => p.code === params.planCode),
        [plans, params.planCode],
    );
    const highlights = useMemo(() => highlightsFor(plan, t), [plan, t]);

    // Mirror of the backend's Apple rule (AppleIapServiceImpl PRODUCT_CHANGE):
    // target quota > current quota → immediate upgrade; anything else between
    // two PAID plans (downgrade, or duration crossgrade like monthly→annual)
    // is applied by Apple at the period boundary. Disclose that BEFORE the
    // payment sheet so the "paid but nothing changed" confusion can't happen.
    const currentSub = useSubscriptionStore((s) => s.subscription);
    const isDeferredChange = Boolean(
        plan
        && currentSub
        && currentSub.planCode !== "FREE"
        && currentSub.planCode !== plan.code
        && plan.monthlyCredits <= currentSub.monthlyCredits,
    );
    const periodEndLabel = useMemo(() => {
        const iso = currentSub?.currentPeriodEnd;
        if (!iso) return "";
        try {
            return new Date(iso).toLocaleDateString(i18n.language, {
                day: "numeric", month: "long", year: "numeric",
            });
        } catch {
            return iso.slice(0, 10);
        }
    }, [currentSub?.currentPeriodEnd, i18n.language]);

    const handleConfirm = async () => {
        if (!plan) return;
        setSubmitting(true);
        // Same funnel table as the paywall (V65). Until 2026-09-06 purchases
        // made from this screen were invisible in paywall_events, so the one
        // report every pricing decision leans on could not say where a sale
        // came from.
        await recordPaywallEvent("PURCHASE_STARTED", { source: "PLANS_SCREEN", planCode: plan.code });
        try {
            // iap.purchaseSubscription: dummy mode → backend activate-dummy;
            // RC mode → Apple StoreKit payment sheet. The authoritative
            // activation happens server-side via the RevenueCat webhook
            // (INITIAL_PURCHASE → AppleIapService), which lands ~1-3s after
            // the payment sheet closes — NOT synchronously here.
            await iap.purchaseSubscription(plan.code, plan.appleProductId);

            // Apple has taken the payment: from here a failed refresh is a
            // refresh to try again, never "activation failed" (the same trap
            // the pack flow fell into during a deploy, 2026-09-25 20:46).
            await fetchPlans().catch(() => {});

            // Poll for the RC webhook to reconcile. The purchase succeeded
            // on Apple's side; the backend subscription flips once RC
            // delivers the webhook. Without this poll we'd read stale
            // (pre-purchase) state and tell the user nothing changed.
            // 6 tries × 1.5s = 9s ceiling — comfortably covers RC's typical
            // 1-3s delivery while staying under the user's patience window.
            // Dummy mode reconciles instantly so the first poll exits.
            const targetPlan = plan.code;
            let reconciled = false;
            let scheduled = false;
            for (let attempt = 0; attempt < 6; attempt++) {
                await Promise.all([fetchSubscription(), fetchBalance()]).catch(() => {});
                const subNow = useSubscriptionStore.getState().subscription;
                if (subNow?.planCode === targetPlan) {
                    reconciled = true;
                    break;
                }
                // Apple-deferred downgrade/crossgrade: StoreKit confirmed the
                // election, but the switch happens at the period boundary.
                // The webhook records it as scheduledPlanCode ~1-3s after the
                // sheet closes — recognize it and STOP polling; the plan is
                // not supposed to flip now (founder bug 2026-07-16: this read
                // as "payment ok but nothing changed").
                if (subNow?.scheduledPlanCode === targetPlan) {
                    scheduled = true;
                    break;
                }
                await new Promise((r) => setTimeout(r, 1500));
            }

            // 3.0.0: PURCHASED only once the server has the plan (or the deferred change) — a
            // purchase the server has not settled yet is PURCHASE_PENDING, never a sale on paper.
            if (reconciled || scheduled) {
                await reportPurchaseSuccess({ source: "PLANS_SCREEN", planCode: plan.code });
            } else {
                await recordPaywallEvent("PURCHASE_PENDING", { source: "PLANS_SCREEN", planCode: plan.code });
            }

            const scheduledDate = (() => {
                const iso = useSubscriptionStore.getState().subscription?.scheduledChangeAt
                    ?? useSubscriptionStore.getState().subscription?.currentPeriodEnd;
                if (!iso) return "";
                try {
                    return new Date(iso).toLocaleDateString(i18n.language, {
                        day: "numeric", month: "long", year: "numeric",
                    });
                } catch {
                    return iso.slice(0, 10);
                }
            })();

            Alert.alert(
                reconciled
                    ? t("plans.confirm_activated_title")
                    : scheduled
                        ? t("plans.change_scheduled_title", {
                            defaultValue: "Plan change scheduled",
                        })
                        : t("plans.confirm_activating_title", {
                            defaultValue: "Purchase received",
                        }),
                reconciled
                    ? t("plans.confirm_activated_description", {
                        plan: plan.name,
                        credits: plan.monthlyCredits,
                    })
                    : scheduled
                        ? t("plans.change_scheduled_description", {
                            defaultValue:
                                "Apple applies this change at the end of your current billing period. {{plan}} starts on {{date}} — until then your current plan stays active.",
                            plan: plan.name,
                            date: scheduledDate,
                        })
                        : t("plans.confirm_activating_description", {
                            defaultValue:
                                "Your purchase went through. Your plan will update in a moment — pull to refresh if it doesn't appear shortly.",
                        }),
                [
                    {
                        text: "OK",
                        // Land the user on Profile so they immediately see the
                        // new plan badge + refreshed balance, instead of back
                        // on the (now stale) plans list. replace() drops the
                        // confirm screen from the stack.
                        onPress: () => router.replace("/(tabs)/profile"),
                    },
                ],
            );
        } catch (e: unknown) {
            // User tapped Cancel in the Apple payment sheet — quiet dismiss,
            // no error alert needed (Apple already showed the cancel UI).
            // Everything else is recorded with its cause.
            const result = await reportPurchaseOutcome(e, {
                source: "PLANS_SCREEN", planCode: plan.code,
            });
            if (result.cancelled) {
                return;
            }
            const named = purchaseAlertKeys(result);
            if (named) {
                Alert.alert(t(named.title), t(named.body));
                return;
            }
            const status = (e as any)?.response?.status;
            const message =
                status >= 500
                    ? t("errors.generic")
                    : t("plans.confirm_activation_failed");
            Alert.alert(t("plans.confirm_activation_failed"), message);
        } finally {
            setSubmitting(false);
        }
    };

    if (!plan) {
        return (
            <SafeAreaView edges={["bottom"]} className="flex-1 bg-surface items-center justify-center">
                <ActivityIndicator color={theme.color.goldMidday} />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={["bottom"]} className="flex-1 bg-surface">
            <ScrollView
                className="flex-1"
                contentContainerStyle={{ paddingHorizontal: 32, paddingBottom: 40 }}
                showsVerticalScrollIndicator={false}
            >
                {/* Drag handle */}
                <View className="items-center pt-4 pb-8">
                    <View
                        className="rounded-full bg-surface-container-highest"
                        style={{ width: 40, height: 4 }}
                    />
                </View>

                {/* Header */}
                <View style={{ marginBottom: 32 }}>
                    <Text
                        className="font-label text-secondary"
                        style={{
                            ...theme.text.label,
                            marginBottom: 16,
                          }}
                    >
                        {t("plans.confirm_membership_tier")}
                    </Text>

                    <View className="flex-row justify-between items-end">
                        <Text
                            className="font-headline text-on-surface"
                            style={{ ...theme.text.display }}
                        >
                            {t("plans.confirm_upgrade_to")}{"\n"}
                            {plan.name}
                        </Text>
                        <View style={{ alignItems: "flex-end" }}>
                            <Text
                                className="font-headline text-secondary"
                                style={{ ...theme.text.display }}
                            >
                                {formatProductPrice(storePrices, plan.appleProductId, plan.priceCents, plan.currency)}
                            </Text>
                            <Text
                                className="font-body text-on-surface-variant"
                                style={{ ...theme.text.body, marginTop: 2 }}
                            >
                                {periodSuffix(plan, t)}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Apple-deferred disclosure — shown before the payment sheet
                    for downgrades/crossgrades so the user consents knowingly:
                    when it starts, that current credits carry over, and that
                    packs are never touched. */}
                {isDeferredChange && (
                    <View style={{
                        flexDirection: "row", alignItems: "flex-start", gap: 10,
                        marginBottom: 28, paddingVertical: 14, paddingHorizontal: 16,
                        borderRadius: theme.radius.md, borderWidth: 1,
                        borderColor: "rgba(30,92,71,0.35)",
                        backgroundColor: "rgba(30,92,71,0.07)",
                    }}>
                        <Ionicons name="time-outline" size={18} color={theme.color.goldMidday} style={{ marginTop: 1 }} />
                        <Text className="font-body" style={{ ...theme.text.body, flex: 1, color: theme.color.onSurface }}>
                            {t("plans.deferred_notice", {
                                defaultValue:
                                    "This change takes effect at the end of your current period ({{date}}). Until then your current plan stays active; unused credits carry over to the new plan, and purchased credit packs are always yours.",
                                date: periodEndLabel,
                            })}
                        </Text>
                    </View>
                )}

                {/* Feature highlights */}
                <View style={{ marginBottom: 32 }}>
                    {highlights.map((feature, idx) => (
                        <View
                            key={feature.title}
                            className="flex-row items-start"
                            style={{
                                paddingVertical: 24,
                                gap: 16,
                                borderBottomWidth: idx < highlights.length - 1 ? 1 : 0,
                                borderBottomColor: "rgba(20,32,26,0.09)",
                            }}
                        >
                            <Ionicons
                                name={feature.icon}
                                size={24}
                                color={theme.color.goldMidday}
                                style={{ marginTop: 2 }}
                            />
                            <View className="flex-1" style={{ gap: 4 }}>
                                <Text
                                    className="font-body text-on-surface"
                                    style={{ ...theme.text.subtitle }}
                                >
                                    {feature.title}
                                </Text>
                                <Text
                                    className="font-body text-on-surface-variant"
                                    style={{ ...theme.text.body }}
                                >
                                    {feature.description}
                                </Text>
                            </View>
                        </View>
                    ))}
                </View>

                {/* Dummy-mode notice */}
                {isDummyMode && (
                    <View
                        className="rounded-xl flex-row items-center"
                        style={{
                            padding: 16,
                            gap: 12,
                            marginBottom: 16,
                            backgroundColor: "rgba(30,92,71,0.08)",
                            borderWidth: 1,
                            borderColor: "rgba(30,92,71,0.2)",
                        }}
                    >
                        <Ionicons name="flask-outline" size={20} color={theme.color.goldMidday} />
                        <Text
                            className="flex-1 font-body text-on-surface-variant"
                            style={{ ...theme.text.caption }}
                        >
                            {t("plans.confirm_dev_notice", { plan: plan.name })}
                        </Text>
                    </View>
                )}

                {/* Credit packs alternative */}
                <Pressable
                    onPress={() => {
                        router.back();
                        setTimeout(() => router.push("/credits/packs"), 200);
                    }}
                    className="rounded-xl bg-surface-container-high flex-row items-center"
                    style={{ padding: 16, gap: 16, marginBottom: 32 }}
                >
                    <Ionicons name="flash-outline" size={22} color={theme.color.goldMidday} />
                    <View className="flex-1">
                        <Text
                            className="font-body text-on-surface"
                            style={{ ...theme.text.body, marginBottom: 2 }}
                        >
                            {t("plans.confirm_not_ready")}
                        </Text>
                        <Text
                            className="font-body text-on-surface-variant"
                            style={{ ...theme.text.caption }}
                        >
                            {t("plans.confirm_buy_packs_instead")}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.color.onSurfaceMuted} />
                </Pressable>
            </ScrollView>

            {/* Bottom CTA */}
            <View className="px-8 pb-2" style={{ paddingTop: 16 }}>
                <Pressable
                    onPress={handleConfirm}
                    disabled={submitting}
                    style={({ pressed }) => ({
                        transform: [{ scale: pressed && !submitting ? 0.98 : 1 }],
                        opacity: submitting ? 0.7 : 1,
                    })}
                >
                    <LinearGradient
                        colors={[theme.color.goldMidday, theme.color.goldDusk]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 12,
                            height: 56,
                            borderRadius: theme.radius.md,
                            paddingHorizontal: theme.space.gutter,
                            borderWidth: 1,
                            borderColor: "rgba(30,92,71,0.3)",
                        }}
                    >
                        {submitting ? (
                            <ActivityIndicator color={theme.color.onGold} />
                        ) : (
                            <>
                                <Text
                                    numberOfLines={1}
                                    style={{
                                        ...theme.text.label,
                                        color: theme.color.onGold,
                                      }}
                                >
                                    {t("plans.confirm")}
                                </Text>
                                <Ionicons name="arrow-forward" size={20} color={theme.color.onGold} />
                            </>
                        )}
                    </LinearGradient>
                </Pressable>

                {/* Apple App Store guideline 3.1.2 — required disclosure block.
                    Sits between primary CTA and secondary Return so it's in
                    the user's eye line at decision time, not buried below.
                    Reviewer rejects builds that omit any of these elements. */}
                <SubscriptionDisclosure
                    planName={plan.name}
                    pricePerPeriod={`${formatProductPrice(storePrices, plan.appleProductId, plan.priceCents, plan.currency)}${periodSuffix(plan, t)}`}
                />

                <Pressable
                    onPress={() => router.back()}
                    className="items-center"
                    style={{ paddingVertical: 16 }}
                >
                    <Text
                        className="font-body text-on-surface-variant"
                        style={{
                            ...theme.text.body,
                            textDecorationLine: "underline",
                            textDecorationColor: "rgba(20,32,26,0.18)",
                          }}
                    >
                        {t("plans.confirm_cancel_return")}
                    </Text>
                </Pressable>
            </View>
        </SafeAreaView>
    );
}
