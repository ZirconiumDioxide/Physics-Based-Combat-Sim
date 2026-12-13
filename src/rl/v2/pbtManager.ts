// Outer-Loop Population-Based Training (PBT) & Prioritized Fictitious Self-Play (PFSP)
// Manages a league population of P RL 2.0 agents (default P=4, configurable 1..6),
// selects opponents via PFSP weighting (1 - winRate)^2 + 0.15, and runs exploit/explore
// every 8 iterations with hyperparameter perturbation (x0.8 / x1.25) and optional Enc-only warm-up.
// 100% headless TypeScript (zero React/DOM/Three imports).

import { clamp } from '../../sim/math';
import {
  cloneMorphology,
  computeMorphologyMetrics,
  decodeMorphologyFromGenes,
  DEFAULT_MORPHOLOGY,
  encodeMorphologyToGenes,
  type MorphologyProfile,
  mutateMorphologyGenes,
} from '../../sim/morphology';
import { SeededPRNG } from '../prng';
import type { HeldOutBotId } from '../policyController';
import { HELD_OUT_ELOS } from '../trainer/eloLadder';
import {
  DEFAULT_RL2_ARCH,
  RL2ActorCritic,
  type RL2PolicyJSON,
} from './network';
import type { RunningMeanStd } from './normalizer';
import type { RL2OpponentSpec } from './rolloutCollector';

export interface MorphologyHistoryPoint {
  generation: number;
  avgHeight: number;
  avgArmLength: number;
  avgBulk: number;
  avgMass: number;
  avgReactionDelayMs: number;
  champHeight: number;
  champArmLength: number;
  champBulk: number;
  champMass: number;
  champReactionDelayMs: number;
}

export interface PBTHyperparams {
  learningRate: number;
  entropyCoef: number;
  clipEps: number;
  klTarget: number;
}

export interface PBTAgentState {
  id: number;
  label: string;
  params: Float32Array;
  elo: number;
  bestElo: number;
  iterations: number;
  klCoef: number;
  hyperparams: PBTHyperparams;
  /** Remaining iterations to freeze motor decoder after an exploit/transfer step */
  freezeWarmupRemaining: number;
  /** Win-rate EMA vs opponent IDs for PFSP matchmaking */
  winRateVs: Record<string, number>;
  /** 6D co-evolution morphology genome in [-1, 1]^6 */
  morphGenes: number[];
  /** Decoded physical morphology profile */
  morphology: MorphologyProfile;
}

export interface RL2HoFEntry {
  id: string;
  generation: number;
  elo: number;
  policyJson: RL2PolicyJSON;
  createdAt: number;
}

export interface PBTExploitEvent {
  iteration: number;
  replacedAgentId: number;
  sourceAgentId: number;
  sourceElo: number;
  replacedElo: number;
  newLr: number;
  newEntropy: number;
  newMorphology?: MorphologyProfile;
}

export interface PBTSerializedAgent {
  id: number;
  label: string;
  weights: number[];
  elo: number;
  bestElo: number;
  iterations: number;
  klCoef: number;
  hyperparams: PBTHyperparams;
  freezeWarmupRemaining: number;
  winRateVs: Record<string, number>;
  morphGenes?: number[];
  morphology?: MorphologyProfile;
}

export interface PBTManagerJSON {
  populationSize: number;
  exploitInterval: number;
  activeCursor: number;
  stage1Forked?: boolean;
  agents: PBTSerializedAgent[];
  hof: RL2HoFEntry[];
}

export class PBTManager {
  public populationSize: number;
  public exploitInterval: number;
  public agents: PBTAgentState[] = [];
  public hof: RL2HoFEntry[] = [];
  public activeCursor = 0;
  public stage1Forked = false;
  public lastExploitEvent: PBTExploitEvent | null = null;
  private rng: SeededPRNG;

  constructor(populationSize = 4, seed = 2025, exploitInterval = 8) {
    this.populationSize = clamp(Math.round(populationSize), 1, 6);
    this.exploitInterval = Math.max(2, exploitInterval);
    this.rng = new SeededPRNG(seed);
    this.initPopulation(seed);
  }

  public initPopulation(seed = 2025): void {
    this.rng = new SeededPRNG(seed);
    this.agents = [];
    this.hof = [];
    this.activeCursor = 0;
    this.stage1Forked = false;
    this.lastExploitEvent = null;

    // Slight diversity in initial PBT hyperparameters across population members
    const lrMultipliers = [1.0, 0.75, 1.3, 0.9, 1.15, 0.65];
    const entMultipliers = [1.0, 1.25, 0.75, 1.1, 0.85, 1.4];

    for (let i = 0; i < this.populationSize; i++) {
      const net = new RL2ActorCritic(DEFAULT_RL2_ARCH, seed + i * 977 + 13);
      this.agents.push({
        id: i,
        label: `PBT-${i + 1}`,
        params: net.cloneParams(),
        elo: 1000,
        bestElo: 1000,
        iterations: 0,
        klCoef: 0.2,
        hyperparams: {
          learningRate: clamp(3e-4 * lrMultipliers[i % lrMultipliers.length], 5e-5, 1.5e-3),
          entropyCoef: clamp(0.008 * entMultipliers[i % entMultipliers.length], 0.001, 0.03),
          clipEps: 0.2,
          klTarget: 0.015,
        },
        freezeWarmupRemaining: 0,
        winRateVs: {},
        morphGenes: [0, 0, 0, 0, 0, 0],
        morphology: cloneMorphology(DEFAULT_MORPHOLOGY),
      });
    }
  }

  public seedMorphologies(
    baseProfile?: MorphologyProfile,
    diversify = true,
  ): void {
    const base = cloneMorphology(baseProfile ?? DEFAULT_MORPHOLOGY);
    const baseGenes = encodeMorphologyToGenes(base);
    for (let i = 0; i < this.agents.length; i++) {
      if (i === 0 || !diversify) {
        this.agents[i].morphGenes = [...baseGenes];
        this.agents[i].morphology = diversify
          ? decodeMorphologyFromGenes(baseGenes, true)
          : cloneMorphology(base);
      } else {
        const mutated = mutateMorphologyGenes(
          baseGenes,
          0.28,
          () => this.rng.nextGaussian(),
        );
        this.agents[i].morphGenes = mutated;
        this.agents[i].morphology = decodeMorphologyFromGenes(mutated, true);
      }
    }
  }

  public computeMorphologyHistoryPoint(generation: number): MorphologyHistoryPoint {
    const n = Math.max(1, this.agents.length);
    let hSum = 0;
    let armSum = 0;
    let bulkSum = 0;
    let massSum = 0;
    let delaySum = 0;

    for (const a of this.agents) {
      const m = computeMorphologyMetrics(a.morphology);
      hSum += a.morphology.heightScale;
      armSum += a.morphology.armLengthScale;
      bulkSum += a.morphology.torsoBulk;
      massSum += m.totalMassKg;
      delaySum += a.morphology.reactionDelayMs;
    }

    const best = this.getBestAgent();
    const bestM = computeMorphologyMetrics(best.morphology);

    return {
      generation,
      avgHeight: Number((hSum / n).toFixed(3)),
      avgArmLength: Number((armSum / n).toFixed(3)),
      avgBulk: Number((bulkSum / n).toFixed(3)),
      avgMass: Number((massSum / n).toFixed(1)),
      avgReactionDelayMs: Math.round(delaySum / n),
      champHeight: Number(best.morphology.heightScale.toFixed(3)),
      champArmLength: Number(best.morphology.armLengthScale.toFixed(3)),
      champBulk: Number(best.morphology.torsoBulk.toFixed(3)),
      champMass: Number(bestM.totalMassKg.toFixed(1)),
      champReactionDelayMs: Math.round(best.morphology.reactionDelayMs),
    };
  }

  public resizePopulation(nextSize: number, seed = 3033): void {
    const clamped = clamp(Math.round(nextSize), 1, 6);
    if (clamped === this.populationSize && this.agents.length === clamped) return;

    const best = this.getBestAgent();
    this.populationSize = clamped;

    if (this.agents.length > clamped) {
      // Keep top-performing agents
      this.agents.sort((a, b) => b.elo - a.elo);
      this.agents = this.agents.slice(0, clamped);
      this.agents.forEach((a, idx) => {
        a.id = idx;
        a.label = `PBT-${idx + 1}`;
      });
    } else {
      while (this.agents.length < clamped) {
        const idx = this.agents.length;
        const baseParams = best
          ? new Float32Array(best.params)
          : new RL2ActorCritic(DEFAULT_RL2_ARCH, seed + idx * 131).cloneParams();
        const genes = best
          ? mutateMorphologyGenes(best.morphGenes, 0.14, () => this.rng.nextGaussian())
          : [0, 0, 0, 0, 0, 0];
        this.agents.push({
          id: idx,
          label: `PBT-${idx + 1}`,
          params: baseParams,
          elo: best ? best.elo - 10 : 1000,
          bestElo: best ? best.elo - 10 : 1000,
          iterations: 0,
          klCoef: best ? best.klCoef : 0.2,
          hyperparams: best
            ? this.perturbHyperparams(best.hyperparams)
            : { learningRate: 3e-4, entropyCoef: 0.008, clipEps: 0.2, klTarget: 0.015 },
          freezeWarmupRemaining: 0,
          winRateVs: {},
          morphGenes: genes,
          morphology: best
            ? decodeMorphologyFromGenes(genes, true)
            : cloneMorphology(DEFAULT_MORPHOLOGY),
        });
      }
    }
    this.activeCursor = this.activeCursor % this.agents.length;
  }

  public nextAgentToTrain(singleAgentStage1 = false): PBTAgentState {
    if (singleAgentStage1 && !this.stage1Forked && this.agents.length > 0) {
      return this.agents[0];
    }
    const agent = this.agents[this.activeCursor % this.agents.length];
    this.activeCursor = (this.activeCursor + 1) % this.agents.length;
    return agent;
  }

  /**
   * Auto-Forks a competent Stage-1 single agent (typically Agent 0) across all `P` PBT slots
   * with small hyperparameter (and optional morphology) perturbations for Stage 2+ league self-play.
   */
  public forkAgentToPopulation(
    sourceIndex = 0,
    perturbMorphology = false,
    iteration = 0,
  ): { sourceAgentId: number; forkedIds: number[] } {
    const src = this.agents[clamp(sourceIndex, 0, Math.max(0, this.agents.length - 1))];
    const forkedIds: number[] = [];
    if (!src) {
      this.stage1Forked = true;
      return { sourceAgentId: 0, forkedIds };
    }

    for (let i = 0; i < this.agents.length; i++) {
      const dst = this.agents[i];
      if (dst.id === src.id) continue;
      dst.params = new Float32Array(src.params);
      dst.elo = src.elo;
      dst.bestElo = Math.max(dst.bestElo, src.bestElo);
      dst.klCoef = src.klCoef;
      dst.hyperparams = this.perturbHyperparams(src.hyperparams);
      dst.winRateVs = { ...src.winRateVs };
      dst.freezeWarmupRemaining = 0;
      if (perturbMorphology) {
        const mutatedGenes = mutateMorphologyGenes(
          src.morphGenes,
          0.14,
          () => this.rng.nextGaussian(),
        );
        dst.morphGenes = mutatedGenes;
        dst.morphology = decodeMorphologyFromGenes(mutatedGenes, true);
      } else {
        dst.morphGenes = [...src.morphGenes];
        dst.morphology = cloneMorphology(src.morphology);
      }
      forkedIds.push(dst.id);
    }

    this.stage1Forked = true;
    this.activeCursor = this.agents.length > 1 ? 1 : 0;
    if (forkedIds.length > 0) {
      const sampleDst = this.agents[forkedIds[0]];
      this.lastExploitEvent = {
        iteration,
        replacedAgentId: sampleDst.id,
        sourceAgentId: src.id,
        sourceElo: Math.round(src.elo),
        replacedElo: Math.round(src.elo),
        newLr: sampleDst.hyperparams.learningRate,
        newEntropy: sampleDst.hyperparams.entropyCoef,
        newMorphology: perturbMorphology ? cloneMorphology(sampleDst.morphology) : undefined,
      };
    }
    return { sourceAgentId: src.id, forkedIds };
  }

  public getBestAgent(): PBTAgentState {
    let best = this.agents[0];
    for (let i = 1; i < this.agents.length; i++) {
      if (this.agents[i].elo > best.elo) {
        best = this.agents[i];
      }
    }
    return best;
  }

  public getWorstAgent(): PBTAgentState {
    let worst = this.agents[0];
    for (let i = 1; i < this.agents.length; i++) {
      if (this.agents[i].elo < worst.elo) {
        worst = this.agents[i];
      }
    }
    return worst;
  }

  public recordMatchOutcome(
    agent: PBTAgentState,
    opponentKey: string,
    score: number,
  ): void {
    const prev = agent.winRateVs[opponentKey] ?? 0.5;
    agent.winRateVs[opponentKey] = 0.8 * prev + 0.2 * clamp(score, 0, 1);
  }

  /**
   * Selects a diverse opponent pool for `agent` using Prioritized Fictitious Self-Play (PFSP):
   * weight(opp) = (1 - winRate(agent, opp))^2 + 0.15.
   * Mixes fixed held-out anchor bots, Hall-of-Fame checkpoints, and sibling PBT peers.
   */
  public selectPFSPOpponents(
    agent: PBTAgentState,
    proprioRms: RunningMeanStd,
    contextRms: RunningMeanStd,
    count: number,
    generation: number,
  ): RL2OpponentSpec[] {
    interface Candidate {
      key: string;
      spec: RL2OpponentSpec;
    }

    const pool: Candidate[] = [];
    const bots: HeldOutBotId[] = ['passive', 'aggressive', 'defensive'];
    for (let b = 0; b < bots.length; b++) {
      const botId = bots[b];
      const key = `bot:${botId}`;
      pool.push({
        key,
        spec: {
          kind: 'held_out',
          botId,
          seed: 7100 + generation * 19 + b * 31,
          label:
            botId === 'passive'
              ? 'Passive Bot'
              : botId === 'aggressive'
                ? 'Aggressive Bot'
                : 'Defensive Bot',
          elo: HELD_OUT_ELOS[botId],
          pfspKey: key,
        },
      });
    }

    // Add PBT sibling peers when P > 1 and generation >= 1
    if (this.agents.length > 1 && generation >= 1) {
      for (const peer of this.agents) {
        if (peer.id === agent.id) continue;
        const peerNet = new RL2ActorCritic(DEFAULT_RL2_ARCH, 1, peer.params);
        const key = `pbt:${peer.id}`;
        pool.push({
          key,
          spec: {
            kind: 'rl2',
            policyJson: peerNet.toJSON(proprioRms, contextRms, {
              label: peer.label,
              generation,
              elo: Math.round(peer.elo),
              morphology: cloneMorphology(peer.morphology),
              morphGenes: [...peer.morphGenes],
            }),
            label: peer.label,
            elo: Math.round(peer.elo),
            pfspKey: key,
            morphology: cloneMorphology(peer.morphology),
          },
        });
      }
    }

    // Add top & recent Hall-of-Fame entries
    if (this.hof.length > 0) {
      const topHof = this.hof.slice(-6);
      for (const h of topHof) {
        const key = `hof:${h.id}`;
        pool.push({
          key,
          spec: {
            kind: 'rl2',
            policyJson: h.policyJson,
            label: `HoF G${h.generation}`,
            elo: h.elo,
            pfspKey: key,
            morphology: h.policyJson.metadata?.morphology
              ? cloneMorphology(h.policyJson.metadata.morphology)
              : undefined,
          },
        });
      }
    }

    // Compute PFSP weights = (1 - winRate)^2 + 0.15
    const weights: number[] = pool.map((c) => {
      const wr = agent.winRateVs[c.key] ?? 0.5;
      const pfsp = (1 - wr) * (1 - wr) + 0.15;
      // Slightly boost scripted anchors during early warm-start (< gen 2)
      if (generation < 2 && c.key.startsWith('bot:')) {
        return pfsp * 1.4;
      }
      return pfsp;
    });

    const totalW = weights.reduce((acc, w) => acc + w, 0);
    const chosen: RL2OpponentSpec[] = [];

    for (let k = 0; k < count; k++) {
      let r = this.rng.next() * totalW;
      let picked = pool[0].spec;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          picked = pool[i].spec;
          break;
        }
      }
      chosen.push(picked);
    }

    return chosen;
  }

  public addHoFSnapshot(entry: RL2HoFEntry, maxEntries = 18): void {
    this.hof.push(entry);
    if (this.hof.length <= maxEntries) return;
    // Keep top 6 by Elo and most recent entries
    const protectedIds = new Set<string>();
    const byElo = [...this.hof].sort((a, b) => b.elo - a.elo);
    for (let i = 0; i < Math.min(6, byElo.length); i++) {
      protectedIds.add(byElo[i].id);
    }
    const idx = this.hof.findIndex((h) => !protectedIds.has(h.id));
    if (idx >= 0) this.hof.splice(idx, 1);
    else this.hof.shift();
  }

  private perturbHyperparams(src: PBTHyperparams): PBTHyperparams {
    const jitter = () => (this.rng.next() < 0.5 ? 0.8 : 1.25);
    return {
      learningRate: clamp(src.learningRate * jitter(), 5e-5, 1.5e-3),
      entropyCoef: clamp(src.entropyCoef * jitter(), 0.001, 0.03),
      clipEps: clamp(src.clipEps * (this.rng.next() < 0.5 ? 0.9 : 1.1), 0.1, 0.3),
      klTarget: clamp(src.klTarget * jitter(), 0.006, 0.035),
    };
  }

  /**
   * Periodic PBT exploit/explore step (every `exploitInterval = 8` global iterations).
   * Replaces the lowest-Elo member with a clone of the top-Elo member + perturbed hyperparameters,
   * optional 6D budget-enforced morphology mutation (`coEvolveMorphology`), and optional 2-iteration
   * `Enc-only` warm-up.
   */
  public maybeExploitAndExplore(
    globalIteration: number,
    enableEncOnlyWarmup = true,
    coEvolveMorphology = false,
  ): PBTExploitEvent | null {
    if (this.agents.length < 2) return null;
    if (globalIteration <= 0 || globalIteration % this.exploitInterval !== 0) {
      return null;
    }

    const best = this.getBestAgent();
    const worst = this.getWorstAgent();
    if (best.id === worst.id) return null;

    const replacedElo = worst.elo;
    worst.params.set(best.params);
    worst.elo = best.elo - 5;
    worst.klCoef = best.klCoef;
    worst.hyperparams = this.perturbHyperparams(best.hyperparams);
    worst.freezeWarmupRemaining = enableEncOnlyWarmup ? 2 : 0;

    let newMorphology: MorphologyProfile | undefined;
    if (coEvolveMorphology) {
      const mutatedGenes = mutateMorphologyGenes(
        best.morphGenes,
        0.12,
        () => this.rng.nextGaussian(),
      );
      worst.morphGenes = mutatedGenes;
      worst.morphology = decodeMorphologyFromGenes(mutatedGenes, true);
      newMorphology = cloneMorphology(worst.morphology);
    }

    const ev: PBTExploitEvent = {
      iteration: globalIteration,
      replacedAgentId: worst.id,
      sourceAgentId: best.id,
      sourceElo: Math.round(best.elo),
      replacedElo: Math.round(replacedElo),
      newLr: worst.hyperparams.learningRate,
      newEntropy: worst.hyperparams.entropyCoef,
      newMorphology,
    };
    this.lastExploitEvent = ev;
    return ev;
  }

  public toJSON(): PBTManagerJSON {
    return {
      populationSize: this.populationSize,
      exploitInterval: this.exploitInterval,
      activeCursor: this.activeCursor,
      stage1Forked: this.stage1Forked,
      agents: this.agents.map((a) => ({
        id: a.id,
        label: a.label,
        weights: Array.from(a.params),
        elo: a.elo,
        bestElo: a.bestElo,
        iterations: a.iterations,
        klCoef: a.klCoef,
        hyperparams: { ...a.hyperparams },
        freezeWarmupRemaining: a.freezeWarmupRemaining,
        winRateVs: { ...a.winRateVs },
        morphGenes: [...a.morphGenes],
        morphology: cloneMorphology(a.morphology),
      })),
      hof: this.hof.slice(-16),
    };
  }

  public static fromJSON(json: PBTManagerJSON, seed = 2025): PBTManager {
    const mgr = new PBTManager(
      json.populationSize,
      seed,
      json.exploitInterval ?? 8,
    );
    mgr.activeCursor = json.activeCursor ?? 0;
    mgr.stage1Forked = Boolean(json.stage1Forked);
    if (Array.isArray(json.agents) && json.agents.length > 0) {
      mgr.agents = json.agents.map((sa, idx) => {
        const morph = sa.morphology
          ? cloneMorphology(sa.morphology)
          : cloneMorphology(DEFAULT_MORPHOLOGY);
        const genes =
          Array.isArray(sa.morphGenes) && sa.morphGenes.length === 6
            ? [...sa.morphGenes]
            : encodeMorphologyToGenes(morph);
        return {
          id: sa.id ?? idx,
          label: sa.label ?? `PBT-${idx + 1}`,
          params: new Float32Array(sa.weights),
          elo: sa.elo ?? 1000,
          bestElo: sa.bestElo ?? sa.elo ?? 1000,
          iterations: sa.iterations ?? 0,
          klCoef: sa.klCoef ?? 0.2,
          hyperparams: { ...sa.hyperparams },
          freezeWarmupRemaining: sa.freezeWarmupRemaining ?? 0,
          winRateVs: { ...(sa.winRateVs ?? {}) },
          morphGenes: genes,
          morphology: morph,
        };
      });
      mgr.populationSize = mgr.agents.length;
    }
    if (Array.isArray(json.hof)) {
      mgr.hof = json.hof.slice(-16);
    }
    return mgr;
  }
}
