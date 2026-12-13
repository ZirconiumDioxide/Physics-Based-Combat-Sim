// Plain-English UI labels, tooltips, curated Showcase Presets, Cast grouping helpers,
// and high-impact floating callout filtering.
// 100% pure TypeScript (zero React/DOM/Three.js imports) so it stays headless-testable.

import type { ConflictLevelSelection } from '../src/sim/bioEconomics';
import {
  cloneMorphology,
  MORPHOLOGY_PRESETS,
  type MorphologyProfile,
} from '../src/sim/morphology';
import type {
  ArenaId,
  CombatEvent,
  MatchFormat,
  RulesetId,
  WeaponPresetId,
} from '../src/sim/types';
import { SKILL_TIERS, type CharacterProfile, type SkillTier } from '../src/storage/db';

export interface PlainLabelMeta {
  label: string;
  shortLabel: string;
  description: string;
}

export const RULESET_UI_LABELS: Record<RulesetId, PlainLabelMeta> = {
  hema_blossfechten: {
    label: 'Unarmored Sword Duel',
    shortLabel: 'Sword Duel',
    description:
      'Lethal edge-aligned cuts; mutual double hits punish both fighters',
  },
  hema_harnischfechten: {
    label: 'Armored Plate Combat',
    shortLabel: 'Plate Combat',
    description:
      'Plate deflects slashes — win via maces, gap thrusts, or knockdowns',
  },
  unarmed_boxing: {
    label: 'Boxing',
    shortLabel: 'Boxing',
    description: 'Gloves only; upper-body impact scoring & knockdowns',
  },
  ring_out: {
    label: 'Ring-Out',
    shortLabel: 'Ring-Out',
    description: 'Knock your opponent off the elevated platform',
  },
  bio_economic: {
    label: 'Survival Stakes',
    shortLabel: 'Survival',
    description:
      'Real calories, multi-week healing costs & emergent surrender',
  },
};

export const CONFLICT_UI_LABELS: Record<ConflictLevelSelection, PlainLabelMeta> = {
  hidden_random: {
    label: 'Hidden Random',
    shortLabel: 'Hidden',
    description: "Each fighter's mindset stays secret until revealed in combat",
  },
  bloodlust: {
    label: 'Berserker',
    shortLabel: 'Berserker',
    description: 'Kills with zero fear of injury',
  },
  no_quarter: {
    label: 'No Mercy',
    shortLabel: 'No Mercy',
    description: 'Fights to kill; ignores surrender',
  },
  lethal: {
    label: 'Self-Defense',
    shortLabel: 'Self-Defense',
    description: 'Lethal if needed; stops if foe yields',
  },
  submission: {
    label: 'Non-Lethal',
    shortLabel: 'Non-Lethal',
    description: 'Subdue or disarm without killing',
  },
  social_fight: {
    label: 'Bar Fight',
    shortLabel: 'Bar Fight',
    description: 'Dominance shove; avoids serious injury',
  },
  combat_sport: {
    label: 'Sport Sparring',
    shortLabel: 'Sparring',
    description: 'Scores ruleset points',
  },
  evasion_flight: {
    label: 'Flee / Survive',
    shortLabel: 'Flee',
    description: 'Escape without fighting',
  },
  passive_compliance: {
    label: 'Non-Violent',
    shortLabel: 'Non-Violent',
    description: 'Yields & shields vitals without striking',
  },
};

export const WEAPON_UI_LABELS: Record<WeaponPresetId, { label: string; shortLabel: string }> = {
  arming_sword: { label: 'Arming Sword', shortLabel: 'Sword' },
  longsword: { label: 'Longsword (2H)', shortLabel: 'Longsword' },
  spear: { label: 'Spear (2H)', shortLabel: 'Spear' },
  sword_buckler: { label: 'Sword & Buckler', shortLabel: 'Sword & Buckler' },
  mace: { label: 'War Mace', shortLabel: 'War Mace' },
  unarmed: { label: 'Boxing Gloves', shortLabel: 'Gloves' },
};

export const ARENA_UI_LABELS: Record<ArenaId, string> = {
  flat_duel: 'Flat Arena',
  pillars_obstacles: 'Pillars & Cover',
  elevated_ring: 'Ring-Out Platform',
  interactive_props: 'Props & Furniture',
  courtyard_ambush: 'Courtyard Ambush',
};

export function getRulesetUiMeta(id: RulesetId): PlainLabelMeta {
  return RULESET_UI_LABELS[id] ?? RULESET_UI_LABELS.hema_blossfechten;
}

export function getConflictUiMeta(id: ConflictLevelSelection): PlainLabelMeta {
  return CONFLICT_UI_LABELS[id] ?? CONFLICT_UI_LABELS.lethal;
}

export function getWeaponShortLabel(id: WeaponPresetId): string {
  return WEAPON_UI_LABELS[id]?.shortLabel ?? id.replace(/_/g, ' ');
}

export type ShowcasePresetId =
  | 'sword_duel'
  | 'david_vs_goliath'
  | 'courtyard_ambush'
  | 'misjudged_brawl'
  | 'heavyweight_boxing';

export interface ShowcasePreset {
  id: ShowcasePresetId;
  title: string;
  subtitle: string;
  matchFormat: MatchFormat;
  rulesetId: RulesetId;
  arenaId: ArenaId;
  friendlyFire: boolean;
  allowEscalation: boolean;
  redLoadout: WeaponPresetId;
  blueLoadout: WeaponPresetId;
  redMorphology: MorphologyProfile;
  blueMorphology: MorphologyProfile;
  redConflictLevel: ConflictLevelSelection;
  blueConflictLevel: ConflictLevelSelection;
  redName: string;
  blueName: string;
}

export const SHOWCASE_PRESETS: readonly ShowcasePreset[] = [
  {
    id: 'sword_duel',
    title: 'Sword Duel',
    subtitle: '1v1 Unarmored Arming Swords · Clean cuts & double-hit rules',
    matchFormat: '1v1',
    rulesetId: 'hema_blossfechten',
    arenaId: 'flat_duel',
    friendlyFire: true,
    allowEscalation: true,
    redLoadout: 'arming_sword',
    blueLoadout: 'arming_sword',
    redMorphology: cloneMorphology(MORPHOLOGY_PRESETS.standard_human.profile),
    blueMorphology: cloneMorphology(MORPHOLOGY_PRESETS.standard_human.profile),
    redConflictLevel: 'lethal',
    blueConflictLevel: 'lethal',
    redName: 'Red Duelist',
    blueName: 'Blue Duelist',
  },
  {
    id: 'david_vs_goliath',
    title: 'David vs. Goliath',
    subtitle: 'Agile 85 ms Prodigy vs. 230 kg Armored Ogre with Mace',
    matchFormat: '1v1',
    rulesetId: 'hema_harnischfechten',
    arenaId: 'flat_duel',
    friendlyFire: true,
    allowEscalation: true,
    redLoadout: 'sword_buckler',
    blueLoadout: 'mace',
    redMorphology: cloneMorphology(MORPHOLOGY_PRESETS.glass_prodigy.profile),
    blueMorphology: cloneMorphology(MORPHOLOGY_PRESETS.ogre.profile),
    redConflictLevel: 'lethal',
    blueConflictLevel: 'no_quarter',
    redName: 'Prodigy',
    blueName: 'Armored Ogre',
  },
  {
    id: 'courtyard_ambush',
    title: 'Courtyard Ambush (1v3)',
    subtitle: 'Outnumbered 1v3 · Friendly Fire ON & trippable cobblestones',
    matchFormat: '1v3',
    rulesetId: 'hema_blossfechten',
    arenaId: 'courtyard_ambush',
    friendlyFire: true,
    allowEscalation: true,
    redLoadout: 'longsword',
    blueLoadout: 'arming_sword',
    redMorphology: cloneMorphology(MORPHOLOGY_PRESETS.tall_outfighter.profile),
    blueMorphology: cloneMorphology(MORPHOLOGY_PRESETS.standard_human.profile),
    redConflictLevel: 'lethal',
    blueConflictLevel: 'lethal',
    redName: 'Lone Defender',
    blueName: 'Raider',
  },
  {
    id: 'misjudged_brawl',
    title: 'Misjudged Brawl',
    subtitle: 'Bar-Fight Brawler vs. Ruthless Killer · Escalation enabled',
    matchFormat: '1v1',
    rulesetId: 'bio_economic',
    arenaId: 'interactive_props',
    friendlyFire: true,
    allowEscalation: true,
    redLoadout: 'arming_sword',
    blueLoadout: 'arming_sword',
    redMorphology: cloneMorphology(MORPHOLOGY_PRESETS.stocky_brawler.profile),
    blueMorphology: cloneMorphology(MORPHOLOGY_PRESETS.standard_human.profile),
    redConflictLevel: 'social_fight',
    blueConflictLevel: 'no_quarter',
    redName: 'Brawler',
    blueName: 'Ruthless Killer',
  },
  {
    id: 'heavyweight_boxing',
    title: 'Heavyweight Boxing',
    subtitle: '1v1 Unarmed Gloves · Staggers & knockdowns',
    matchFormat: '1v1',
    rulesetId: 'unarmed_boxing',
    arenaId: 'flat_duel',
    friendlyFire: false,
    allowEscalation: false,
    redLoadout: 'unarmed',
    blueLoadout: 'unarmed',
    redMorphology: cloneMorphology(MORPHOLOGY_PRESETS.stocky_brawler.profile),
    blueMorphology: cloneMorphology(MORPHOLOGY_PRESETS.stocky_brawler.profile),
    redConflictLevel: 'combat_sport',
    blueConflictLevel: 'combat_sport',
    redName: 'Red Boxer',
    blueName: 'Blue Boxer',
  },
];

// --- Grouped Cast Roster Helpers ---

const TIER_SUFFIX_RE = /\s*\((Novice|Adept|Veteran|Grandmaster)\)\s*$/i;

export function extractCharacterBaseName(name: string): string {
  const cleaned = name.replace(TIER_SUFFIX_RE, '').trim();
  return cleaned || name.trim() || 'Unnamed Fighter';
}

export interface CharacterRosterGroup {
  baseKey: string;
  baseName: string;
  highestElo: number;
  latestCreatedAt: number;
  /** Map of SkillTier -> best (highest Elo / most trained) profile for that tier */
  byTier: Partial<Record<SkillTier, CharacterProfile>>;
  /** Available tiers ordered Novice -> Adept -> Veteran -> Grandmaster */
  tiers: SkillTier[];
  /** All raw profiles in this group */
  members: CharacterProfile[];
  /** Default representative profile (highest tier / highest Elo) */
  defaultProfile: CharacterProfile;
}

export function groupCharactersByBaseName(
  characters: CharacterProfile[],
): CharacterRosterGroup[] {
  const map = new Map<string, CharacterRosterGroup>();

  for (const profile of characters) {
    const baseName = extractCharacterBaseName(profile.name);
    const baseKey = baseName.toLowerCase();
    let grp = map.get(baseKey);
    if (!grp) {
      grp = {
        baseKey,
        baseName,
        highestElo: profile.elo,
        latestCreatedAt: profile.createdAt,
        byTier: {},
        tiers: [],
        members: [],
        defaultProfile: profile,
      };
      map.set(baseKey, grp);
    }

    grp.members.push(profile);
    if (profile.elo > grp.highestElo) grp.highestElo = profile.elo;
    if (profile.createdAt > grp.latestCreatedAt) {
      grp.latestCreatedAt = profile.createdAt;
    }

    const existingForTier = grp.byTier[profile.skillTier];
    if (
      !existingForTier ||
      profile.elo > existingForTier.elo ||
      (profile.elo === existingForTier.elo &&
        profile.iterationsTrained > existingForTier.iterationsTrained)
    ) {
      grp.byTier[profile.skillTier] = profile;
    }
  }

  const groups = Array.from(map.values());
  for (const grp of groups) {
    grp.tiers = SKILL_TIERS.filter((tier) => Boolean(grp.byTier[tier]));
    const highestTier = grp.tiers[grp.tiers.length - 1];
    grp.defaultProfile =
      (highestTier ? grp.byTier[highestTier] : undefined) ?? grp.members[0];
  }

  groups.sort(
    (a, b) =>
      b.highestElo - a.highestElo || b.latestCreatedAt - a.latestCreatedAt,
  );
  return groups;
}

// --- High-Impact Floating 3D Callout Filtering ---

const HIGH_IMPACT_ALWAYS_SHOW = new Set<CombatEvent['type']>([
  'FRACTURE',
  'CRITICAL_BLEED',
  'DISARM',
  'FRIENDLY_FIRE',
  'TRIPPED',
  'YIELD',
  'SURRENDER_ACCEPTED',
  'SURRENDER_EXECUTED',
  'ESCALATION',
  'ESCAPED',
]);

/**
 * Suppresses noisy low-impact popups like `FLAT SLAP (0 dmg)`, routine parries,
 * and grazing light taps by default so only meaningful high-impact moments appear
 * above fighters' heads. Set `verbose = true` in the Debug drawer to see every event.
 */
export function shouldDisplayFloatingCallout(
  ev: Pick<CombatEvent, 'type' | 'damage' | 'heavy' | 'label'>,
  verbose = false,
): boolean {
  if (verbose) return true;

  if (ev.type === 'FLAT_SLAP') return false;
  if (HIGH_IMPACT_ALWAYS_SHOW.has(ev.type)) return true;

  const upperLabel = (ev.label ?? '').toUpperCase();
  if (upperLabel.includes('RING OUT') || upperLabel.includes('RING-OUT')) {
    return true;
  }

  // Only surface cuts, thrusts, and blunt blows when they are clean / heavy hits
  if (ev.type === 'CUT' || ev.type === 'THRUST' || ev.type === 'BLUNT') {
    return ev.heavy || ev.damage >= 10;
  }

  return false;
}

export function formatFloatingCalloutLabel(
  ev: Pick<CombatEvent, 'type' | 'damage' | 'heavy' | 'label'>,
  verbose = false,
): string {
  if (verbose) return ev.label;

  switch (ev.type) {
    case 'CUT':
      return `CLEAN CUT (${Math.round(ev.damage)})`;
    case 'THRUST':
      return `CLEAN THRUST (${Math.round(ev.damage)})`;
    case 'BLUNT':
      return ev.heavy
        ? `HEAVY IMPACT (${Math.round(ev.damage)})`
        : `SOLID HIT (${Math.round(ev.damage)})`;
    case 'FRACTURE':
      return ev.label.toUpperCase().includes('FRACTURE')
        ? ev.label
        : 'FRACTURE';
    case 'CRITICAL_BLEED':
      return 'CRITICAL BLEED';
    case 'DISARM':
      return 'DISARM';
    case 'FRIENDLY_FIRE':
      return 'FRIENDLY FIRE';
    case 'TRIPPED':
      return 'TRIPPED';
    case 'YIELD':
    case 'SURRENDER_ACCEPTED':
      return 'SURRENDER';
    case 'SURRENDER_EXECUTED':
      return 'NO MERCY';
    case 'ESCALATION':
      return 'ESCALATED';
    case 'ESCAPED':
      return 'ESCAPED';
    default:
      return ev.label;
  }
}

export type TrainingSessionPresetId = 'quick' | 'standard' | 'master';

export const TRAINING_SESSION_PRESETS: ReadonlyArray<{
  id: TrainingSessionPresetId;
  label: string;
  targetIterations: number;
  hint: string;
}> = [
  {
    id: 'quick',
    label: 'Quick Session',
    targetIterations: 250,
    hint: '250 iters · Fast fundamentals',
  },
  {
    id: 'standard',
    label: 'Standard',
    targetIterations: 1000,
    hint: '1,000 iters · Balanced fighter',
  },
  {
    id: 'master',
    label: 'Overnight Master',
    targetIterations: 5000,
    hint: '5,000 iters · Grandmaster league',
  },
];
