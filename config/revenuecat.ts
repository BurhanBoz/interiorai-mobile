/**
 * RevenueCat configuration.
 *
 * <p><b>Activation:</b> When {@link EXPO_PUBLIC_REVENUECAT_API_KEY_IOS} is set
 * to a real {@code appl_*} key, the app uses real RevenueCat SDK + StoreKit.
 * When it's blank, {@link isDummyMode} is {@code true} and the IAP service
 * falls back to a dummy flow (backend accepts {@code provider=DUMMY}).
 *
 * <p><b>Where the key comes from:</b> RevenueCat dashboard → Project Settings
 * → API Keys → "Public iOS SDK Key" (starts with {@code appl_}). This is the
 * <i>public</i> key, safe to ship in client bundle. The Secret REST API key
 * (sk_*) lives in the backend's .env, not here.
 *
 * <p><b>Product ID mapping:</b> Apple product IDs (created in App Store
 * Connect) must match what the backend has in {@code plans.apple_product_id}
 * and {@code credit_packs.apple_product_id} columns. These come from V18
 * (credit packs) + V19 (subscription monthly) + V20 (subscription annual)
 * migrations — they are the SOURCE OF TRUTH.
 */

export const revenueCatConfig = {
    /** Public iOS SDK key — starts with `appl_`. Safe to ship in client. */
    appleApiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_IOS ?? "",
    /** Public Android SDK key — will be added when Google Play launch happens. */
    googleApiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID ?? "",
} as const;

/**
 * When keys are blank, run a local dummy IAP flow (backend accepts dummy).
 * Used in dev environments without RC credentials. Set the key in mobile
 * .env to flip to real RC SDK calls.
 */
export const isDummyMode = !revenueCatConfig.appleApiKey;

/**
 * RC offering identifier — matches what was created in RC dashboard (C6).
 * Mobile fetches `offerings.current` which is this offering once "Make
 * Current" was clicked.
 */
export const DEFAULT_OFFERING_ID = "default";

/**
 * RC package identifiers — must match what was created in RC dashboard
 * Offerings → "default" → packages (C6). Mobile maps plan codes from
 * backend (BASIC / BASIC_ANNUAL / etc.) to these RC package identifiers
 * before calling Purchases.purchasePackage().
 */
export const SUBSCRIPTION_PACKAGE_IDS: Record<string, string> = {
    // Pricing V3 (V40+V42, 2026-07-14): two paid tiers, monthly + annual.
    // RC packages to be created in the dashboard alongside the ASC products.
    BASE: "monthly_base",
    PRO: "monthly_pro2",
    BASE_ANNUAL: "annual_base",
    PRO_ANNUAL: "annual_pro2",
    // Pricing V4 (V59, 2026-08-19). Purchase resolution matches on the
    // PRODUCT identifier first, so these package ids only matter as the
    // offline-cache fallback — but they must exist for that path to work.
    BASE_WEEKLY: "weekly_base",
    PRO_WEEKLY: "weekly_pro",
    // Pro-only lineup (V196, 2.3.0): new products, so new packages — the old ones stay in the
    // offering for 2.2.0 until it is off the field. Unique ids: matching a package by id must never
    // land on the old $8.99 product.
    PRO_V2_WEEKLY: "weekly_pro_v2",
    PRO_V2_MONTHLY: "monthly_pro_v2",
    // 4.3.0 (owner, 16 Dec 2026): weekly + yearly are what is sold; monthly stays mapped for its
    // existing subscribers only.
    PRO_V2_YEARLY: "annual_pro_v2",
};

/**
 * Apple subscription product IDs — must match App Store Connect product
 * IDs AND backend's `plans.apple_product_id` (V19 + V20 migrations).
 *
 * <p>These are kept as an explicit map (rather than derived from plan code)
 * so a backend rename can be tracked without a mobile redeploy: bump only
 * the migration, the mobile mapping stays stable until the next launch.
 */
export const SUBSCRIPTION_PRODUCT_IDS: Record<string, string> = {
    // Pricing V3. ".pro" is burned by the legacy product (ASC ids are not
    // reusable), hence ".pro2" — the plan CODE stays the clean "PRO".
    BASE: "com.roomframeai.subscription.base",
    PRO: "com.roomframeai.subscription.pro2",
    BASE_ANNUAL: "com.roomframeai.subscription.base.annual",
    PRO_ANNUAL: "com.roomframeai.subscription.pro2.annual",
    PRO_V2_WEEKLY: "com.roomframeai.subscription.pro.weekly.v2",
    PRO_V2_MONTHLY: "com.roomframeai.subscription.pro.monthly.v2",
    PRO_V2_YEARLY: "com.roomframeai.subscription.pro.yearly.v2",
};

/**
 * Apple consumable product IDs for credit packs — matches V18 migration.
 *
 * <p>Backend lookup: `credit_packs.apple_product_id` column. Mobile maps
 * the backend pack code (CREDITS_SMALL / MEDIUM / LARGE) → Apple product ID
 * before calling Purchases.purchaseProduct().
 *
 * <p>NOTE: package identifiers do NOT apply here — credit packs are NOT
 * inside an offering. They're standalone consumable IAPs.
 */
export const CREDIT_PACK_PRODUCT_IDS: Record<string, string> = {
    // V42 relaunch (20/50/100). Old .small/.medium/.large ids are burned in
    // ASC and stay on the deactivated legacy pack rows.
    CREDITS_20: "com.roomframeai.credits.c20",
    CREDITS_50: "com.roomframeai.credits.c50",
    CREDITS_100: "com.roomframeai.credits.c100",
};
