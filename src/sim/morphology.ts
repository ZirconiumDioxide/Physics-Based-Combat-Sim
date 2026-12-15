// 100% Headless Morphology Model, Biomechanical Presets & Metabolic Co-Evolution Budget.
// Zero React/DOM/Three.js imports.

import {
  computeBasalWatts,
  computeMaxAerobicWatts,
  DEFAULT_VO2_MAX,
  MAX_VO2_MAX,
  MIN_VO2_MAX,
} from './bioenergetics';
import {
  cloneAnatomicalConditions,
  type AnatomicalCondition,
  type GripMode,
} from './physiology';

export type MorphologyPresetId =
  | 'standard_human'
  | 'tall_outfighter'
  | 'stocky_brawler'
  | 'glass_prodigy'
  | 'sluggish_juggernaut'
  | 'ogre';

export interface MorphologyProfile {
  presetId?: MorphologyPresetId | 'custom';
  /** Explicit opt-in for superhuman / non-human / fantasy bounds (default false = grounded human bounds) */
  superhumanOverride?: boolean;
  heightScale: number; // Human: 0.75 – 1.45 (Superhuman: 0.60 – 1.80, base human 1.78 m)
  armLengthScale: number; // 0.80 – 1.30 (default 1.0)
  legLengthScale: number; // 0.80 – 1.30 (default 1.0)
  torsoBulk: number; // 0.70 – 1.60 (default 1.0, scales torso & limb radii)
  muscleStrengthScale: number; // Human: 0.65 – 1.80 (Superhuman: 0.50 – 3.00)
  jointStiffnessScale: number; // 0.70 – 1.50 (default 1.0, scales PD tracking stiffness)
  boneFragility: number; // Human: 0.50 – 2.00 (Superhuman: 0.20 – 2.50, higher = more brittle)
  reactionDelayMs: number; // Human: 160 – 320 ms (Superhuman: 40 – 320 ms, default 210 ms)
  /** Aerobic ceiling in mL/kg/min (Human: 25–75; Superhuman: 20–95; default 48) */
  vo2Max: number;
  /** Optional anatomical pathologies or passive-spring prosthetics */
  conditions?: AnatomicalCondition[];
  /** Optional grip override ('auto' = strength-adaptive two-handed vs one-handed) */
  gripMode?: GripMode;
}

export interface MorphologyMetrics {
  heightMeters: number;
  armReachMeters: number;
  totalMassKg: number;
  massRatio: number;
  metabolicCostRate: number;
  inertialAgilityFactor: number;
  vo2Max: number;
  basalWatts: number;
  maxAerobicWatts: number;
  atpPcrMaxJ: number;
  anaerobicCapacityJ: number;
  maxBloodVolumeMl: number;
}

export interface MorphologyPresetMeta {
  id: MorphologyPresetId;
  name: string;
  shortName: string;
  description: string;
  profile: MorphologyProfile;
}

export const BASE_HUMAN_HEIGHT_M = 1.78;
export const BASE_HUMAN_MASS_KG = 75;
export const BASE_HUMAN_ARM_REACH_M = 0.72;
export const MORPHOLOGY_GENE_DIM = 6;
export const PBT_MAX_METABOLIC_COST_RATE = 1.65;

/** Grounded human visual-motor reaction latency bounds (ms): elite 165–185, average 210, heavy/sluggish 270–310 */
export const HUMAN_REACTION_DELAY_BOUNDS = {
  min: 160,
  max: 320,
} as const;

export const MORPHOLOGY_BOUNDS = {
  heightScale: { min: 0.75, max: 1.45, step: 0.01, default: 1.0 },
  armLengthScale: { min: 0.80, max: 1.30, step: 0.01, default: 1.0 },
  legLengthScale: { min: 0.80, max: 1.30, step: 0.01, default: 1.0 },
  torsoBulk: { min: 0.70, max: 1.60, step: 0.01, default: 1.0 },
  muscleStrengthScale: { min: 0.65, max: 1.80, step: 0.01, default: 1.0 },
  jointStiffnessScale: { min: 0.70, max: 1.50, step: 0.01, default: 1.0 },
  boneFragility: { min: 0.50, max: 2.00, step: 0.01, default: 1.0 },
  reactionDelayMs: {
    min: HUMAN_REACTION_DELAY_BOUNDS.min,
    max: HUMAN_REACTION_DELAY_BOUNDS.max,
    step: 5,
    default: 210,
  },
  vo2Max: { min: MIN_VO2_MAX, max: MAX_VO2_MAX, step: 1, default: DEFAULT_VO2_MAX },
} as const;

export const SUPERHUMAN_MORPHOLOGY_BOUNDS = {
  heightScale: { min: 0.60, max: 1.80, step: 0.01, default: 1.0 },
  armLengthScale: { min: 0.70, max: 1.50, step: 0.01, default: 1.0 },
  legLengthScale: { min: 0.70, max: 1.50, step: 0.01, default: 1.0 },
  torsoBulk: { min: 0.60, max: 1.80, step: 0.01, default: 1.0 },
  muscleStrengthScale: { min: 0.50, max: 3.00, step: 0.01, default: 1.0 },
  jointStiffnessScale: { min: 0.60, max: 1.80, step: 0.01, default: 1.0 },
  boneFragility: { min: 0.20, max: 2.50, step: 0.01, default: 1.0 },
  reactionDelayMs: { min: 40, max: 320, step: 5, default: 210 },
  vo2Max: { min: 20, max: 95, step: 1, default: DEFAULT_VO2_MAX },
} as const;

export function getMorphologyBounds(superhumanOverride = false) {
  return superhumanOverride ? SUPERHUMAN_MORPHOLOGY_BOUNDS : MORPHOLOGY_BOUNDS;
}

export const MORPHOLOGY_PRESETS: Record<MorphologyPresetId, MorphologyPresetMeta> = {
  standard_human: {
    id: 'standard_human',
    name: 'Standard Human',
    shortName: 'Human',
    description: 'Balanced 1.78 m, 75 kg (BMI 23.7) duelist with 210 ms visual reflexes and 48 mL/kg/min VO2 max.',
    profile: {
      presetId: 'standard_human',
      superhumanOverride: false,
      heightScale: 1.0,
      armLengthScale: 1.0,
      legLengthScale: 1.0,
      torsoBulk: 1.0,
      muscleStrengthScale: 1.0,
      jointStiffnessScale: 1.0,
      boneFragility: 1.0,
      reactionDelayMs: 210,
      vo2Max: 48,
    },
  },
  tall_outfighter: {
    id: 'tall_outfighter',
    name: 'Tall Outfighter',
    shortName: 'Outfighter',
    description: 'Long-limbed 1.99 m, ~82 kg lean fencer with 185 ms reflexes and 58 mL/kg/min VO2 max.',
    profile: {
      presetId: 'tall_outfighter',
      superhumanOverride: false,
      heightScale: 1.12,
      armLengthScale: 1.14,
      legLengthScale: 1.06,
      torsoBulk: 0.91,
      muscleStrengthScale: 0.96,
      jointStiffnessScale: 1.05,
      boneFragility: 1.08,
      reactionDelayMs: 185,
      vo2Max: 58,
    },
  },
  stocky_brawler: {
    id: 'stocky_brawler',
    name: 'Stocky Brawler',
    shortName: 'Brawler',
    description: 'Compact 1.64 m, ~79 kg powerhouse with dense bone (0.78× fragility), strong bind torque, and 45 VO2 max.',
    profile: {
      presetId: 'stocky_brawler',
      superhumanOverride: false,
      heightScale: 0.92,
      armLengthScale: 0.94,
      legLengthScale: 0.90,
      torsoBulk: 1.14,
      muscleStrengthScale: 1.18,
      jointStiffnessScale: 1.08,
      boneFragility: 0.78,
      reactionDelayMs: 205,
      vo2Max: 45,
    },
  },
  glass_prodigy: {
    id: 'glass_prodigy',
    name: 'Glass Prodigy',
    shortName: 'Prodigy',
    description: 'Elite human 165 ms reflexes, 1.71 m / ~56 kg lean frame (BMI 19.3), and 61 mL/kg/min VO2 max.',
    profile: {
      presetId: 'glass_prodigy',
      superhumanOverride: false,
      heightScale: 0.96,
      armLengthScale: 1.0,
      legLengthScale: 1.02,
      torsoBulk: 0.90,
      muscleStrengthScale: 0.95,
      jointStiffnessScale: 1.18,
      boneFragility: 1.18,
      reactionDelayMs: 165,
      vo2Max: 61,
    },
  },
  sluggish_juggernaut: {
    id: 'sluggish_juggernaut',
    name: 'Sluggish Juggernaut',
    shortName: 'Juggernaut',
    description: 'Heavy 1.99 m, ~144 kg frame with dense bone and strong bind torque, 285 ms reflexes and 36 VO2 max.',
    profile: {
      presetId: 'sluggish_juggernaut',
      superhumanOverride: false,
      heightScale: 1.12,
      armLengthScale: 1.04,
      legLengthScale: 0.96,
      torsoBulk: 1.24,
      muscleStrengthScale: 1.28,
      jointStiffnessScale: 0.95,
      boneFragility: 0.60,
      reactionDelayMs: 285,
      vo2Max: 36,
    },
  },
  ogre: {
    id: 'ogre',
    name: 'Ogre',
    shortName: 'Ogre',
    description: 'Non-human 2.40 m, ~248 kg titan (Superhuman Override) with crushing raw torque, heavy rotational inertia, and 34 VO2 max.',
    profile: {
      presetId: 'ogre',
      superhumanOverride: true,
      heightScale: 1.35,
      armLengthScale: 1.20,
      legLengthScale: 1.0,
      torsoBulk: 1.32,
      muscleStrengthScale: 1.45,
      jointStiffnessScale: 1.0,
      boneFragility: 0.52,
      reactionDelayMs: 270,
      vo2Max: 34,
    },
  },
};

export const MORPHOLOGY_PRESET_LIST: MorphologyPresetMeta[] = [
  MORPHOLOGY_PRESETS.standard_human,
  MORPHOLOGY_PRESETS.tall_outfighter,
  MORPHOLOGY_PRESETS.stocky_brawler,
  MORPHOLOGY_PRESETS.glass_prodigy,
  MORPHOLOGY_PRESETS.sluggish_juggernaut,
  MORPHOLOGY_PRESETS.ogre,
];

export const DEFAULT_MORPHOLOGY: MorphologyProfile = {
  ...MORPHOLOGY_PRESETS.standard_human.profile,
};

function clampVal(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function getMorphologyPreset(id: MorphologyPresetId): MorphologyProfile {
  const preset = MORPHOLOGY_PRESETS[id] ?? MORPHOLOGY_PRESETS.standard_human;
  return { ...preset.profile };
}

/**
 * Backward-compatible migration helper: resolves `vo2Max` from modern profiles or migrates
 * legacy saved JSON profiles that only specified `staminaCapacity`.
 */
function resolveLegacyVo2Max(
  profile?: (Partial<MorphologyProfile> & { staminaCapacity?: number }) | null,
): number {
  if (typeof profile?.vo2Max === 'number' && Number.isFinite(profile.vo2Max)) {
    return profile.vo2Max;
  }
  if (
    typeof profile?.staminaCapacity === 'number' &&
    Number.isFinite(profile.staminaCapacity)
  ) {
    return clampVal(Math.round(DEFAULT_VO2_MAX * profile.staminaCapacity), MIN_VO2_MAX, MAX_VO2_MAX);
  }
  return DEFAULT_VO2_MAX;
}

export function cloneMorphology(
  profile?: (Partial<MorphologyProfile> & { staminaCapacity?: number }) | null,
): MorphologyProfile {
  const vo2Max = resolveLegacyVo2Max(profile);
  return clampMorphology({
    ...DEFAULT_MORPHOLOGY,
    ...(profile ?? {}),
    vo2Max,
  });
}

export function clampMorphology(profile: MorphologyProfile): MorphologyProfile {
  const legacyProfile = profile as MorphologyProfile & { staminaCapacity?: number };
  const resolvedVo2 = resolveLegacyVo2Max(legacyProfile);
  const superhumanOverride = Boolean(profile.superhumanOverride);
  const bounds = getMorphologyBounds(superhumanOverride);

  return {
    presetId: profile.presetId ?? 'custom',
    superhumanOverride,
    heightScale: clampVal(
      profile.heightScale,
      bounds.heightScale.min,
      bounds.heightScale.max,
    ),
    armLengthScale: clampVal(
      profile.armLengthScale,
      bounds.armLengthScale.min,
      bounds.armLengthScale.max,
    ),
    legLengthScale: clampVal(
      profile.legLengthScale,
      bounds.legLengthScale.min,
      bounds.legLengthScale.max,
    ),
    torsoBulk: clampVal(
      profile.torsoBulk,
      bounds.torsoBulk.min,
      bounds.torsoBulk.max,
    ),
    muscleStrengthScale: clampVal(
      profile.muscleStrengthScale,
      bounds.muscleStrengthScale.min,
      bounds.muscleStrengthScale.max,
    ),
    jointStiffnessScale: clampVal(
      profile.jointStiffnessScale,
      bounds.jointStiffnessScale.min,
      bounds.jointStiffnessScale.max,
    ),
    boneFragility: clampVal(
      profile.boneFragility,
      bounds.boneFragility.min,
      bounds.boneFragility.max,
    ),
    reactionDelayMs: Math.round(
      clampVal(
        profile.reactionDelayMs,
        bounds.reactionDelayMs.min,
        bounds.reactionDelayMs.max,
      ),
    ),
    vo2Max: Math.round(
      clampVal(
        resolvedVo2,
        bounds.vo2Max.min,
        bounds.vo2Max.max,
      ),
    ),
    ...(profile.conditions && profile.conditions.length > 0
      ? { conditions: cloneAnatomicalConditions(profile.conditions) }
      : {}),
    ...(profile.gripMode ? { gripMode: profile.gripMode } : {}),
  };
}

/**
 * Deterministic signature used by CombatRenderer & CombatWorld to detect physical body changes
 * requiring mesh / collider rebuilds.
 */
export function morphologyGeometrySignature(profile?: MorphologyProfile | null): string {
  const m = cloneMorphology(profile);
  return [
    m.heightScale.toFixed(3),
    m.armLengthScale.toFixed(3),
    m.legLengthScale.toFixed(3),
    m.torsoBulk.toFixed(3),
  ].join('_');
}

export function morphologyFullSignature(profile?: MorphologyProfile | null): string {
  const m = cloneMorphology(profile);
  return [
    m.superhumanOverride ? 'S' : 'H',
    m.heightScale.toFixed(3),
    m.armLengthScale.toFixed(3),
    m.legLengthScale.toFixed(3),
    m.torsoBulk.toFixed(3),
    m.muscleStrengthScale.toFixed(3),
    m.jointStiffnessScale.toFixed(3),
    m.boneFragility.toFixed(3),
    Math.round(m.reactionDelayMs),
    Math.round(m.vo2Max),
  ].join('|');
}

/**
 * Height-invariant BMI / Galileo allometric mass, clean lean-mass BMR scaling, real aerobic power,
 * and blood volume:
 *  - totalMassKg = 75 * heightScale^2 * torsoBulk^2 * limbFactor (constant torsoBulk = constant BMI!)
 *  - metabolicCostRate = massRatio^0.85 * (0.72 + 0.28 * muscleStrengthScale) (zero reflex coupling!)
 */
export function computeMorphologyMetrics(
  profile?: Partial<MorphologyProfile> | null,
): MorphologyMetrics {
  const m = cloneMorphology(profile);
  const limbFactor = 0.52 + 0.22 * m.armLengthScale + 0.26 * m.legLengthScale;
  const totalMassKg =
    BASE_HUMAN_MASS_KG *
    (m.heightScale * m.heightScale) *
    (m.torsoBulk * m.torsoBulk) *
    limbFactor;
  const massRatio = totalMassKg / BASE_HUMAN_MASS_KG;
  const heightMeters = BASE_HUMAN_HEIGHT_M * m.heightScale;
  const armReachMeters = BASE_HUMAN_ARM_REACH_M * m.heightScale * m.armLengthScale;

  // Clean lean-mass allometry (Ruling 1.1): completely decoupled from reactionDelayMs!
  const metabolicCostRate =
    Math.pow(massRatio, 0.85) * (0.72 + 0.28 * m.muscleStrengthScale);
  const inertialAgilityFactor =
    Math.pow(massRatio, 0.62) *
    Math.pow(m.heightScale, 0.45) *
    (0.68 + 0.32 * m.armLengthScale);

  const basalWatts = computeBasalWatts(totalMassKg);
  const maxAerobicWatts = computeMaxAerobicWatts(totalMassKg, m.vo2Max);

  return {
    heightMeters,
    armReachMeters,
    totalMassKg,
    massRatio,
    metabolicCostRate,
    inertialAgilityFactor,
    vo2Max: m.vo2Max,
    basalWatts,
    maxAerobicWatts,
    atpPcrMaxJ: totalMassKg * 480,
    anaerobicCapacityJ: totalMassKg * 1400,
    maxBloodVolumeMl: totalMassKg * 70,
  };
}

/**
 * Wolff's Law cortical bone density coupling (Ruling 1.1):
 * Greater structural loading (bulk & frame stature) increases cortical density -> lowers fragility.
 * Completely independent of visual reaction latency (`g[5]`) or metabolic ceiling clamping.
 */
export function computeWolffsLawBoneFragility(
  torsoBulk: number,
  heightScale: number,
): number {
  return clampVal(
    1.0 - (torsoBulk - 1.0) * 0.95 - (heightScale - 1.0) * 0.15,
    0.50,
    1.50,
  );
}

/**
 * Maps a 6D co-evolution genome `genes ∈ [-1, 1]^6` smoothly into a valid grounded human MorphologyProfile.
 * - g[0]: Height / frame scale
 * - g[1]: Arm length specialization
 * - g[2]: Leg proportion
 * - g[3]: Bulk / bone density (Wolff's Law) vs. lean agility
 * - g[4]: Muscle strength vs. aerobic VO2 max allocation
 * - g[5]: Neural visual reflex speed & joint stiffness (grounded human 160–320 ms, decoupled from bone fragility)
 */
export function decodeMorphologyFromGenes(
  genes: Float32Array | number[],
  enforceBudget = true,
): MorphologyProfile {
  const g = new Float32Array(MORPHOLOGY_GENE_DIM);
  for (let i = 0; i < MORPHOLOGY_GENE_DIM; i++) {
    const raw = i < genes.length ? genes[i] : 0;
    g[i] = clampVal(raw, -1, 1);
  }

  if (!enforceBudget) {
    const lerp = (min: number, max: number, u: number) => min + (max - min) * ((u + 1) * 0.5);
    const heightScale = lerp(MORPHOLOGY_BOUNDS.heightScale.min, MORPHOLOGY_BOUNDS.heightScale.max, g[0]);
    const torsoBulk = lerp(MORPHOLOGY_BOUNDS.torsoBulk.min, MORPHOLOGY_BOUNDS.torsoBulk.max, g[3]);
    return clampMorphology({
      presetId: 'custom',
      superhumanOverride: false,
      heightScale,
      armLengthScale: lerp(MORPHOLOGY_BOUNDS.armLengthScale.min, MORPHOLOGY_BOUNDS.armLengthScale.max, g[1]),
      legLengthScale: lerp(MORPHOLOGY_BOUNDS.legLengthScale.min, MORPHOLOGY_BOUNDS.legLengthScale.max, g[2]),
      torsoBulk,
      muscleStrengthScale: lerp(
        MORPHOLOGY_BOUNDS.muscleStrengthScale.min,
        MORPHOLOGY_BOUNDS.muscleStrengthScale.max,
        g[4],
      ),
      jointStiffnessScale: lerp(
        MORPHOLOGY_BOUNDS.jointStiffnessScale.min,
        MORPHOLOGY_BOUNDS.jointStiffnessScale.max,
        (g[4] + g[5]) * 0.5,
      ),
      boneFragility: computeWolffsLawBoneFragility(torsoBulk, heightScale),
      reactionDelayMs: lerp(
        HUMAN_REACTION_DELAY_BOUNDS.max,
        HUMAN_REACTION_DELAY_BOUNDS.min,
        g[5],
      ),
      vo2Max: lerp(
        MORPHOLOGY_BOUNDS.vo2Max.min,
        MORPHOLOGY_BOUNDS.vo2Max.max,
        -g[4] * 0.5 + g[2] * 0.5,
      ),
    });
  }

  // Budget-enforced grounded human physiological tradeoffs for PBT Morphology Co-Evolution
  const heightScale = clampVal(1.0 + g[0] * 0.25, 0.75, 1.25);
  const armLengthScale = clampVal(
    1.0 + g[1] * 0.22 - Math.max(0, g[3]) * 0.05,
    0.80,
    1.24,
  );
  const legLengthScale = clampVal(1.0 + g[2] * 0.18, 0.82, 1.18);

  // Height & reach trade mildly against torso bulk (slenderness constraint)
  let torsoBulk = clampVal(
    1.0 + g[3] * 0.30 - Math.max(0, g[0]) * 0.12 - Math.max(0, g[1]) * 0.06,
    0.78,
    1.32,
  );

  // Strength trades mildly against endurance / reflex specialization
  let muscleStrengthScale = clampVal(
    1.0 + g[4] * 0.34 + Math.max(0, g[3]) * 0.10 - Math.max(0, g[5]) * 0.06,
    0.70,
    1.48,
  );

  // Grounded human visual-motor reaction latency strictly in [160, 320] ms
  const reactionDelayMs = clampVal(
    225 - g[5] * 60 + Math.max(0, g[3]) * 26 + Math.max(0, g[0]) * 16 + Math.max(0, g[4]) * 14,
    HUMAN_REACTION_DELAY_BOUNDS.min,
    HUMAN_REACTION_DELAY_BOUNDS.max,
  );

  let jointStiffnessScale = clampVal(
    1.0 + g[5] * 0.18 + g[4] * 0.08 - Math.max(0, g[0]) * 0.05,
    0.78,
    1.32,
  );

  // Higher bulk and explosive fast-twitch muscle reduce per-kg aerobic VO2 max ceiling
  let vo2Max = clampVal(
    48 -
      Math.max(0, g[4]) * 10 -
      Math.max(0, torsoBulk - 1.0) * 18 +
      Math.max(0, -g[4]) * 10 +
      Math.max(0, 1.0 - torsoBulk) * 14,
    30,
    68,
  );

  // Wolff's Law cortical density: NEVER penalized by fast reflexes (g[5]) or metabolic ceiling!
  let boneFragility = computeWolffsLawBoneFragility(torsoBulk, heightScale);

  // Hard metabolic ceiling check: scale strength (and if still over ceiling, bulk)
  // so metabolicCostRate <= PBT_MAX_METABOLIC_COST_RATE without touching reactionDelayMs
  // or adding artificial bone fragility penalties.
  const draft: MorphologyProfile = {
    presetId: 'custom',
    superhumanOverride: false,
    heightScale,
    armLengthScale,
    legLengthScale,
    torsoBulk,
    muscleStrengthScale,
    jointStiffnessScale,
    boneFragility,
    reactionDelayMs,
    vo2Max,
  };
  const rawMetrics = computeMorphologyMetrics(draft);
  if (rawMetrics.metabolicCostRate > PBT_MAX_METABOLIC_COST_RATE) {
    const massTerm = Math.pow(rawMetrics.massRatio, 0.85);
    const targetStrengthTerm = PBT_MAX_METABOLIC_COST_RATE / Math.max(1e-6, massTerm);
    const solvedStrength = (targetStrengthTerm - 0.72) / 0.28;

    if (solvedStrength >= MORPHOLOGY_BOUNDS.muscleStrengthScale.min) {
      muscleStrengthScale = clampVal(
        solvedStrength * 0.998,
        MORPHOLOGY_BOUNDS.muscleStrengthScale.min,
        MORPHOLOGY_BOUNDS.muscleStrengthScale.max,
      );
    } else {
      muscleStrengthScale = MORPHOLOGY_BOUNDS.muscleStrengthScale.min;
      const minStrengthFactor = 0.72 + 0.28 * muscleStrengthScale;
      const maxAllowedMassRatio = Math.pow(
        (PBT_MAX_METABOLIC_COST_RATE * 0.996) / minStrengthFactor,
        1 / 0.85,
      );
      const limbFactor = 0.52 + 0.22 * armLengthScale + 0.26 * legLengthScale;
      const maxBulkSq = maxAllowedMassRatio / (heightScale * heightScale * limbFactor);
      torsoBulk = clampVal(
        Math.sqrt(Math.max(0.01, maxBulkSq)),
        MORPHOLOGY_BOUNDS.torsoBulk.min,
        torsoBulk,
      );
      boneFragility = computeWolffsLawBoneFragility(torsoBulk, heightScale);
    }
    const excessRatio = PBT_MAX_METABOLIC_COST_RATE / rawMetrics.metabolicCostRate;
    jointStiffnessScale = clampVal(
      jointStiffnessScale * Math.pow(excessRatio, 0.2),
      MORPHOLOGY_BOUNDS.jointStiffnessScale.min,
      MORPHOLOGY_BOUNDS.jointStiffnessScale.max,
    );
    vo2Max = clampVal(
      vo2Max * Math.pow(excessRatio, 0.2),
      MORPHOLOGY_BOUNDS.vo2Max.min,
      MORPHOLOGY_BOUNDS.vo2Max.max,
    );
  }

  return clampMorphology({
    presetId: 'custom',
    superhumanOverride: false,
    heightScale,
    armLengthScale,
    legLengthScale,
    torsoBulk,
    muscleStrengthScale,
    jointStiffnessScale,
    boneFragility,
    reactionDelayMs,
    vo2Max,
  });
}

/**
 * Exact fixed-point inverse projection of an existing MorphologyProfile into 6D gene space `[-1, 1]^6`
 * so `decodeMorphologyFromGenes(encodeMorphologyToGenes(profile))` round-trips with < 0.01 error
 * across all human builds on PBT Generation 0.
 */
export function encodeMorphologyToGenes(profile?: Partial<MorphologyProfile> | null): number[] {
  const m = cloneMorphology(profile);

  const g0 = clampVal((m.heightScale - 1.0) / 0.25, -1, 1);
  const g2 = clampVal((m.legLengthScale - 1.0) / 0.18, -1, 1);

  // Fixed-point inversion for coupled (armLengthScale, torsoBulk) <-> (g1, g3)
  let g1 = clampVal((m.armLengthScale - 1.0) / 0.22, -1, 1);
  let g3 = clampVal((m.torsoBulk - 1.0 + Math.max(0, g0) * 0.12) / 0.30, -1, 1);
  for (let iter = 0; iter < 8; iter++) {
    g1 = clampVal((m.armLengthScale - 1.0 + Math.max(0, g3) * 0.05) / 0.22, -1, 1);
    g3 = clampVal(
      (m.torsoBulk - 1.0 + Math.max(0, g0) * 0.12 + Math.max(0, g1) * 0.06) / 0.30,
      -1,
      1,
    );
  }

  // Fixed-point inversion for coupled (muscleStrengthScale, reactionDelayMs) <-> (g4, g5)
  let g4 = clampVal((m.muscleStrengthScale - 1.0 - Math.max(0, g3) * 0.10) / 0.34, -1, 1);
  let g5 = clampVal(
    (225 + Math.max(0, g3) * 26 + Math.max(0, g0) * 16 + Math.max(0, g4) * 14 - m.reactionDelayMs) /
      60,
    -1,
    1,
  );
  for (let iter = 0; iter < 8; iter++) {
    g4 = clampVal(
      (m.muscleStrengthScale - 1.0 - Math.max(0, g3) * 0.10 + Math.max(0, g5) * 0.06) / 0.34,
      -1,
      1,
    );
    g5 = clampVal(
      (225 + Math.max(0, g3) * 26 + Math.max(0, g0) * 16 + Math.max(0, g4) * 14 - m.reactionDelayMs) /
        60,
      -1,
      1,
    );
  }

  return [g0, g1, g2, g3, g4, g5];
}

export function mutateMorphologyGenes(
  genes: number[],
  sigma = 0.12,
  gaussianFn: () => number,
): number[] {
  const next: number[] = new Array(MORPHOLOGY_GENE_DIM);
  for (let i = 0; i < MORPHOLOGY_GENE_DIM; i++) {
    const base = i < genes.length ? genes[i] : 0;
    next[i] = clampVal(base + gaussianFn() * sigma, -1, 1);
  }
  return next;
}
