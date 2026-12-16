/**
 * Price display — single source of truth for every money string in the UI.
 *
 * <p>Two-tier resolution, StoreKit-first:
 * <ol>
 *   <li><b>StoreKit/RevenueCat</b> — the price the user will ACTUALLY be
 *       charged, pre-formatted by Apple for the device's storefront
 *       ("₺2.499,99", "¥3,800", "AED 189.99"). Currency, VAT inclusion,
 *       symbol position and digit grouping are all Apple's — we never do
 *       currency math or symbol lookup ourselves.</li>
 *   <li><b>Backend fallback</b> — `plans`/`credit_packs` price in USD cents,
 *       shown only while store prices haven't loaded yet (first render,
 *       offline, dummy mode). Matches the pre-localization behavior, so the
 *       app never renders an empty price.</li>
 * </ol>
 *
 * <p>Why not convert currencies ourselves: the App Store price in each
 * storefront is NOT a live FX conversion — Apple assigns per-country price
 * points (and we may later customize them per region). Any local conversion
 * would show a number different from Apple's payment sheet, which is both
 * confusing and a review risk. StoreKit's string is the contract.
 */

/** Localized price snapshot for one App Store product. */
export interface StorePrice {
    /** Fully formatted price incl. currency symbol — e.g. "₺2.499,99". */
    priceString: string;
    /** Numeric price in the storefront currency — for math (discount %). */
    price: number;
    /** ISO 4217 code — e.g. "TRY", "AED", "JPY". */
    currencyCode: string;
    /**
     * Localized per-month price for subscriptions (annual ÷ 12), formatted
     * by the SDK for the device locale. Null for consumables/monthly.
     */
    pricePerMonthString: string | null;
    /** Localized per-week price of a subscription (a year ÷ 52), formatted by the SDK. Null for consumables. */
    pricePerWeekString?: string | null;
    /**
     * The introductory offer the store attaches to the product, or null: either a PAID first period
     * (2.0.0's first week at a lower price) or, from 4.3.0, a FREE TRIAL ({@code price === 0}). The
     * screen reads the length of a trial from here and never from a constant, so what it says is what
     * Apple's sheet will say. Whether THIS user may take the offer is a separate question, answered
     * by introEligibility.
     */
    intro?: StoreIntro | null;
}

/** An introductory offer: "$3.99 for 1 week", or a free trial of 3 days (price 0). */
export interface StoreIntro {
    /** Formatted by Apple for the storefront, e.g. "6,99 €" — "0,00 €" for a free trial. */
    priceString: string;
    /** 0 = free trial. */
    price: number;
    /** DAY | WEEK | MONTH | YEAR */
    periodUnit: string;
    periodUnits: number;
    /** How many periods run at the intro price. */
    cycles: number;
}

/** True when the offer is a free trial. */
export function isFreeTrial(intro: StoreIntro | null | undefined): intro is StoreIntro {
    return !!intro && intro.price === 0;
}

/** How many days a trial runs, for "3 days free". Months and years are counted the way Apple names them. */
export function trialDays(intro: StoreIntro): number {
    const per = intro.periodUnit === "DAY" ? 1 : intro.periodUnit === "WEEK" ? 7 : intro.periodUnit === "MONTH" ? 30 : 365;
    return per * intro.periodUnits * Math.max(1, intro.cycles);
}

/** The moment a trial that starts now ends — the first charge. Calendar-true for months and years. */
export function trialEndFrom(intro: StoreIntro, from: Date = new Date()): Date {
    const d = new Date(from.getTime());
    const n = intro.periodUnits * Math.max(1, intro.cycles);
    if (intro.periodUnit === "MONTH") d.setMonth(d.getMonth() + n);
    else if (intro.periodUnit === "YEAR") d.setFullYear(d.getFullYear() + n);
    else d.setDate(d.getDate() + n * (intro.periodUnit === "WEEK" ? 7 : 1));
    return d;
}

/** productId → StorePrice map, as held by storePricesStore. */
export type StorePriceMap = Record<string, StorePrice>;

/**
 * Legacy/fallback formatter for backend cents — the exact behavior all
 * screens had before StoreKit localization (three copies, now one).
 */
export function formatBackendPrice(cents: number, currency: string): string {
    const amount = (cents / 100).toFixed(2);
    return currency === "USD" ? `$${amount}` : `${amount} ${currency}`;
}

/**
 * The price string to render for a product: StoreKit-localized when the
 * store map has it, backend-USD fallback otherwise.
 *
 * <p>Pure function (not a hook) so it can be called inside list `.map()`
 * renders; pass the map from `useStorePricesStore((s) => s.prices)`.
 *
 * @param prices          live map from storePricesStore
 * @param appleProductId  product to look up (null/undefined → fallback,
 *                        e.g. the FREE plan which has no store product)
 * @param fallbackCents   backend price in cents
 * @param fallbackCurrency backend currency code ("USD")
 */
export function formatProductPrice(
    prices: StorePriceMap,
    appleProductId: string | null | undefined,
    fallbackCents: number,
    fallbackCurrency: string,
): string {
    const store = appleProductId ? prices[appleProductId] : undefined;
    return store?.priceString ?? formatBackendPrice(fallbackCents, fallbackCurrency);
}
