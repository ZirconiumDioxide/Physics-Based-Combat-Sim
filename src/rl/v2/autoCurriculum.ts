// Competence-Gated Auto-Curriculum Runner & Skill-Tier Milestone Emitter (Milestone 4.5)
// Accepts arbitrary target iteration budgets (250, 1000, 3000, 10000+) and progresses across:
//   1. Novice      — flat_duel, scripted warm-up, fullBodyUnlock 0.35 -> 0.75, high shaping
//   2. Adept       — PFSP + HoF, fullBodyUnlock 1.0, shaping decays 1.0 -> 0.15, PSI enabled
//   3. Veteran     — PLR expands across pillars, props, courtyard, ring-out, hidden conflicts, friction/shove perturbations
//   4. Grandmaster — full league polish + optional k=2..4 multi-loop Meta-RL trials
// Automatically emits immutable Skill-Tier CharacterProfile checkpoints at milestone percentages (10%, 30%, 60%, 100%).
// 100% headless TypeScript (zero React/DOM/Three.js imports).

import type { ConflictLevelSelection } from '../../sim/bioEconomics';
import { clamp } from '../../sim/math';
import {
  cloneMorphology,
  DEFAULT_MORPHOLOGY,
  MORPHOLOGY_PRESETS,
  type MorphologyProfile,
} from '../../sim/morphology';
import type { ArenaId, MatchFormat, WeaponPresetId } from '../../sim/types';
import type { CharacterProfile, SkillTier } from '../../storage/db';
import { SeededPRNG } from '../prng';
import type { RL2PolicyJSON } from './network';
import { PLRArchive, type PLRArchiveStats, type TaskSpec } from './plrCurriculum';

export type CurriculumStage = SkillTier;

export const CURRICULUM_STAGE_ORDER: readonly CurriculumStage[] = [
  'Novice',
  'Adept',
  'Veteran',
  'Grandmaster',
] as const;

export interface DomainRandomizeConfig {
  morphologies?: boolean;
  conflictLevels?: boolean;
  weapons?: boolean;
}

export interface AutoCurriculumConfig {
  /** Arbitrary training budget in DPPO iterations (e.g. 250, 1000, 3000, 10000). */
  targetIterations: number;
  /** Milestone percentages at which immutable Skill-Tier CharacterProfile checkpoints are emitted. */
  milestonePcts: number[];
  /** Enable k = 2..maxLoops multi-loop Meta-RL trials in Grandmaster stage. */
  metaLoopEnabled: boolean;
  /** Maximum trials per Meta-RL episode (default 4). */
  maxLoops: number;
  /** Character identity & loadout metadata for saved milestone checkpoints. */
  characterName: string;
  characterTitle?: string;
  baseLoadout: WeaponPresetId;
  baseMorphology: MorphologyProfile;
  baseConflictLevel: ConflictLevelSelection;
  allowEscalation: boolean;
  baseShapingWeight: number;
  /** Focus 100% of Novice-stage updates on Agent 0, then auto-fork into full PBT league. */
  fastStage1SingleAgent?: boolean;
  /** Scripted Kickstart horizon used to compute Stage-1 fallback fork deadline (kickstart + 80). */
  scriptedKickstartIters?: number;
  /** Optional multi-task generalist domain randomization (morphologies, conflict levels, weapons). */
  domainRandomize?: DomainRandomizeConfig;
  seed?: number;
}

export interface StageDirectives {
  stage: CurriculumStage;
  stageIndex: number;
  arenaPool: ArenaId[];
  fullBodyUnlock: number;
  shapingWeight: number;
  psiEnabled: boolean;
  usePFSP: boolean;
  hiddenConflictEnabled: boolean;
  perturbationsEnabled: boolean;
  numLoops: number;
  /** Stage-aware fast training bout duration cap (6.5s Novice -> 10-12s Adept+) */
  maxBoutSeconds: number;
  /** True while Novice Stage-1 should route 100% of rollouts to Agent 0 before PBT auto-fork */
  singleAgentStage1Active: boolean;
}

export interface IterationObservation {
  iteration: number;
  elo: number;
  winRateVsScripted: number; // [0..1]
  overallWinRate: number; // [0..1]
  meanTDRegret?: number;
  evaluatedTask?: TaskSpec;
}

export interface AutoCurriculumSnapshot {
  stage: CurriculumStage;
  stageIndex: number;
  currentIteration: number;
  targetIterations: number;
  progressPct: number;
  isComplete: boolean;
  metaLoopEnabled: boolean;
  stage1Forked: boolean;
  milestonesEmitted: SkillTier[];
  plrStats: PLRArchiveStats;
  directives: StageDirectives;
}

export const DEFAULT_AUTO_CURRICULUM_CONFIG: AutoCurriculumConfig = {
  targetIterations: 1000,
  milestonePcts: [0.1, 0.3, 0.6, 1.0],
  metaLoopEnabled: false,
  maxLoops: 4,
  characterName: 'Aegis Apprentice',
  characterTitle: 'Auto-Curriculum Trainee',
  baseLoadout: 'arming_sword',
  baseMorphology: cloneMorphology(DEFAULT_MORPHOLOGY),
  baseConflictLevel: 'lethal',
  allowEscalation: true,
  baseShapingWeight: 0.75,
  fastStage1SingleAgent: true,
  scriptedKickstartIters: 35,
  domainRandomize: { morphologies: false, conflictLevels: false, weapons: false },
  seed: 45001,
};

const VETERAN_ARENAS: ArenaId[] = [
  'flat_duel',
  'pillars_obstacles',
  'interactive_props',
  'courtyard_ambush',
  'elevated_ring',
];

const OPPONENT_LOADOUTS: WeaponPresetId[] = [
  'arming_sword',
  'longsword',
  'spear',
  'sword_buckler',
  'mace',
];

const OPPONENT_MORPH_KEYS = Object.keys(MORPHOLOGY_PRESETS) as Array<
  keyof typeof MORPHOLOGY_PRESETS
>;

const DOMAIN_RAND_CONFLICTS: ConflictLevelSelection[] = [
  'lethal',
  'no_quarter',
  'bloodlust',
  'combat_sport',
  'submission',
  'social_fight',
];

export function sampleDomainRandomizedOverrides(
  base: {
    redLoadout: WeaponPresetId;
    blueLoadout: WeaponPresetId;
    redMorphology?: MorphologyProfile;
    blueMorphology?: MorphologyProfile;
    redConflictLevel?: ConflictLevelSelection;
    blueConflictLevel?: ConflictLevelSelection;
  },
  domainRandomize: DomainRandomizeConfig | undefined,
  nextRand: () => number,
): {
  redLoadout: WeaponPresetId;
  blueLoadout: WeaponPresetId;
  redMorphology?: MorphologyProfile;
  blueMorphology?: MorphologyProfile;
  redConflictLevel?: ConflictLevelSelection;
  blueConflictLevel?: ConflictLevelSelection;
} {
  if (
    !domainRandomize ||
    (!domainRandomize.morphologies &&
      !domainRandomize.conflictLevels &&
      !domainRandomize.weapons)
  ) {
    return base;
  }

  let redLoadout = base.redLoadout;
  let blueLoadout = base.blueLoadout;
  let redMorphology = base.redMorphology;
  let blueMorphology = base.blueMorphology;
  let redConflictLevel = base.redConflictLevel;
  let blueConflictLevel = base.blueConflictLevel;

  if (domainRandomize.weapons) {
    redLoadout =
      OPPONENT_LOADOUTS[Math.floor(nextRand() * OPPONENT_LOADOUTS.length)] ??
      base.redLoadout;
    blueLoadout =
      OPPONENT_LOADOUTS[Math.floor(nextRand() * OPPONENT_LOADOUTS.length)] ??
      base.blueLoadout;
  }
  if (domainRandomize.morphologies) {
    const rKey =
      OPPONENT_MORPH_KEYS[Math.floor(nextRand() * OPPONENT_MORPH_KEYS.length)];
    const bKey =
      OPPONENT_MORPH_KEYS[Math.floor(nextRand() * OPPONENT_MORPH_KEYS.length)];
    redMorphology = cloneMorphology(
      MORPHOLOGY_PRESETS[rKey]?.profile ?? DEFAULT_MORPHOLOGY,
    );
    blueMorphology = cloneMorphology(
      MORPHOLOGY_PRESETS[bKey]?.profile ?? DEFAULT_MORPHOLOGY,
    );
  }
  if (domainRandomize.conflictLevels) {
    redConflictLevel =
      DOMAIN_RAND_CONFLICTS[
        Math.floor(nextRand() * DOMAIN_RAND_CONFLICTS.length)
      ] ?? 'lethal';
    blueConflictLevel =
      DOMAIN_RAND_CONFLICTS[
        Math.floor(nextRand() * DOMAIN_RAND_CONFLICTS.length)
      ] ?? 'lethal';
  }

  return {
    redLoadout,
    blueLoadout,
    redMorphology,
    blueMorphology,
    redConflictLevel,
    blueConflictLevel,
  };
}

export class AutoCurriculumRunner {
  public readonly config: AutoCurriculumConfig;
  public readonly plr: PLRArchive;

  private rng: SeededPRNG;
  private stageIdx = 0; // 0=Novice, 1=Adept, 2=Veteran, 3=Grandmaster
  private currentIteration = 0;
  private lastElo = 1000;
  public stage1Forked = false;
  private emittedMilestoneIndices = new Set<number>();
  private emittedTiers: SkillTier[] = [];
  private taskCounter = 0;

  constructor(
    config?: Partial<AutoCurriculumConfig>,
    plrArchive?: PLRArchive,
  ) {
    this.config = {
      ...DEFAULT_AUTO_CURRICULUM_CONFIG,
      ...config,
      baseMorphology: cloneMorphology(
        config?.baseMorphology ?? DEFAULT_AUTO_CURRICULUM_CONFIG.baseMorphology,
      ),
      milestonePcts: config?.milestonePcts
        ? [...config.milestonePcts].sort((a, b) => a - b)
        : [...DEFAULT_AUTO_CURRICULUM_CONFIG.milestonePcts],
    };
    this.plr = plrArchive ?? new PLRArchive();
    this.rng = new SeededPRNG(this.config.seed ?? 45001);
  }

  public get stage(): CurriculumStage {
    return CURRICULUM_STAGE_ORDER[this.stageIdx];
  }

  public get stageIndex(): number {
    return this.stageIdx;
  }

  public get iteration(): number {
    return this.currentIteration;
  }

  public get isComplete(): boolean {
    return this.currentIteration >= Math.max(1, this.config.targetIterations);
  }

  public getProgressFraction(): number {
    return clamp(
      this.currentIteration / Math.max(1, this.config.targetIterations),
      0,
      1,
    );
  }

  /**
   * Computes current stage hyperparameters (fullBodyUnlock, shaping decay, arena pool,
   * PSI/PFSP flags, perturbation toggles, and multi-loop Meta-RL count).
   */
  public getDirectives(): StageDirectives {
    const prog = this.getProgressFraction();
    const stage = this.stage;
    const singleAgentStage1Active =
      Boolean(this.config.fastStage1SingleAgent) &&
      this.stageIdx === 0 &&
      !this.stage1Forked;

    if (stage === 'Novice') {
      const localT = clamp(prog / 0.15, 0, 1);
      return {
        stage,
        stageIndex: 0,
        arenaPool: ['flat_duel'],
        fullBodyUnlock: 0.35 + 0.4 * localT, // 0.35 -> 0.75
        shapingWeight: this.config.baseShapingWeight * (1.0 - 0.1 * localT),
        psiEnabled: false,
        usePFSP: false,
        hiddenConflictEnabled: false,
        perturbationsEnabled: false,
        numLoops: 1,
        maxBoutSeconds: 6.5,
        singleAgentStage1Active,
      };
    }

    if (stage === 'Adept') {
      const localT = clamp((prog - 0.15) / 0.3, 0, 1);
      const decay = 1.0 - 0.85 * localT; // 1.0 -> 0.15
      return {
        stage,
        stageIndex: 1,
        arenaPool: ['flat_duel'],
        fullBodyUnlock: 1.0,
        shapingWeight: this.config.baseShapingWeight * decay,
        psiEnabled: true,
        usePFSP: true,
        hiddenConflictEnabled: false,
        perturbationsEnabled: false,
        numLoops: 1,
        maxBoutSeconds: 10.0,
        singleAgentStage1Active: false,
      };
    }

    if (stage === 'Veteran') {
      return {
        stage,
        stageIndex: 2,
        arenaPool: [...VETERAN_ARENAS],
        fullBodyUnlock: 1.0,
        shapingWeight: this.config.baseShapingWeight * 0.15,
        psiEnabled: true,
        usePFSP: true,
        hiddenConflictEnabled: true,
        perturbationsEnabled: true,
        numLoops: 1,
        maxBoutSeconds: 11.0,
        singleAgentStage1Active: false,
      };
    }

    // Grandmaster: full league polish + optional k = 2..maxLoops Meta-RL trials
    const maxL = Math.max(2, Math.min(4, Math.floor(this.config.maxLoops)));
    const numLoops = this.config.metaLoopEnabled
      ? 2 + Math.floor(this.rng.next() * (maxL - 1))
      : 1;
    return {
      stage: 'Grandmaster',
      stageIndex: 3,
      arenaPool: [...VETERAN_ARENAS],
      fullBodyUnlock: 1.0,
      shapingWeight: this.config.baseShapingWeight * 0.1,
      psiEnabled: true,
      usePFSP: true,
      hiddenConflictEnabled: true,
      perturbationsEnabled: true,
      numLoops,
      maxBoutSeconds: 12.0,
      singleAgentStage1Active: false,
    };
  }

  /**
   * Samples the next encounter TaskSpec via PLR (for Veteran/Grandmaster or warmed archives)
   * or stage-appropriate generator.
   */
  public sampleNextTask(): { mode: 'new' | 'replay'; task: TaskSpec } {
    const dir = this.getDirectives();
    const generate = (): TaskSpec => {
      this.taskCounter += 1;
      const arenaId =
        dir.arenaPool[Math.floor(this.rng.next() * dir.arenaPool.length)] ??
        'flat_duel';
      const loadout =
        this.stageIdx === 0
          ? this.config.baseLoadout
          : OPPONENT_LOADOUTS[
              Math.floor(this.rng.next() * OPPONENT_LOADOUTS.length)
            ];
      const oppMorph =
        this.stageIdx >= 2
          ? cloneMorphology(
              MORPHOLOGY_PRESETS[
                OPPONENT_MORPH_KEYS[
                  Math.floor(this.rng.next() * OPPONENT_MORPH_KEYS.length)
                ]
              ]?.profile ?? DEFAULT_MORPHOLOGY,
            )
          : cloneMorphology(DEFAULT_MORPHOLOGY);
      const conflict: ConflictLevelSelection = dir.hiddenConflictEnabled
        ? 'hidden_random'
        : this.config.baseConflictLevel;
      const matchFormat: MatchFormat =
        this.stageIdx >= 2 && this.rng.next() < 0.25 ? '1v2' : '1v1';

      return {
        id: `plr-${this.stage.toLowerCase()}-${this.taskCounter}`,
        seed: (this.taskCounter * 7919 + 1337) >>> 0,
        arenaId,
        matchFormat,
        opponentId: this.stageIdx === 0 ? 'scripted_bot' : `pfsp_opp_${this.taskCounter % 6}`,
        opponentLoadout: loadout,
        opponentMorphology: oppMorph,
        opponentConflictLevel: conflict,
        numLoops: dir.numLoops,
      };
    };

    return this.plr.sample(generate, () => this.rng.next());
  }

  /**
   * Ingests iteration telemetry, updates PLR regret if provided, advances competence-gated stages,
   * and returns any newly crossed Skill-Tier milestone checkpoints to save.
   */
  public recordIteration(
    obs: IterationObservation,
    buildPolicyJSON?: (tier: SkillTier) => RL2PolicyJSON,
  ): {
    stageChanged: boolean;
    newStage: CurriculumStage;
    autoForkTriggered: boolean;
    emittedCheckpoints: CharacterProfile[];
  } {
    this.currentIteration = Math.max(this.currentIteration, obs.iteration);
    this.lastElo = obs.elo;
    const prog = this.getProgressFraction();

    if (obs.evaluatedTask && obs.meanTDRegret !== undefined) {
      this.plr.recordEvaluation(obs.evaluatedTask, obs.meanTDRegret);
    }

    const prevStageIdx = this.stageIdx;
    let autoForkTriggered = false;

    // Single-Agent Stage 1 -> Auto-Fork PBT competence gate:
    // Fork Agent 0 across all P PBT slots once winRateVsScripted >= 70% OR iter >= kickstartIters + 80 (or stage floor)
    const forkIterFloor = (this.config.scriptedKickstartIters ?? 35) + 80;
    if (this.stageIdx === 0) {
      const passedCompetence = obs.winRateVsScripted >= 0.7;
      const passedIterGate = this.currentIteration >= forkIterFloor || prog >= 0.15;
      if (passedCompetence || passedIterGate) {
        this.stageIdx = 1;
        if (this.config.fastStage1SingleAgent && !this.stage1Forked) {
          this.stage1Forked = true;
          autoForkTriggered = true;
        }
      }
    }
    if (this.stageIdx === 1) {
      if ((obs.elo >= 1120 && obs.overallWinRate >= 0.55) || prog >= 0.4) {
        this.stageIdx = 2;
      }
    }
    if (this.stageIdx === 2) {
      if (obs.elo >= 1220 || prog >= 0.72) {
        this.stageIdx = 3;
      }
    }

    // Emit immutable Skill-Tier Character Checkpoints at configured milestone percentages
    const emittedCheckpoints: CharacterProfile[] = [];
    const tierByMilestoneIndex: SkillTier[] = [
      'Novice',
      'Adept',
      'Veteran',
      'Grandmaster',
    ];

    for (let m = 0; m < this.config.milestonePcts.length; m++) {
      if (this.emittedMilestoneIndices.has(m)) continue;
      const thresholdPct = this.config.milestonePcts[m];
      if (prog + 1e-9 >= thresholdPct) {
        this.emittedMilestoneIndices.add(m);
        const tier =
          tierByMilestoneIndex[Math.min(m, tierByMilestoneIndex.length - 1)];
        this.emittedTiers.push(tier);

        if (buildPolicyJSON) {
          const policyJSON = buildPolicyJSON(tier);
          const checkpoint: CharacterProfile = {
            id: `char-${this.config.characterName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${tier.toLowerCase()}-i${this.currentIteration}-${Date.now()}`,
            name: `${this.config.characterName} (${tier})`,
            title: `${tier} · Gen ${this.currentIteration}`,
            morphology: cloneMorphology(this.config.baseMorphology),
            loadout: this.config.baseLoadout,
            conflictLevel: this.config.baseConflictLevel,
            allowEscalation: this.config.allowEscalation,
            skillTier: tier,
            iterationsTrained: this.currentIteration,
            elo: Math.round(this.lastElo),
            policyJSON,
            createdAt: Date.now(),
          };
          emittedCheckpoints.push(checkpoint);
        }
      }
    }

    return {
      stageChanged: this.stageIdx !== prevStageIdx,
      newStage: this.stage,
      autoForkTriggered,
      emittedCheckpoints,
    };
  }

  public getSnapshot(): AutoCurriculumSnapshot {
    return {
      stage: this.stage,
      stageIndex: this.stageIdx,
      currentIteration: this.currentIteration,
      targetIterations: this.config.targetIterations,
      progressPct: Math.round(this.getProgressFraction() * 1000) / 10,
      isComplete: this.isComplete,
      metaLoopEnabled: this.config.metaLoopEnabled,
      stage1Forked: this.stage1Forked,
      milestonesEmitted: [...this.emittedTiers],
      plrStats: this.plr.getStats(),
      directives: this.getDirectives(),
    };
  }

  public reset(newTargetIterations?: number): void {
    if (newTargetIterations !== undefined && newTargetIterations > 0) {
      this.config.targetIterations = Math.floor(newTargetIterations);
    }
    this.stageIdx = 0;
    this.currentIteration = 0;
    this.lastElo = 1000;
    this.stage1Forked = false;
    this.emittedMilestoneIndices.clear();
    this.emittedTiers = [];
    this.taskCounter = 0;
    this.plr.reset();
  }
}
