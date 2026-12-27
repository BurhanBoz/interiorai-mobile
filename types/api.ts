// ── Enums ──────────────────────────────────────
export type DesignMode = "REDESIGN" | "EMPTY_ROOM" | "INPAINT" | "STYLE_TRANSFER" | "OUTDOOR" | "SEASONAL";
export type QualityTier = "STANDARD" | "HD" | "ULTRA_HD";
export type JobStatus = "PENDING" | "SUBMITTED" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
export type StorageStatus = "PENDING" | "UPLOADED" | "FAILED";
export type FileKind = "INPUT" | "OUTPUT" | "REFERENCE" | "MASK" | "PREVIEW" | "AVATAR";

// ── Auth ───────────────────────────────────────
export interface UserResponse {
    id: string;
    email: string;
    displayName: string;
    status: string;
    createdAt: string;
    /** V53 guest-first — anonymous device account */
    guest?: boolean;
    /** "APPLE" / "GOOGLE" when the provider owns the account; absent otherwise. */
    externalProvider?: string | null;
}

export interface AuthResponse {
    token: string;
    user: UserResponse;
    organizationId: string;
}

// ── Catalog ────────────────────────────────────
export interface CatalogItemResponse {
    id: string;
    code: string;
    name: string;
    description: string;
    category: string;
    previewUrl: string;
}

/**
 * One open season of the decorate-only mode (V202, build 114). The first in the
 * list leads the Studio. `names` is locale → title; fall back to `name`.
 */
export interface SeasonResponse {
    code: string;
    name: string;
    names: Record<string, string> | null;
    previewBeforeUrl: string | null;
    previewAfterUrl: string | null;
    startsAt: string | null;
    endsAt: string | null;
    themes: CatalogItemResponse[];
}

/** One model a design may be drawn with (4.5.0). `code` "" is the one every build has. */
export interface ImageModelOption {
    code: string;
    /** English; the app shows its own words for the codes it knows (studio.model_*). */
    name: string;
    /** Credits on top of the design's price. */
    extraCredits: number;
}

/** One picture size a design may be ordered in (4.5.0): "2K", "4K". */
export interface ImageSizeOption {
    code: string;
    extraCredits: number;
}

/** GET /api/catalog/picture-options. An empty list = the switch is off for this build. */
export interface PictureOptionsResponse {
    imageModels: ImageModelOption[];
    imageSizes: ImageSizeOption[];
}

// ── Files ──────────────────────────────────────
export interface FileResponse {
    id: string;
    publicUrl: string;
    originalFileName: string;
    contentType: string;
    sizeBytes: number;
    width: number;
    height: number;
    kind: FileKind;
    createdAt: string;
}

// ── Jobs ───────────────────────────────────────
/** Inference speed / quality tradeoff. QUALITY is gated to the MAX plan. */
export type SpeedMode = "FAST" | "BALANCED" | "QUALITY";

/**
 * One finger stroke of the Smart Edit mask, in resolution-independent
 * coordinates: x/y normalized to [0,1] over the image, brush as a fraction
 * of image WIDTH. Rasterized server-side at the photo's original dimensions.
 */
export interface MaskStroke {
    brush: number;
    points: { x: number; y: number }[];
}

/**
 * Smart Edit mask semantics: CHANGE = painted area is repainted (rest
 * preserved); PROTECT = painted area is preserved (rest repainted — the
 * backend inverts the mask).
 */
/** REMOVE: app 2.4.1 — the painted object is taken out (backend 2026-10-12). */
export type MaskMode = "CHANGE" | "REMOVE" | "PROTECT";

export interface CreateJobRequest {
    inputFileId: string;
    roomTypeId: string;
    designStyleId: string;
    designMode: DesignMode;
    preserveLayout?: boolean;
    prompt?: string;
    negativePrompt?: string;
    colorPalette?: string;
    numOutputs?: number;
    aspectRatio?: string;
    seed?: number;
    strength?: number;
    guidanceScale?: number;
    targetWidth?: number;
    targetHeight?: number;
    qualityTier?: QualityTier;
    speedMode?: SpeedMode;
    referenceFileId?: string;
    maskFileId?: string;
    /**
     * IO-2 (V58) — "+" tile additions. STYLE extras: Style Transfer only.
     * OBJECT insertions: free-form REDESIGN/OUTDOOR/EMPTY_ROOM (preserve
     * layout off). Max 3 total; each bills +1 credit on the backend.
     */
    extraReferences?: ExtraReferenceInput[];
    /** 4.5.0: a code from GET /api/catalog/picture-options; absent = the server's own model. */
    imageModel?: string;
    /** 4.5.0: "2K" or "4K", from the same list; absent = what a build without the switch gets. */
    resolution?: string;
}

export type ExtraReferenceRole = "STYLE" | "OBJECT";

/**
 * V177 — a reference comes from exactly one source: a photo the user uploaded
 * (fileId) or a catalogue piece (catalogItemId). The backend rejects both or
 * neither, so the union is enforced on the wire, not just here.
 */
export type ExtraReferenceInput = {
    role: ExtraReferenceRole;
    fileId?: string;
    catalogItemId?: string;
    /** Normalised 0-1 box on the room photo; omitted means "you decide". */
    placement?: { x: number; y: number; w: number; h: number };
};

/** Body for POST /api/furniture/items (V178). */
export interface SaveFurnitureInput {
    fileId: string;
    name: string;
    category: string;
    material?: string;
    colourName?: string;
    widthCm?: number;
    depthCm?: number;
    heightCm?: number;
}

/** One pickable piece from GET /api/furniture. */
export interface FurnitureItem {
    id: string;
    code: string;
    category: string;
    name: string;
    imageUrl: string;
    material?: string | null;
    colourName?: string | null;
    colourHex?: string | null;
    widthCm?: number | null;
    depthCm?: number | null;
    heightCm?: number | null;
    /** true when this is the user's own saved piece rather than a curated one. */
    mine: boolean;
}

export interface JobOutputResponse {
    id: string;
    ordinal: number;
    url: string;
    file?: FileResponse;
    /** The picture's own file: what "Start from this design" and Magic Edit on it send as the photo. */
    fileId?: string | null;
    storageStatus: StorageStatus;
    width: number;
    height: number;
    mimeType: string;
    fileSize: number;
    seed: number;
    generationTimeMs: number;
    /**
     * 4.0.0 — `url` carries a watermark. Optional: a server older than 4.0.0
     * omits both flags, and missing means "unknown", never "clean" — the
     * caller falls back to useEffectiveWatermark().
     */
    watermarked?: boolean;
    /** 4.0.0 — a clean copy exists and a purchase would reveal it. */
    cleanAvailable?: boolean;
}

export interface JobResponse {
    id: string;
    status: JobStatus;
    featureCode: string;
    /**
     * INTERIOR_DESIGN / UPSCALE / EXPAND / BACKGROUND_REMOVAL / VIDEO (V183).
     * A clip's outputs carry mimeType "video/mp4", but only once they exist;
     * this says what the job is while it is still rendering.
     */
    jobType?: string;
    prompt: string;
    createdAt: string;
    submittedAt: string;
    finishedAt: string;
    errorCode: string;
    errorMessage: string;
    creditsConsumed: number;
    roomTypeName: string;
    designStyleName: string;
    designMode: DesignMode;
    qualityTier: QualityTier;
    strength: number;
    guidanceScale: number;
    parentJobId: string;
    /**
     * The latest room video made from this job that is live or finished
     * (V183); absent when there is none, or the only one failed. The result
     * screen reads it to offer "watch" instead of "make", so a second tap on
     * a finished render is never a second charge.
     */
    videoJobId?: string | null;
    videoStatus?: JobStatus | null;
    inputFile: FileResponse;
    outputs: JobOutputResponse[];
}

// ── Rooms, "My Home" (4.0.0) ───────────────────
/** One design in a friends' vote, with its count. */
export interface ShareOption {
    outputId: string;
    /** The design style's English name, or "Option N". */
    label: string;
    votes: number;
}

/** The open share of a room — one at a time; a new one replaces it. */
export interface ShareSummary {
    token: string;
    /** https://roomframeai.com/s/{token} — what goes into the share sheet. */
    url: string;
    createdAt: string;
    totalVotes: number;
    options: ShareOption[];
}

export type ShopCategory =
    | "SOFA" | "CHAIR" | "TABLE" | "BED" | "LAMP" | "RUG"
    | "PLANT" | "STORAGE" | "DECOR" | "CURTAIN" | "ART" | "OTHER";

/**
 * One piece of a design's furniture list, as a search for something like it.
 * Not a product: `searchUrl` is a search the server builds from `label`.
 */
export interface ShopItem {
    /** Set once the item is saved to the room's list; the id DELETE takes. */
    id: string | null;
    /** A short product-like phrase, in English. */
    label: string;
    category: ShopCategory | null;
    searchUrl: string;
    saved: boolean;
    jobId: string | null;
    /** 4.1.0: a small catalogue picture that resembles the piece; absent on older servers and when nothing fits. */
    imageUrl?: string | null;
}

/** A room = one input photo of one user. */
export interface RoomSummary {
    id: string;
    inputFileId: string;
    /** The user's own name for it; null until they give one. */
    name: string | null;
    roomTypeName: string | null;
    designCount: number;
    /** Presigned (1 h), like an output's `url` — no auth header. */
    coverUrl: string | null;
    beforeUrl: string;
    lastActivityAt: string;
    savedItemCount: number;
    share: ShareSummary | null;
}

export interface RoomDetail extends RoomSummary {
    /** COMPLETED root designs of this photo, newest first; not paged. */
    designs: JobResponse[];
    shopList: ShopItem[];
}

// ── Plans ──────────────────────────────────────
export interface PlanFeatureResponse {
    id: string;
    featureCode: string;
    featureName: string;
    enabled: boolean;
    limitsJson: string;
    /**
     * ai_features.credits_per_use — what the backend charges when
     * plan_credit_rules has no matching row. In production that is every
     * row: the table is empty, so this IS the price.
     */
    creditsPerUse?: number;
}

export interface PlanCreditRuleResponse {
    id: string;
    featureCode: string;
    qualityTier: string;
    numOutputs: number;
    creditCost: number;
    description: string;
}

/**
 * Plan-wide permission bits read from backend `plans.permissions_json`.
 * Boolean keys are populated explicitly per plan; any missing key should be
 * treated by the client as `false` (deny-by-default).
 */
export interface PlanPermissions {
    allow_strength?: boolean;
    allow_seed?: boolean;
    allow_negative_prompt?: boolean;
    allow_custom_prompt?: boolean;
    allow_commercial_spaces?: boolean;
    allow_reference_image?: boolean;
    allow_mask_editing?: boolean;
    // Forward-compat: unknown keys the backend may add later
    [key: string]: boolean | undefined;
}

export interface PlanResponse {
    id: string;
    code: string;
    name: string;
    description: string;
    billingPeriod: string;
    priceCents: number;
    currency: string;
    monthlyCredits: number;
    queuePriority: number;
    watermark: boolean;
    modelTier: string;
    sortOrder: number;
    permissions?: PlanPermissions;
    features: PlanFeatureResponse[];
    creditRules: PlanCreditRuleResponse[];
    /** Bonus % on every credit-pack purchase for this plan. 0 = no bonus. */
    creditPackBonusPct: number;
    /**
     * Apple App Store Connect product ID for this auto-renewable subscription
     * (e.g. `com.roomframeai.subscription.basic`). Null on FREE plan and any
     * tier not yet wired into App Store Connect. Mobile uses this to look up
     * the StoreKit/RevenueCat product before initiating purchase. Backend
     * source of truth: `plans.apple_product_id` column (V19).
     */
    appleProductId?: string | null;
    /** Credits a free trial of this plan starts with (4.3.0); 0 or absent = no trial allowance. */
    trialCredits?: number;
    /** The same allowance in designs (trialCredits / the price of a design). */
    trialDesigns?: number;
    /** Google Play product ID — populated when Android billing is wired up. */
    googleProductId?: string | null;
    /** Stripe price ID — populated when web billing is added. */
    stripePriceId?: string | null;
}

// ── Subscriptions ──────────────────────────────
export interface SubscriptionResponse {
    id: string;
    planCode: string;
    planName: string;
    status: string;
    monthlyCredits: number;
    modelTier: string;
    queuePriority: number;
    watermark: boolean;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    createdAt: string;
    /** Apple-deferred plan change target — null/absent when none pending. */
    scheduledPlanCode?: string | null;
    /** Apple free-trial end (V72); null when converted or never a trial. */
    trialEndsAt?: string | null;
    /**
     * 4.3.0: the subscription is inside its Apple free trial right now (server-evaluated). Absent on
     * an older server — read as "not in a trial" unless trialEndsAt is still ahead.
     */
    inTrial?: boolean | null;
    /** How many designs the trial allowance covers (2). Absent on an older server. */
    trialDesigns?: number | null;
    /** Server truth: this org has at least one COMPLETED render (2026-09-07). */
    hasGenerated?: boolean | null;
    /** ISO instant when the scheduled change takes effect. */
    scheduledChangeAt?: string | null;
}

// ── Credits ────────────────────────────────────
export interface CreditBalanceResponse {
    walletId: string;
    balance: number;
    currency: string;
    monthlyLimit: number;
    planCode: string;
    planName: string;
    /**
     * V20 / Pricing Strategy V2 — welcome bonus expiry (signup +7 days).
     * ISO-8601 string. Non-null + future = trial active (banner + countdown
     * shown). See {@link welcomeBonusActive} for the server-evaluated flag.
     */
    welcomeBonusExpiresAt?: string | null;
    /** Server-evaluated flag — true while trial expiry is in the future. */
    welcomeBonusActive?: boolean;
    /**
     * When the next FREE credit lands (ISO-8601, backend FreeCreditClock; weekly
     * since 2026-11-23). Null when not on the FREE drip, already at the ceiling,
     * or claimable now. Older servers omit it.
     */
    nextFreeCreditAt?: string | null;
    /** The most the FREE bucket holds (app.daily-drip.ceiling). Older servers omit it. */
    freeCreditCeiling?: number;
    /**
     * Whether a spent FREE credit ever comes back (app.daily-drip.recurring). False since
     * 2026-12-10: one free credit, once. Older servers omit it (they still refill weekly).
     */
    freeCreditRecurring?: boolean;
    /** One design's price for a paying account (V212: 5). Absent on older servers. */
    designCredits?: number;
    /** A new account's one free design is still unspent (server, 22 Dec 2026). */
    firstDesignFree?: boolean;
    /** 4.3.0 trial state, should the server send it with the balance too (see SubscriptionResponse). */
    inTrial?: boolean | null;
    trialEndsAt?: string | null;
    trialDesigns?: number | null;
    /**
     * True when every design job bills a flat 1 credit for this account — the
     * FREE rate (JobServiceImpl.freeFlatRateApplies). Server-evaluated on
     * purpose: it depends on plan, trial state AND whether a bought pack is
     * still held, and a client that recomputed it would drift.
     */
    flatRateApplies?: boolean;
    /**
     * The plan whose credit rules price this account right now — not always
     * the plan it is on. A welcome-trial user and a FREE account still
     * holding a bought pack are both priced at the paid rate.
     */
    pricingPlanCode?: string;
    /**
     * The credit rules that price this account, already resolved server-side.
     *
     * Sent whole rather than as a plan code to look up: /api/plans is filtered
     * by X-App-Version, and the weekly storefront a 1.5.x client receives has
     * no plan called PRO — it has PRO_WEEKLY. The lookup missed and the app
     * displayed FREE's prices for an account the backend was billing at the
     * paid rate.
     */
    creditRules?: PlanCreditRuleResponse[];
}

// ── Pagination ─────────────────────────────────
export interface PageResponse<T> {
    content: T[];
    totalElements: number;
    totalPages: number;
    size: number;
    number: number;
    first: boolean;
    last: boolean;
}

// ── Shared ─────────────────────────────────────
export interface MessageResponse {
    message: string;
}

// ── Credit Packs (one-time consumable IAP) ─────
export interface CreditPackResponse {
    id: string;
    code: string;
    name: string;
    description: string | null;
    credits: number;
    bonusCredits: number;
    totalCredits: number;
    priceCents: number;
    currency: string;
    appleProductId: string | null;
    googleProductId: string | null;
    badgeLabel: string | null;
    sortOrder: number;
}

export interface PurchaseCreditPackRequest {
    packCode: string;
    provider: "REVENUECAT" | "DUMMY";
    transactionId: string;
    productId?: string;
    receiptData?: string;
}

export interface CreditPackPurchaseResponse {
    id: string;
    packCode: string;
    creditsGranted: number;
    newBalance: number;
    provider: string;
    providerTransactionId: string;
    status: "PENDING" | "COMPLETED" | "REFUNDED" | "FAILED";
    purchasedAt: string | null;
}

// ── Credit Ledger ──────────────────────────────
/** Mirrors com.frame.backend.roomframe.common.enums.LedgerType. */
export type LedgerType =
    | "RESERVE"
    | "CONSUME"
    | "RELEASE"
    | "TOPUP"
    | "ADJUSTMENT"
    | "REFUND"
    | "PROMO"
    | "MONTHLY_RESET"
    | "WELCOME_BONUS"
    | "DAILY_DRIP"
    | "WEEKLY_BONUS"
    | "TRIAL_EXPIRY"
    | "WEEKLY_RENEWAL";

export interface CreditLedgerEntry {
    id: string;
    type: LedgerType;
    amount: number;
    /**
     * Raw server-side audit string — English prose carrying a job UUID
     * ("Credits reserved for job 7a556623-c9…"). It is admin tooling
     * output, NOT display copy; billing history renders `description`.
     */
    reason: string;
    /**
     * Pipe-delimited i18n key the server builds for us (B-06):
     * {@code "ledger.reserve_interior_redesign|Living Room|6"}. Parsed by
     * {@code utils/ledger.ts}. Null on very old rows written before the
     * builder existed — the parser falls back to the ledger type.
     */
    description: string | null;
    jobId: string | null;
    createdAt: string;
}

// ── Promo ──────────────────────────────────────
export type DiscountType = "FIXED_AMOUNT" | "PERCENTAGE";

export interface PromoRedemptionResponse {
    redemptionId: string;
    campaignName: string;
    discountType: DiscountType;
    discountValue: number;
    creditsAwarded: number;
    message: string;
}

// ── Gallery ────────────────────────────────────
export interface GalleryItem {
    id: string;
    title: string;
    description: string | null;
    imageUrl: string;
    roomTypeCode: string | null;
    designStyleCode: string | null;
    featured: boolean;
    createdAt: string;
}

// ── Notification Preferences ───────────────────
// V20 / Pricing Strategy V2 — replaces the legacy 5-flag shape
// (push/email/renderComplete/promotions/weeklySummary). Backend ALTERed
// the table to add the granular 5-category matrix; legacy columns
// dropped. CRITICAL is implicit always-on, not a flag here.
export interface NotificationPreferences {
    userId: string;
    transactional: boolean;
    engagement: boolean;
    engagementVariations: boolean;
    marketing: boolean;
    marketingOffers: boolean;
    reengagement: boolean;
    timezone: string;
    apnsTokenRegistered: boolean;
}

// ── Request Shapes ─────────────────────────────
export interface ForgotPasswordRequest {
    email: string;
}

export interface ResetPasswordRequest {
    token: string;
    newPassword: string;
}

export interface UpdateProfileRequest {
    displayName?: string;
    email?: string;
}

export interface RedeemPromoRequest {
    code: string;
}

export interface UpdateNotificationPreferencesRequest {
    transactional?: boolean;
    engagement?: boolean;
    engagementVariations?: boolean;
    marketing?: boolean;
    marketingOffers?: boolean;
    reengagement?: boolean;
    timezone?: string;
}
