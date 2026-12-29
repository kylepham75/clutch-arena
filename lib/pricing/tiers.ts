export type UserTier = "contender" | "cram_pass" | "pro_monthly" | "pro" | "tutor";

export type TierKey = UserTier;

export type PlanId = TierKey | "cram_squad_3" | "pro_semester" | "tutor_guild";

export type BillingCycle = "free" | "one_time" | "monthly" | "semester";

export type BillingRegion = "VN" | "ROW";

export interface RegionalPrice {
  amount: number;
  currency: "VND" | "USD";
  formatted: string;
}

export interface RollingQuotaConfig {
  primaryWindowHours: number;
  primaryBudgetUsd: number | { VN: number; ROW: number };
  guardWindowHours: number;
  guardBudgetUsd: number | { VN: number; ROW: number };
  /** True for finite-cycle paid passes bounded by cycle COGS ceiling; false for renewable rolling free tier unless overridden by sandbox cap. */
  cycleCeilingApplies: boolean;
}

export interface TierLimits {
  tier: TierKey;
  maxFilesPerUpload: number;
  maxQuestionsPerRun: number;
  canUseConceptRemix: boolean;
  canDebriefWithCoach: boolean;
  canExportCheatSheet: boolean;
  canHostArenaRemix: boolean;
  maxArenaPlayers: number;
  hasCohortAnalytics: boolean;
  canUseClutchNotes: boolean;
  canCustomWatermarkPdf?: boolean;
  // Rolling Antigravity-style % quota & anti-abuse protection
  freeRegenerationsPerDeck: number;
  cogsCeilingUsd: number | { VN: number; ROW: number };
  rollingQuota: RollingQuotaConfig;
  verifiedPoolSize: number;
  servedSubsetSize: number;
}

export type RegionalCogsCeiling = { VN: number; ROW: number };

function createRegionalCeiling(vn: number, row: number): number & RegionalCogsCeiling {
  const boxed = new Number(vn);
  Object.assign(boxed, { VN: vn, ROW: row });
  return boxed as unknown as number & RegionalCogsCeiling;
}

export function resolveRegionalCeiling(
  ceilingUsd: number | RegionalCogsCeiling | (number & RegionalCogsCeiling),
  region: BillingRegion = "VN",
): number {
  if (
    ceilingUsd !== null &&
    typeof ceilingUsd === "object" &&
    ("VN" in ceilingUsd || "ROW" in ceilingUsd)
  ) {
    const regional = ceilingUsd as RegionalCogsCeiling;
    return Number(region === "ROW" ? (regional.ROW ?? regional.VN) : (regional.VN ?? regional.ROW));
  }
  return Number(ceilingUsd);
}

export function getRegionalCogsCeiling(
  tierOrCeiling: TierKey | number | RegionalCogsCeiling | (number & RegionalCogsCeiling),
  region: BillingRegion = "VN",
): number {
  if (typeof tierOrCeiling === "string" && tierOrCeiling in TIER_LIMITS) {
    return region === "ROW"
      ? TIER_LIMITS[tierOrCeiling as TierKey].cogsCeilingUsd.ROW
      : TIER_LIMITS[tierOrCeiling as TierKey].cogsCeilingUsd.VN;
  }
  return resolveRegionalCeiling(
    tierOrCeiling as number | RegionalCogsCeiling | (number & RegionalCogsCeiling),
    region,
  );
}

export function getRegionalWindowBudget(
  tier: TierKey,
  region: BillingRegion = "VN",
): number {
  const cfg = TIER_LIMITS[tier]?.rollingQuota ?? TIER_LIMITS.contender.rollingQuota;
  return resolveRegionalCeiling(cfg.primaryBudgetUsd, region);
}

export function getRegionalGuardBudget(
  tier: TierKey,
  region: BillingRegion = "VN",
): number {
  const cfg = TIER_LIMITS[tier]?.rollingQuota ?? TIER_LIMITS.contender.rollingQuota;
  return resolveRegionalCeiling(cfg.guardBudgetUsd, region);
}

export const TIER_LIMITS: Record<
  TierKey,
  TierLimits & {
    cogsCeilingUsd: number & RegionalCogsCeiling;
    rollingQuota: RollingQuotaConfig & {
      primaryBudgetUsd: number & RegionalCogsCeiling;
      guardBudgetUsd: number & RegionalCogsCeiling;
    };
  }
> = {
  contender: {
    tier: "contender",
    maxFilesPerUpload: 1,
    maxQuestionsPerRun: 15,
    canUseConceptRemix: false,
    canDebriefWithCoach: true,
    canExportCheatSheet: false,
    canHostArenaRemix: false,
    maxArenaPlayers: 8,
    hasCohortAnalytics: false,
    canUseClutchNotes: true,
    canCustomWatermarkPdf: false,
    freeRegenerationsPerDeck: 1,
    cogsCeilingUsd: createRegionalCeiling(0.08, 0.08),
    rollingQuota: {
      primaryWindowHours: 72,
      primaryBudgetUsd: createRegionalCeiling(0.08, 0.08),
      guardWindowHours: 720,
      guardBudgetUsd: createRegionalCeiling(0.32, 0.32),
      cycleCeilingApplies: false,
    },
    verifiedPoolSize: 15,
    servedSubsetSize: 15,
  },
  cram_pass: {
    tier: "cram_pass",
    maxFilesPerUpload: 12,
    maxQuestionsPerRun: 30,
    canUseConceptRemix: true,
    canDebriefWithCoach: true,
    canExportCheatSheet: true,
    canHostArenaRemix: true,
    maxArenaPlayers: 15,
    hasCohortAnalytics: false,
    canUseClutchNotes: true,
    canCustomWatermarkPdf: false,
    freeRegenerationsPerDeck: 3,
    cogsCeilingUsd: createRegionalCeiling(0.50, 0.85),
    rollingQuota: {
      primaryWindowHours: 24,
      primaryBudgetUsd: createRegionalCeiling(0.25, 0.35),
      guardWindowHours: 168,
      guardBudgetUsd: createRegionalCeiling(0.50, 0.85),
      cycleCeilingApplies: true,
    },
    verifiedPoolSize: 35,
    servedSubsetSize: 30,
  },
  pro_monthly: {
    tier: "pro_monthly",
    maxFilesPerUpload: 12,
    maxQuestionsPerRun: 30,
    canUseConceptRemix: true,
    canDebriefWithCoach: true,
    canExportCheatSheet: true,
    canHostArenaRemix: true,
    maxArenaPlayers: 15,
    hasCohortAnalytics: false,
    canUseClutchNotes: true,
    canCustomWatermarkPdf: false,
    freeRegenerationsPerDeck: 5,
    cogsCeilingUsd: createRegionalCeiling(0.95, 1.50),
    rollingQuota: {
      primaryWindowHours: 24,
      primaryBudgetUsd: createRegionalCeiling(0.22, 0.28),
      guardWindowHours: 168,
      guardBudgetUsd: createRegionalCeiling(0.45, 0.55),
      cycleCeilingApplies: true,
    },
    verifiedPoolSize: 35,
    servedSubsetSize: 30,
  },
  pro: {
    tier: "pro",
    maxFilesPerUpload: 12,
    maxQuestionsPerRun: 30,
    canUseConceptRemix: true,
    canDebriefWithCoach: true,
    canExportCheatSheet: true,
    canHostArenaRemix: true,
    maxArenaPlayers: 15,
    hasCohortAnalytics: false,
    canUseClutchNotes: true,
    canCustomWatermarkPdf: false,
    freeRegenerationsPerDeck: 5,
    cogsCeilingUsd: createRegionalCeiling(1.90, 3.80),
    rollingQuota: {
      primaryWindowHours: 24,
      primaryBudgetUsd: createRegionalCeiling(0.28, 0.40),
      guardWindowHours: 168,
      guardBudgetUsd: createRegionalCeiling(0.55, 0.85),
      cycleCeilingApplies: true,
    },
    verifiedPoolSize: 35,
    servedSubsetSize: 30,
  },
  tutor: {
    tier: "tutor",
    maxFilesPerUpload: 12,
    maxQuestionsPerRun: 30,
    canUseConceptRemix: true,
    canDebriefWithCoach: true,
    canExportCheatSheet: true,
    canHostArenaRemix: true,
    maxArenaPlayers: 50,
    hasCohortAnalytics: true,
    canUseClutchNotes: true,
    canCustomWatermarkPdf: true,
    freeRegenerationsPerDeck: 5,
    cogsCeilingUsd: createRegionalCeiling(4.00, 6.50),
    rollingQuota: {
      primaryWindowHours: 24,
      primaryBudgetUsd: createRegionalCeiling(0.80, 1.10),
      guardWindowHours: 168,
      guardBudgetUsd: createRegionalCeiling(1.60, 2.50),
      cycleCeilingApplies: true,
    },
    verifiedPoolSize: 35,
    servedSubsetSize: 30,
  },
};

export function getMaxArenaPlayersForTier(tier: UserTier | TierKey): number {
  return TIER_LIMITS[tier]?.maxArenaPlayers ?? 8;
}

export function canUseCustomWatermarkPdf(tier: UserTier | TierKey): boolean {
  return tier === "tutor";
}

export function formatQuotaPercentBadge(remainingPct: number, isVi: boolean = false): string {
  const clamped = Math.max(0, Math.min(100, Math.round(remainingPct)));
  return isVi ? `Còn ${clamped}% hạn mức AI` : `${clamped}% AI quota remaining`;
}

export function formatQuotaResetCountdown(
  resetsAt: string | null | undefined,
  isVi: boolean = false,
  nowMs?: number,
): string | null {
  if (!resetsAt) return null;
  const resetMs = new Date(resetsAt).getTime();
  if (isNaN(resetMs)) return null;

  const currentMs = typeof nowMs === "number" ? nowMs : Date.now();
  const diffMs = resetMs - currentMs;
  if (diffMs <= 0) {
    return isVi ? "Đang làm mới ngay" : "Resetting now";
  }

  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return isVi ? `Làm mới sau ${totalMinutes} phút` : `Resets in ${totalMinutes}m`;
  }

  const totalHours = Math.floor(diffMs / 3_600_000);
  const remMinutes = Math.ceil((diffMs % 3_600_000) / 60_000) % 60;
  if (totalHours < 24) {
    if (remMinutes > 0) {
      return isVi
        ? `Làm mới sau ${totalHours} giờ ${remMinutes} phút`
        : `Resets in ${totalHours}h ${remMinutes}m`;
    }
    return isVi ? `Làm mới sau ${totalHours} giờ` : `Resets in ${totalHours}h`;
  }

  const days = Math.floor(diffMs / 86_400_000);
  const remHours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  if (remHours > 0) {
    return isVi
      ? `Làm mới sau ${days} ngày ${remHours} giờ`
      : `Resets in ${days}d ${remHours}h`;
  }
  return isVi ? `Làm mới sau ${days} ngày` : `Resets in ${days}d`;
}

/* -------------------------------------------------------------------------- */
/*  COGS Degradation Ladder & Unit Economic Protection Engine                */
/* -------------------------------------------------------------------------- */

export type CogsDegradationMode = "full" | "gentle" | "hard" | "halted";

export interface CogsBudgetStatus {
  mode: CogsDegradationMode;
  spentUsd: number;
  reservedUsd: number;
  projectedUsd: number;
  ceilingUsd: number;
  utilizationRatio: number;
  targetQuestionCount: number;
  allowVisionOcr: boolean;
  allowBorderlineVision: boolean;
  allowCrossFamilyVerifier: boolean;
  useCheaperGeneratorSlug: boolean;
  conciseExplanations: boolean;
  serveCachedPoolsOnly: boolean;
  bannerNotice: string | null;
}

export function evaluateCogsDegradation(
  spentUsd: number,
  ceilingUsd: number | { VN: number; ROW: number },
  estimatedCallCostUsd = 0,
  reservedUsd = 0,
  billingRegion: BillingRegion = "VN",
): CogsBudgetStatus {
  const effectiveCeiling = resolveRegionalCeiling(ceilingUsd, billingRegion);
  const res = reservedUsd ?? 0;
  const est = estimatedCallCostUsd ?? 0;
  const projectedUsd = Number((spentUsd + res + est).toFixed(6));
  const utilizationRatio =
    effectiveCeiling > 0
      ? Number((projectedUsd / effectiveCeiling).toFixed(4))
      : projectedUsd > 0
        ? 1.01
        : 0;

  if (utilizationRatio > 1.0) {
    return {
      mode: "halted",
      spentUsd,
      reservedUsd: res,
      projectedUsd,
      ceilingUsd: effectiveCeiling,
      utilizationRatio,
      targetQuestionCount: 0,
      allowVisionOcr: false,
      allowBorderlineVision: false,
      allowCrossFamilyVerifier: false,
      useCheaperGeneratorSlug: true,
      conciseExplanations: true,
      serveCachedPoolsOnly: true,
      bannerNotice:
        "Subscription deck generation budget reached for this period. Cached class decks remain free and instantly accessible.",
    };
  }

  if (utilizationRatio > 0.9) {
    return {
      mode: "hard",
      spentUsd,
      reservedUsd: res,
      projectedUsd,
      ceilingUsd: effectiveCeiling,
      utilizationRatio,
      targetQuestionCount: 15,
      allowVisionOcr: false,
      allowBorderlineVision: false,
      allowCrossFamilyVerifier: false,
      useCheaperGeneratorSlug: true,
      conciseExplanations: true,
      serveCachedPoolsOnly: false,
      bannerNotice: null,
    };
  }

  if (utilizationRatio >= 0.7) {
    return {
      mode: "gentle",
      spentUsd,
      reservedUsd: res,
      projectedUsd,
      ceilingUsd: effectiveCeiling,
      utilizationRatio,
      targetQuestionCount: 20,
      allowVisionOcr: true,
      allowBorderlineVision: false,
      allowCrossFamilyVerifier: true,
      useCheaperGeneratorSlug: true,
      conciseExplanations: true,
      serveCachedPoolsOnly: false,
      bannerNotice: null,
    };
  }

  return {
    mode: "full",
    spentUsd,
    reservedUsd: res,
    projectedUsd,
    ceilingUsd: effectiveCeiling,
    utilizationRatio,
    targetQuestionCount: 25,
    allowVisionOcr: true,
    allowBorderlineVision: true,
    allowCrossFamilyVerifier: true,
    useCheaperGeneratorSlug: false,
    conciseExplanations: false,
    serveCachedPoolsOnly: false,
    bannerNotice: null,
  };
}

export interface PlanPricing {
  id: PlanId;
  cycle: BillingCycle;
  nameEn: string;
  nameVi: string;
  taglineEn: string;
  taglineVi: string;
  badgeEn?: string;
  badgeVi?: string;
  pricing: Record<BillingRegion, RegionalPrice>;
  priceVnd: number;
  priceVndFormatted: string;
  priceUsd: number;
  priceUsdFormatted: string;
  featuresEn: string[];
  featuresVi: string[];
  recommended?: boolean;
  comingSoon?: boolean;
}

export const PRICING_PLANS: PlanPricing[] = [
  {
    id: "contender",
    cycle: "free",
    nameEn: "Contender",
    nameVi: "Người Thách Đấu",
    taglineEn: "Zero-cost viral entry for solo recall & friendly lobbies",
    taglineVi: "Bắt đầu miễn phí cho ôn tập cá nhân & tham gia phòng đấu",
    pricing: {
      VN: { amount: 0, currency: "VND", formatted: "0đ" },
      ROW: { amount: 0, currency: "USD", formatted: "$0" },
    },
    priceVnd: 0,
    priceVndFormatted: "0đ",
    priceUsd: 0,
    priceUsdFormatted: "$0",
    featuresEn: [
      "Unified starter AI quota (resets automatically every 3 days; 0% on shared cache)",
      "Standard AI Decks (5, 10 or 15 questions/pack), concise 1-section Clutch Notes & AI Coach inside quota",
      "1 free regeneration per unlocked deck",
      "Cross-family blind AI verification ON",
      "Unlimited joining of friend /arena rooms (100% free)",
      "Basic document grounding & citations (no distractor rationale)",
    ],
    featuresVi: [
      "Hạn mức AI khởi đầu dùng chung (tự làm mới mỗi 3 ngày; 0% với kho đề chung)",
      "Bộ đề AI chuẩn (5, 10 hoặc 15 câu/bộ), tóm tắt Clutch Notes 1 phần & Gia sư AI trong hạn mức",
      "1 lần tạo lại miễn phí cho mỗi bộ đề đã mở",
      "Hệ thống kiểm định chéo AI độc lập bật 100%",
      "Tham gia phòng đấu /arena của bạn bè không giới hạn (100% miễn phí)",
      "Trích dẫn căn cứ gốc (không kèm giải thích bẫy đáp án nhiễu)",
    ],
  },
  {
    id: "cram_pass",
    cycle: "one_time",
    nameEn: "7-Day Cram Pass",
    nameVi: "Vé Ôn Thi Cấp Tốc (7 Ngày)",
    taglineEn: "No subscription. Instant unlock 48h before exams",
    taglineVi: "Thanh toán 1 lần, không gia hạn. Dành cho 48h nước rút trước kỳ thi",
    badgeEn: "48h Exam Sprint",
    badgeVi: "Nước rút 48h",
    recommended: false,
    pricing: {
      VN: { amount: 49_000, currency: "VND", formatted: "49.000đ" },
      ROW: { amount: 3.99, currency: "USD", formatted: "$3.99" },
    },
    priceVnd: 49_000,
    priceVndFormatted: "49.000đ",
    priceUsd: 3.99,
    priceUsdFormatted: "$3.99",
    featuresEn: [
      "7 days full Pro access (one-time purchase)",
      "High-capacity 24h rolling AI quota (resets daily) + Priority Sonnet & Eco mode (up to 30 questions/pack + 0% shared cache)",
      "Full distractor rationale ('why the others are wrong')",
      "Full, sectioned Clutch Notes synthesis + 1-Click PDF Cheat Sheet",
      "3 free regenerations per deck",
      "Cross-family blind AI verification ON",
      "Multi-document synthesis up to 12 files (15MB)",
      "Full AI Coach deep debriefs inside rolling quota",
    ],
    featuresVi: [
      "7 ngày toàn quyền Pro (mua 1 lần, không trừ tiền tự động)",
      "Hạn mức AI 24h dung lượng lớn (tự làm mới mỗi ngày) + Sonnet ưu tiên & chế độ tiết kiệm (tối đa 30 câu/bộ + 0% kho đề chung)",
      "Giải thích bẫy đáp án nhiễu ('vì sao các đáp án khác sai')",
      "Tạo Clutch Notes phân mục đầy đủ + xuất PDF Cheat Sheet 1 chạm",
      "3 lần tạo lại miễn phí cho mỗi bộ đề",
      "Hệ thống kiểm định chéo AI độc lập bật 100%",
      "Tổng hợp đa tài liệu cùng lúc (tối đa 12 tệp / 15MB)",
      "Gia sư AI phản hồi & phân tích sâu không giới hạn lượt trong hạn mức",
    ],
  },
  {
    id: "cram_squad_3",
    cycle: "one_time",
    nameEn: "7-Day Exam Squad (3-Pack)",
    nameVi: "Combo Nhóm Ôn Thi (3 Vé x 7 Ngày)",
    taglineEn: "Split with 2 study partners (~$3.00/student). Zero subscription",
    taglineVi: "Chia sẻ cùng 2 bạn học (~39.700đ/sinh viên). Không gia hạn tự động",
    badgeEn: "Squad 3-Pack",
    badgeVi: "Nhóm 3 Người",
    recommended: false,
    pricing: {
      VN: { amount: 119_000, currency: "VND", formatted: "119.000đ" },
      ROW: { amount: 8.99, currency: "USD", formatted: "$8.99" },
    },
    priceVnd: 119_000,
    priceVndFormatted: "119.000đ",
    priceUsd: 8.99,
    priceUsdFormatted: "$8.99",
    featuresEn: [
      "3 independent 7-day Cram Pass seats (one-time purchase, no auto-renew)",
      "High-capacity 24h rolling AI quota + shared course deck cache",
      "Full Concept Remix up to 30 questions/pack & distractor rationale",
      "Full Clutch Notes synthesis + 1-Click PDF Cheat Sheet",
      "3 free regenerations per deck & AI Coach deep debriefs",
      "Multi-document synthesis up to 12 files (15MB)",
    ],
    featuresVi: [
      "3 suất Vé Ôn Thi Cấp Tốc 7 ngày độc lập (mua 1 lần, không tự động gia hạn)",
      "Hạn mức AI 24h dung lượng lớn + dùng chung bộ nhớ đệm kho đề",
      "Biến thể Concept Remix tối đa 30 câu/bộ & giải thích bẫy đáp án",
      "Clutch Notes đầy đủ + xuất PDF Cheat Sheet 1 chạm",
      "3 lần tạo lại miễn phí cho mỗi bộ đề & Gia sư AI phân tích sâu",
      "Tổng hợp đa tài liệu cùng lúc (tối đa 12 tệp / 15MB)",
    ],
  },
  {
    id: "pro_monthly",
    cycle: "monthly",
    nameEn: "Clutch Pro (Monthly)",
    nameVi: "Đấu Sĩ Pro (Hàng Tháng)",
    taglineEn: "Flexible month-to-month access for active terms",
    taglineVi: "Đăng ký theo tháng linh hoạt cho kỳ học",
    pricing: {
      VN: { amount: 99_000, currency: "VND", formatted: "99.000đ/tháng" },
      ROW: { amount: 7.99, currency: "USD", formatted: "$7.99/mo" },
    },
    priceVnd: 99_000,
    priceVndFormatted: "99.000đ",
    priceUsd: 7.99,
    priceUsdFormatted: "$7.99",
    featuresEn: [
      "Full access for 1 month (auto-renews or cancel anytime)",
      "Sustained 24h daily & 7d weekly rolling AI quota + Priority Sonnet & Eco mode (up to 30 questions/pack + 0% shared cache)",
      "Full distractor rationale ('why the others are wrong')",
      "Full, sectioned Clutch Notes synthesis across Decks, Notes, OCR & Coach",
      "5 free regenerations per deck",
      "Cross-family blind AI verification ON",
      "Host Privileges: host 30Q remix rooms (friends play free!)",
      "Multi-document synthesis up to 12 files (25MB)",
      "1-Click PDF Cheat Sheet with verbatim citations",
    ],
    featuresVi: [
      "Toàn quyền truy cập trong 1 tháng",
      "Hạn mức AI xoay vòng 24h & 7 ngày ổn định + Sonnet ưu tiên & chế độ tiết kiệm (tối đa 30 câu/bộ + 0% kho đề chung)",
      "Giải thích bẫy đáp án nhiễu ('vì sao các đáp án khác sai')",
      "Tạo Clutch Notes đầy đủ, dùng chung linh hoạt cho Bộ đề, Ghi chú, OCR & Gia sư",
      "5 lần tạo lại miễn phí cho mỗi bộ đề",
      "Hệ thống kiểm định chéo AI độc lập bật 100%",
      "Đặc quyền Chủ phòng: mở phòng 30 câu Remix cho bạn bè chơi miễn phí",
      "Tổng hợp đa tài liệu cùng lúc lên đến 12 tệp (25MB)",
      "Xuất cẩm nang Cheat Sheet PDF kèm trích dẫn gốc",
    ],
  },
  {
    id: "pro",
    cycle: "semester",
    nameEn: "Clutch Pro (Semester)",
    nameVi: "Đấu Sĩ Pro (Học Kỳ)",
    taglineEn: "Continuous mastery with host privileges all semester",
    taglineVi: "Đặc quyền Chủ phòng & làm chủ toàn bộ học kỳ không gián đoạn",
    recommended: true,
    badgeEn: "Best Value (3x Cram Pass)",
    badgeVi: "Tiết kiệm nhất (Bằng 3 vé lẻ)",
    pricing: {
      VN: { amount: 149_000, currency: "VND", formatted: "149.000đ/kỳ" },
      ROW: { amount: 11.99, currency: "USD", formatted: "$11.99/sem" },
    },
    priceVnd: 149_000,
    priceVndFormatted: "149.000đ",
    priceUsd: 11.99,
    priceUsdFormatted: "$11.99",
    featuresEn: [
      "Full access for entire 4-month semester",
      "Extra-large 24h daily & 7d weekly rolling AI quota + Priority Sonnet & Eco mode (up to 30 questions/pack + 0% shared cache)",
      "Full distractor rationale ('why the others are wrong')",
      "Full, sectioned Clutch Notes synthesis across Decks, Notes, OCR & Coach",
      "5 free regenerations per deck",
      "Cross-family blind AI verification ON",
      "Host Privileges: host 30Q remix rooms (friends play free!)",
      "Multi-document synthesis up to 12 files (25MB)",
      "1-Click PDF Cheat Sheet with verbatim citations",
    ],
    featuresVi: [
      "Toàn quyền suốt 4 tháng học kỳ (tương đương 37.250đ/tháng)",
      "Hạn mức AI xoay vòng 24h & 7 ngày dung lượng lớn + Sonnet ưu tiên & chế độ tiết kiệm (tối đa 30 câu/bộ + 0% kho đề chung)",
      "Giải thích bẫy đáp án nhiễu ('vì sao các đáp án khác sai')",
      "Tạo Clutch Notes phân mục đầy đủ, dùng chung cho Bộ đề, Ghi chú, OCR & Gia sư",
      "5 lần tạo lại miễn phí cho mỗi bộ đề",
      "Hệ thống kiểm định chéo AI độc lập bật 100%",
      "Đặc quyền Chủ phòng: mở phòng 30 câu Remix cho bạn bè chơi miễn phí",
      "Tổng hợp đa tài liệu cùng lúc lên đến 12 tệp (25MB)",
      "Xuất cẩm nang Cheat Sheet PDF kèm trích dẫn gốc",
      "Đồng bộ đám mây trên mọi thiết bị qua Supabase",
    ],
  },
  {
    id: "tutor",
    cycle: "monthly",
    nameEn: "Tutor & Guild",
    nameVi: "Giảng Viên & Nhóm Học",
    taglineEn: "For university TAs, IELTS/SAT tutors & study guilds",
    taglineVi: "Dành cho trợ giảng đại học, gia sư IELTS/SAT & câu lạc bộ học tập",
    badgeEn: "For TAs & Study Guilds",
    badgeVi: "Dành cho Trợ Giảng & CLB",
    comingSoon: false,
    pricing: {
      VN: { amount: 349_000, currency: "VND", formatted: "349.000đ/tháng" },
      ROW: { amount: 19.99, currency: "USD", formatted: "$19.99/mo" },
    },
    priceVnd: 349_000,
    priceVndFormatted: "349.000đ",
    priceUsd: 19.99,
    priceUsdFormatted: "$19.99",
    featuresEn: [
      "Maximum 24h & 7d rolling AI quota across Decks, Notes, Vision OCR & Coach (0% on shared cache)",
      "Priority Sonnet 5.5 + automatic Eco fallback (up to 30 questions/pack & full sectioned Clutch Notes)",
      "50 player /arena lobbies for live classroom reviews",
      "Custom branded Base64 pack links (your name & logo)",
      "Cohort accuracy & missed-concept analytics",
      "Unlimited students join classroom rooms for $0",
      "Priority API queue for high-concurrency match starts",
    ],
    featuresVi: [
      "Hạn mức AI xoay vòng 24h & 7 ngày tối đa cho Bộ đề, Clutch Notes, Vision OCR & Gia sư (0% với kho đề chung)",
      "Sonnet 5.5 ưu tiên + tự động chuyển Eco khi gần cạn (tối đa 30 câu/bộ & Clutch Notes đầy đủ)",
      "Phòng đấu /arena lên đến 50 người cho lớp học trực tiếp",
      "Mã chia sẻ Base64 gắn thương hiệu & logo riêng của bạn",
      "Bảng phân tích độ chính xác & lỗ hổng kiến thức chung của lớp",
      "Học viên tham gia phòng học hoàn toàn miễn phí ($0)",
      "Ưu tiên hàng đợi máy chủ khi khởi tạo trận đấu đông người",
    ],
  },
];

/* -------------------------------------------------------------------------- */
/*  Referral & Earn-Your-Pass Store                                           */
/* -------------------------------------------------------------------------- */

export const REFERRAL_STORAGE_KEY = "clutch:referrals:v1";
export const USER_TIER_STORAGE_KEY = "clutch:user_tier:v1";
export const USER_TIER_EXPIRES_KEY = "clutch:user_tier_expires:v1";

export interface ReferralState {
  unlockedRemixRuns: number;
  friendsInvited: number;
  roomsHostedWith4Players: number;
  packsImportedByClassmates: number;
}

/**
 * Calculates default expiration ISO timestamp based on tier cycle.
 * - cram_pass: 7 days
 * - pro_monthly: 30 days (1 month)
 * - pro: 120 days (4-month semester)
 * - tutor: 30 days (1 month)
 * - contender: null (permanent free)
 */
export function calculateTierExpiration(tier: UserTier | PlanId | string): string | null {
  const now = Date.now();
  if (tier === "cram_pass" || tier === "cram_squad_3" || tier === "cram-squad-3") {
    return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (tier === "pro_monthly") {
    return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (tier === "pro" || tier === "pro_semester") {
    return new Date(now + 120 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (tier === "tutor" || tier === "tutor_guild") {
    return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  return null;
}

/**
 * Normalizes raw tier values from cloud profiles or external inputs to valid UserTier.
 */
export function normalizeTier(raw: unknown): UserTier {
  if (typeof raw !== "string") return "contender";
  const t = raw.toLowerCase().trim();
  if (
    t === "cram_pass" ||
    t === "crampass" ||
    t === "cram-pass" ||
    t === "cram_squad_3" ||
    t === "cram-squad-3"
  )
    return "cram_pass";
  if (t === "pro_monthly" || t === "pro-monthly" || t === "monthly") return "pro_monthly";
  if (t === "pro" || t === "pro_semester" || t === "pro-semester" || t === "semester") return "pro";
  if (t === "tutor" || t === "tutor_guild" || t === "tutor-guild") return "tutor";
  return "contender";
}

/**
 * Returns true if the tier corresponds to any active paid tier, false otherwise.
 * Normalizes trim and lowercase, recognizing all tier aliases (e.g. cram-pass, pro-monthly, tutor_guild).
 */
export function isPaidTier(tier: string | null | undefined): boolean {
  if (!tier || typeof tier !== "string") return false;
  const norm = normalizeTier(tier);
  return norm === "cram_pass" || norm === "pro_monthly" || norm === "pro" || norm === "tutor";
}

/**
 * Checks if a tier expiration timestamp has elapsed.
 */
export function isTierExpired(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false;
  const expMs = new Date(expiresAt).getTime();
  if (isNaN(expMs)) return false;
  return expMs <= Date.now();
}

export interface ProfileRecordLike {
  tier?: string | null;
  tier_expires_at?: string | null;
  updated_at?: string | null;
}

/**
 * Resolves active tier and expiration from a profiles or user_profiles database record.
 * Handles manual admin non-expiring grants (tier_expires_at === null).
 * Elapsed tier_expires_at returns null.
 */
export function resolveTierFromProfileRecord(
  record: ProfileRecordLike | null | undefined,
): { tier: UserTier; expiresAt: string | null } | null {
  if (!record?.tier) return null;

  const normTier = normalizeTier(record.tier);
  if (normTier === "contender") return null;

  if (!record.tier_expires_at) {
    return { tier: normTier, expiresAt: null };
  }

  const expMs = new Date(record.tier_expires_at).getTime();
  if (!isNaN(expMs) && expMs > Date.now()) {
    return { tier: normTier, expiresAt: record.tier_expires_at };
  }

  return null;
}

export function getStoredTierExpires(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(USER_TIER_EXPIRES_KEY);
  } catch {
    return null;
  }
}

export function getStoredUserTier(): UserTier {
  if (typeof window === "undefined") return "contender";
  try {
    const raw = localStorage.getItem(USER_TIER_STORAGE_KEY);
    const expiresRaw = localStorage.getItem(USER_TIER_EXPIRES_KEY);

    // If an expiration timestamp exists and has elapsed, revert to contender
    if (isTierExpired(expiresRaw)) {
      localStorage.setItem(USER_TIER_STORAGE_KEY, "contender");
      localStorage.removeItem(USER_TIER_EXPIRES_KEY);
      return "contender";
    }

    return normalizeTier(raw);
  } catch {
    // localStorage unavailable
  }
  return "contender";
}

export function setStoredUserTier(tier: UserTier, expiresAt?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const previousTier = localStorage.getItem(USER_TIER_STORAGE_KEY);
    const previousExpires = localStorage.getItem(USER_TIER_EXPIRES_KEY);

    // Never allow client-side code to overwrite an active unexpired paid tier with contender
    if (
      tier === "contender" &&
      previousTier &&
      normalizeTier(previousTier) !== "contender" &&
      previousExpires &&
      !isTierExpired(previousExpires)
    ) {
      return;
    }

    const calculatedExpires =
      expiresAt !== undefined ? expiresAt : calculateTierExpiration(tier);

    localStorage.setItem(USER_TIER_STORAGE_KEY, tier);
    if (calculatedExpires) {
      localStorage.setItem(USER_TIER_EXPIRES_KEY, calculatedExpires);
    } else {
      localStorage.removeItem(USER_TIER_EXPIRES_KEY);
    }

    window.dispatchEvent(
      new CustomEvent("clutch:tier_updated", {
        detail: { tier, expiresAt: calculatedExpires },
      }),
    );

    if (tier === "contender") {
      void syncUserTierToCloud("contender", null);
    }
  } catch {
    // ignore
  }
}

export function clearStoredUserTier(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(USER_TIER_STORAGE_KEY, "contender");
    localStorage.removeItem(USER_TIER_EXPIRES_KEY);
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
    localStorage.removeItem("clutch-solo-active-session-v1");
    window.dispatchEvent(
      new CustomEvent("clutch:tier_updated", {
        detail: { tier: "contender", expiresAt: null },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("clutch:referrals_updated", {
        detail: {
          unlockedRemixRuns: 0,
          friendsInvited: 0,
          roomsHostedWith4Players: 0,
          packsImportedByClassmates: 0,
        },
      }),
    );
  } catch {
    // ignore
  }
}

/**
 * Syncs downgrade-to-free state to Supabase when an entitlement expires.
 * Paid tier upgrades must only be written server-side via payment webhooks.
 */
export async function syncUserTierToCloud(
  tier: UserTier,
  expiresAt?: string | null,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  // Security guard: prevent client from writing paid tiers to Supabase
  if (tier !== "contender") return false;

  try {
    const { getSupabaseBrowserClient } = await import("@/lib/supabase/client");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return false;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    // Guard: Prevent downgrading if cloud profile currently has an active unexpired paid tier
    const { data: currentProfile } = await supabase
      .from("profiles")
      .select("tier, tier_expires_at, updated_at")
      .eq("id", user.id)
      .maybeSingle();

    if (resolveTierFromProfileRecord(currentProfile)) {
      // Cloud subscription is still active; block downgrade
      return false;
    }

    const now = new Date().toISOString();
    const payload = {
      id: user.id,
      email: user.email,
      tier,
      tier_expires_at: expiresAt ?? null,
      updated_at: now,
    };

    // Upsert into `profiles` table
    try {
      await supabase.from("profiles").upsert(payload);
    } catch {
      // profiles table might be pending migration
    }

    // Also update `user_profiles` for backwards compatibility
    try {
      await supabase.from("user_profiles").upsert(payload);
    } catch {
      // ignore
    }

    return true;
  } catch {
    return false;
  }
}

export const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "paid"]);
export const REVOKED_SUBSCRIPTION_STATUSES = new Set(["revoked", "refunded", "cancelled"]);
export const TERMINAL_SUBSCRIPTION_STATUSES = [
  "active",
  "paid",
  "revoked",
  "refunded",
  "cancelled",
] as const;

/**
 * Fetches the authoritative user tier & expiration timestamp from Supabase
 * (`user_subscriptions` and `profiles`) and overwrites any spoofed local state.
 */
export async function fetchCloudUserTier(): Promise<{
  tier: UserTier;
  expiresAt: string | null;
  isExpired: boolean;
}> {
  const defaultResult = {
    tier: "contender" as UserTier,
    expiresAt: null,
    isExpired: false,
  };

  if (typeof window === "undefined") return defaultResult;

  try {
    const { getSupabaseBrowserClient } = await import("@/lib/supabase/client");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return defaultResult;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      clearStoredUserTier();
      return defaultResult;
    }

    let cloudTier: string | null = null;
    let cloudExpiresAt: string | null = null;
    let hasAuthoritativeProfile = false;
    let isRevokedSubscription = false;
    let revokedAtMs: number | null = null;

    // 1. Check latest terminal `user_subscriptions` row (strictly ignore pending/unpaid/expired rows
    // so opening checkout never grants paid access or shadows an active subscription/revocation).
    const baseSubQuery = supabase
      .from("user_subscriptions")
      .select("tier, expires_at, status, created_at, updated_at")
      .eq("user_id", user.id);
    const filteredSubQuery =
      typeof (baseSubQuery as { in?: unknown }).in === "function"
        ? (baseSubQuery as typeof baseSubQuery & {
            in: (col: string, vals: readonly string[]) => typeof baseSubQuery;
          }).in("status", TERMINAL_SUBSCRIPTION_STATUSES)
        : baseSubQuery;
    const { data: subData, error: subErr } = await filteredSubQuery
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!subErr && subData) {
      const subStatus =
        typeof subData.status === "string"
          ? subData.status.toLowerCase().trim()
          : "";
      if (REVOKED_SUBSCRIPTION_STATUSES.has(subStatus)) {
        isRevokedSubscription = true;
        const revIso =
          (subData as { updated_at?: string; created_at?: string }).updated_at ||
          (subData as { created_at?: string }).created_at;
        const parsedRev = revIso ? Date.parse(revIso) : NaN;
        if (Number.isFinite(parsedRev)) {
          revokedAtMs = parsedRev;
        }
      } else if (ACTIVE_SUBSCRIPTION_STATUSES.has(subStatus) && subData.tier) {
        const isSubExpired = isTierExpired(subData.expires_at);
        if (!isSubExpired) {
          cloudTier = subData.tier;
          cloudExpiresAt = subData.expires_at;
        }
      }
      // Non-terminal statuses (e.g. "pending", "failed", "expired", "incomplete") are ignored.
    }

    if (!cloudTier) {
      // 2. Fallback to `profiles` table
      const { data: profileData, error: profileErr } = await supabase
        .from("profiles")
        .select("tier, tier_expires_at, updated_at")
        .eq("id", user.id)
        .maybeSingle();

      if (profileErr && (profileErr as { code?: string }).code !== "PGRST116") {
        hasAuthoritativeProfile = true;
      } else if (!profileErr && profileData) {
        hasAuthoritativeProfile = true;
        const profileUpdatedMs = profileData.updated_at
          ? Date.parse(profileData.updated_at)
          : NaN;
        const allowProfileAfterRevocation =
          !isRevokedSubscription ||
          (revokedAtMs !== null &&
            Number.isFinite(profileUpdatedMs) &&
            profileUpdatedMs > revokedAtMs);
        if (allowProfileAfterRevocation) {
          const resolved = resolveTierFromProfileRecord(profileData);
          if (resolved) {
            cloudTier = resolved.tier;
            cloudExpiresAt = resolved.expiresAt;
          }
        }
      }
    }

    if (!cloudTier && !hasAuthoritativeProfile && !isRevokedSubscription) {
      // 3. Fallback to `user_profiles` table
      const { data: userProfileData, error: userProfileErr } = await supabase
        .from("user_profiles")
        .select("tier, tier_expires_at, updated_at")
        .eq("id", user.id)
        .maybeSingle();

      if (!userProfileErr && userProfileData) {
        const resolved = resolveTierFromProfileRecord(userProfileData);
        if (resolved) {
          cloudTier = resolved.tier;
          cloudExpiresAt = resolved.expiresAt;
        }
      }
    }

    if (!cloudTier) {
      clearStoredUserTier();
      return defaultResult;
    }

    const normalizedTier = normalizeTier(cloudTier);

    // Check if the cloud subscription has expired
    if (isTierExpired(cloudExpiresAt)) {
      // Expired! Downgrade local and cloud state to contender
      setStoredUserTier("contender", null);
      void syncUserTierToCloud("contender", null);
      return { tier: "contender", expiresAt: null, isExpired: true };
    }

    // Update local storage with cloud source of truth
    if (normalizedTier !== getStoredUserTier() || cloudExpiresAt !== getStoredTierExpires()) {
      localStorage.setItem(USER_TIER_STORAGE_KEY, normalizedTier);
      if (cloudExpiresAt) {
        localStorage.setItem(USER_TIER_EXPIRES_KEY, cloudExpiresAt);
      } else {
        localStorage.removeItem(USER_TIER_EXPIRES_KEY);
      }
      window.dispatchEvent(
        new CustomEvent("clutch:tier_updated", {
          detail: { tier: normalizedTier, expiresAt: cloudExpiresAt },
        }),
      );
    }

    return {
      tier: normalizedTier,
      expiresAt: cloudExpiresAt,
      isExpired: false,
    };
  } catch {
    return defaultResult;
  }
}

export const syncUserTierWithCloud = fetchCloudUserTier;

export function getStoredReferralState(): ReferralState {
  const defaultState: ReferralState = {
    unlockedRemixRuns: 0,
    friendsInvited: 0,
    roomsHostedWith4Players: 0,
    packsImportedByClassmates: 0,
  };
  if (typeof window === "undefined") return defaultState;
  try {
    const raw = localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (raw) {
      return { ...defaultState, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return defaultState;
}

export function saveStoredReferralState(state: ReferralState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent("clutch:referrals_updated", { detail: state }));
  } catch {
    // ignore
  }
}

/**
 * Consumes one unlocked Concept Remix run if available.
 * Returns true if a run was consumed, false otherwise.
 */
export function consumeUnlockedRemixRun(): boolean {
  const current = getStoredReferralState();
  if (current.unlockedRemixRuns > 0) {
    saveStoredReferralState({
      ...current,
      unlockedRemixRuns: current.unlockedRemixRuns - 1,
    });
    return true;
  }
  return false;
}

/**
 * Awards 3 free Concept Remix runs when a referral condition is met
 * (e.g., hosting a 4-player game or getting 3 friends to import a pack).
 */
export function awardReferralPass(reason: "arena_4_player" | "pack_imports_3"): void {
  const current = getStoredReferralState();
  const next: ReferralState = {
    ...current,
    unlockedRemixRuns: current.unlockedRemixRuns + 3,
    ...(reason === "arena_4_player"
      ? { roomsHostedWith4Players: current.roomsHostedWith4Players + 1 }
      : { packsImportedByClassmates: current.packsImportedByClassmates + 3 }),
  };
  saveStoredReferralState(next);
}
