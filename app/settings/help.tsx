import { useMemo, useState } from "react";
import { theme } from "@/config/theme";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Linking,
  Alert,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";
import { resetTours } from "@/hooks/useFirstRunTour";
import { resetReviewPrompt } from "@/hooks/useReviewPrompt";
import { resetPushAsk } from "@/hooks/usePushRegistration";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/stores/authStore";
import { clearFlag } from "@/utils/oneShotFlag";
import { firstResultOfferFlag } from "@/hooks/useFirstResultPaywall";
import { useSubscriptionStore } from "@/stores/subscriptionStore";

const SUPPORT_EMAIL = "boz.burhan8@gmail.com";

// Single source of truth for which FAQs render. Question/answer strings
// come from i18n — never hardcode English here (8 locales must stay in sync).
const FAQ_KEYS = ["q1", "q2", "q3", "q4", "q5", "q6"] as const;

// Generation parameters documented for the user. Rendered as a compact
// reference list below the FAQ so power-users can discover what each knob
// in Studio actually does. Each entry is a translation-key pair; English
// defaults (and a Turkish draft) live in i18n/*.json alongside the FAQ.
// Plan gate lives in copy — we don't cross-reference usePlanPermission here
// because this doc is a reference, not a live UI gate.
/**
 * 🔴 Only controls the user can actually find.
 *
 * <p>Five entries came off on 2026-09-19 because the redesign removed the
 * controls they described: quality tier, speed mode, variants (number of
 * outputs), negative prompt and seed. A help page that explains a knob which
 * is not on any screen is worse than one that omits it — the reader goes
 * looking, fails, and concludes the app is broken rather than the doc stale.
 *
 * <p>When a control comes back, its entry comes back with it. The i18n keys
 * were left in the bundle for exactly that.
 */
const GENERATION_PARAMS = [
  { icon: "sparkles-outline", key: "design_mode" },
  { icon: "contrast-outline", key: "strength" },
  { icon: "layers-outline", key: "preserve_layout" },
  { icon: "color-palette-outline", key: "color_palette" },
  { icon: "image-outline", key: "reference_image" },
] as const;

/**
 * Parameter reference row — icon · title · one-line description · plan-gate
 * badge. Collapsed by default; tap to expand the description. Matches the
 * visual rhythm of the FAQ accordion above it so the two sections feel like
 * a single reference document.
 */
function ParameterRow({
  icon,
  titleKey,
  descKey,
  gateKey,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  titleKey: string;
  descKey: string;
  gateKey: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const gate = t(gateKey, { defaultValue: "" });

  return (
    <Pressable
      onPress={() => setOpen(!open)}
      className="bg-surface-container-high rounded-xl"
      style={{
        paddingVertical: 16,
        paddingHorizontal: 18,
        borderWidth: 1,
        borderColor: open ? "rgba(30,92,71,0.2)" : "rgba(20,32,26,0.108)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.radius.sm,
            backgroundColor: "rgba(30,92,71,0.08)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons
            name={icon}
            size={18}
            color={open ? theme.color.goldMidday : theme.color.goldMidday}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              ...theme.text.subtitle,
              color: open ? theme.color.goldMidday : theme.color.onSurface,
            }}
          >
            {t(titleKey)}
          </Text>
          {gate ? (
            <Text
              style={{
                ...theme.text.caption,
                marginTop: 3,
                color: "rgba(30,92,71,0.55)",
              }}
            >
              {gate}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color={open ? theme.color.goldMidday : theme.color.onSurfaceMuted}
        />
      </View>
      {open ? (
        <Text
          style={{
            ...theme.text.body,
            marginTop: 14,
            paddingLeft: 50,
            color: theme.color.onSurfaceVariant,
          }}
        >
          {t(descKey)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function AccordionItem({
  questionKey,
  answerKey,
  defaultOpen = false,
}: {
  questionKey: string;
  answerKey: string;
  defaultOpen?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Pressable
      onPress={() => setOpen(!open)}
      className="bg-surface-container-high rounded-xl p-6"
      style={
        open
          ? { borderWidth: 1, borderColor: "rgba(30,92,71,0.2)" }
          : undefined
      }
    >
      <View className="flex-row items-center justify-between">
        <Text
          className="font-body font-medium flex-1 mr-3"
          style={{ ...theme.text.subtitle, color: open ? theme.color.goldMidday : theme.color.onSurface }}
        >
          {t(questionKey)}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={20}
          color={open ? theme.color.goldMidday : theme.color.onSurfaceMuted}
        />
      </View>
      {open && (
        <Text
          className="font-body text-on-surface-variant mt-4"
          style={{ ...theme.text.body }}
        >
          {t(answerKey)}
        </Text>
      )}
    </Pressable>
  );
}

export default function HelpScreen() {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const user = useAuthStore(s => s.user);
  const subscription = useSubscriptionStore(s => s.subscription);
  const appVersion = Constants.expoConfig?.version ?? "1.0.0";
  const [toursReset, setToursReset] = useState(false);

  // Client-side filter over the translated q/a pair so search works in the
  // active language, not just English.
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return FAQ_KEYS.filter(key => {
      if (!query) return true;
      const q = t(`settings.help_faq_${key}_q`).toLowerCase();
      const a = t(`settings.help_faq_${key}_a`).toLowerCase();
      return q.includes(query) || a.includes(query);
    });
  }, [search, t]);

  const openSupportMail = () => {
    const subject = t("settings.help_mail_subject");
    const body = t("settings.help_mail_body", {
      version: appVersion,
      userId: user?.id ?? "—",
      plan: subscription?.planCode ?? "FREE",
    });
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(body)}`;
    Linking.openURL(url);
  };

  return (
    <SafeAreaView className="flex-1 bg-surface">
      {/* TopAppBar — back + centered title. Previous layout had a wide
          uppercased brand name plus a decorative avatar placeholder, which
          overflowed on iPhone SE. Short title + spacer = symmetric flex. */}
      <View
        className="bg-surface px-6 flex-row items-center justify-between"
        style={{ height: 64 }}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          className="w-10 h-10 items-center justify-center rounded-full"
        >
          <Ionicons name="arrow-back" size={24} color={theme.color.goldMidday} />
        </Pressable>
        <Text
          className="font-headline flex-1 text-center"
          style={{
            ...theme.text.caption,
            color: theme.color.goldMidday,
          }}
        >
          {t("settings.help_title_header")}
        </Text>
        {/* Symmetric spacer so the title centers optically */}
        <View style={{ width: 40, height: 40 }} />
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-6 pb-32"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Section */}
        <View className="mb-12 mt-8">
          <Text
            className="font-headline text-on-background mb-4"
            style={{ ...theme.text.hero }}
          >
            {t("settings.help_title")}
          </Text>
          <View
            className="mb-6"
            style={{ width: 96, height: 4, backgroundColor: theme.color.goldMidday }}
          />
          <Text
            className="font-body text-on-surface-variant"
            style={{ ...theme.text.body, maxWidth: 320 }}
          >
            {t("settings.help_hero_subtitle")}
          </Text>
        </View>

        {/* Search Bar */}
        <View className="mb-12">
          <Text
            className="font-label text-outline mb-3"
            style={{
              ...theme.text.caption,
            }}
          >
            {t("settings.help_search_label")}
          </Text>
          <View className="relative">
            <View className="bg-surface-container-low rounded-xl flex-row items-center">
              <Ionicons
                name="search"
                size={20}
                color={theme.color.onSurfaceMuted}
                style={{ position: "absolute", left: 16, zIndex: 1 }}
              />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("settings.help_search_placeholder")}
                placeholderTextColor="rgba(20,32,26,0.3)"
                className="flex-1 font-body text-on-surface"
                style={{
                  ...theme.text.body,
                  paddingVertical: 16,
                  paddingLeft: 48,
                  paddingRight: 16,
                }}
              />
              {search.length > 0 && (
                <Pressable
                  onPress={() => setSearch("")}
                  hitSlop={8}
                  style={{ position: "absolute", right: 16 }}
                >
                  <Ionicons name="close-circle" size={18} color={theme.color.onSurfaceMuted} />
                </Pressable>
              )}
            </View>
          </View>
        </View>

        {/* FAQ Section */}
        <View className="mb-16">
          <Text
            className="font-headline text-on-background mb-8"
            style={{ ...theme.text.headline }}
          >
            {t("settings.help_faq_title")}
          </Text>
          <View style={{ gap: 24 }}>
            {filtered.map((key, idx) => (
              <AccordionItem
                key={key}
                questionKey={`settings.help_faq_${key}_q`}
                answerKey={`settings.help_faq_${key}_a`}
                defaultOpen={idx === 0 && !search}
              />
            ))}
            {filtered.length === 0 && (
              <Text
                className="font-body text-on-surface-variant text-center py-8"
                style={{ ...theme.text.body }}
              >
                {t("settings.help_no_results", { query: search })}
              </Text>
            )}
          </View>
        </View>

        {/* Generation Parameters — a reference guide for every knob the user
            sees in Studio. Not live-gated against the current plan (the
            Studio screens enforce that); this is documentation a curious
            user can read once and understand the whole system. */}
        <View className="mb-16">
          <Text
            className="font-headline text-on-background mb-3"
            style={{ ...theme.text.headline }}
          >
            {t("settings.help_params_title")}
          </Text>
          <Text
            className="font-body text-on-surface-variant mb-8"
            style={{ ...theme.text.body }}
          >
            {t("settings.help_params_intro")}
          </Text>
          <View style={{ gap: 12 }}>
            {GENERATION_PARAMS.map((p) => (
              <ParameterRow
                key={p.key}
                icon={p.icon as ComponentProps<typeof Ionicons>["name"]}
                titleKey={`settings.help_param_${p.key}_title`}
                descKey={`settings.help_param_${p.key}_desc`}
                gateKey={`settings.help_param_${p.key}_gate`}
              />
            ))}
          </View>
        </View>

        {/* Contact Section */}
        <View className="bg-surface-container-low rounded-xl p-8 mb-16 items-center">
          <Text
            className="font-headline text-on-background mb-6"
            style={{ ...theme.text.headline }}
          >
            {t("settings.help_still_curious")}
          </Text>
          <View className="w-full mb-6">
            <PrimaryButton
              label={t("settings.help_contact_us")}
              leftIcon="mail-outline"
              onPress={openSupportMail}
            />
          </View>
          <View className="items-center" style={{ gap: 4 }}>
            <Text
              className="font-label text-outline"
              style={{
                ...theme.text.caption,
              }}
            >
              {t("settings.help_direct_channel")}
            </Text>
            <Pressable onPress={openSupportMail}>
              <Text
                className="font-label font-bold"
                style={{
                  ...theme.text.caption,
                  color: theme.color.goldMidday,
                }}
              >
                {SUPPORT_EMAIL}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Version Footer */}
        {/* A long press here replays the first-run tour on this device — and,
            since 2.3.3, resets the rating and notification asks too — for the
            owner's TestFlight checks, invisible to everyone else. The tour
            still only shows to an account that has never rendered. */}
        <View className="items-center pb-12">
          <Pressable
            delayLongPress={1500}
            onLongPress={() => {
              // Build 115 (owner, 14 Oct): also forget this identity's first open and the first-result
              // offer, so the next cold start plays the intro (app/intro.tsx) like a brand-new install.
              // The keys mirror app/index.tsx and hooks/useFirstResultPaywall.ts.
              const uid = useAuthStore.getState().user?.id;
              const firstRun = uid ? [clearFlag(`first_open:${uid}`), clearFlag(`first_open_at:${uid}`), clearFlag(firstResultOfferFlag(uid)), clearFlag(`result_count:${uid}`)] : [];
              const softReset = () => Promise.all([resetTours(), resetReviewPrompt(), resetPushAsk(), ...firstRun]);
              // Build 117 (owner, 14 Oct): a second choice that also forgets the guest identity
              // (device_key in the Keychain survives a reinstall), so the next screen is onboarding
              // and a NEW guest account is created. The old account stays on the server; its
              // gallery is no longer on this phone. Owner-only door, so it asks once, plainly.
              Haptics.selectionAsync();
              Alert.alert(
                t("settings.reset_title", { defaultValue: "Test reset" }),
                t("settings.reset_body", { defaultValue: "First-run screens, or a full reset that starts as a new guest (this account's gallery leaves this phone)." }),
                [
                  { text: t("common.cancel"), style: "cancel" },
                  {
                    text: t("settings.reset_first_run", { defaultValue: "First-run screens" }),
                    onPress: () => softReset().then(() => {
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      setToursReset(true);
                      setTimeout(() => setToursReset(false), 2000);
                    }),
                  },
                  {
                    text: t("settings.reset_full", { defaultValue: "Full reset (new guest)" }),
                    style: "destructive",
                    onPress: async () => {
                      await softReset().catch(() => {});
                      await SecureStore.deleteItemAsync("device_key").catch(() => {});
                      await useAuthStore.getState().logout();
                      router.replace("/(auth)/onboarding" as never);
                    },
                  },
                ],
              );
            }}
          >
            <Text
              className="font-label text-center"
              style={{
                ...theme.text.caption,
                color: theme.color.onSurfaceMuted,
                opacity: 0.5,
              }}
            >
              {t("settings.help_version_label", { version: appVersion })}
              {toursReset ? " ✓" : ""}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
