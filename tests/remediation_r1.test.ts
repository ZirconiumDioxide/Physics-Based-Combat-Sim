import { describe, expect, it } from 'vitest';
import {
  computeScaledHumanoidSpecs,
  HUMANOID_JOINTS,
  HUMANOID_PARTS,
} from '../src/sim/humanoid';
import {
  clampMorphology,
  cloneMorphology,
  computeMorphologyMetrics,
  computeWolffsLawBoneFragility,
  decodeMorphologyFromGenes,
  DEFAULT_MORPHOLOGY,
  encodeMorphologyToGenes,
  getMorphologyBounds,
  HUMAN_REACTION_DELAY_BOUNDS,
  MORPHOLOGY_PRESETS,
} from '../src/sim/morphology';
import { quatConjugate, quatMultiply, rotateVec3ByQuat } from '../src/sim/math';
import type { Action, AgentController, Observation, WeaponPresetId } from '../src/sim/types';
import { getArena } from '../src/sim/arenas';
import { CombatWorld, PHYSICS_HZ } from '../src/sim/world';

class QuietStandController implements AgentController {
  public readonly name = 'QuietStand';
  private readonly yaw: number;
  constructor(yaw: number) {
    this.yaw = yaw;
  }
  public reset(): void {}
  public decide(_obs: Observation, _dt: number): Action {
    return {
      moveVelocityXZ: { x: 0, y: 0, z: 0 },
      facingYaw: this.yaw,
      pelvisHeightOffset: 0,
      torsoLeanPitch: 0.04,
      torsoTwistYaw: 0,
      torsoLateralBend: 0,
      jointTargets: {
        shoulderR: { eulerXYZ: { x: -0.78, y: 0.16, z: -0.2 } },
        elbowR: { eulerXYZ: { x: -1.12, y: 0, z: 0 } },
        wristR: { eulerXYZ: { x: 0.12, y: 0, z: 0 } },
        shoulderL: { eulerXYZ: { x: -0.58, y: -0.22, z: 0.22 } },
        elbowL: { eulerXYZ: { x: -1.2, y: 0, z: 0 } },
      },
      intentLabel: 'Quiet Guard',
      isAttacking: false,
      attackPhase: 'idle',
      guardPose: 'pflug',
    };
  }
}

describe('Remediation R1: Modeling Charter Dossier I Rulings 1.1, 1.2, 1.4, and 1.7', () => {
  it('Ruling 1.1: Grounded human reaction latency (160–320ms), clean BMR, Wolff’s Law bone scaling, explicit superhumanOverride, and accurate gene round-trip', () => {
    const humanPresetIds = [
      'standard_human',
      'tall_outfighter',
      'stocky_brawler',
      'glass_prodigy',
      'sluggish_juggernaut',
    ] as const;

    for (const id of humanPresetIds) {
      const p = MORPHOLOGY_PRESETS[id].profile;
      expect(Boolean(p.superhumanOverride)).toBe(false);
      expect(p.reactionDelayMs).toBeGreaterThanOrEqual(HUMAN_REACTION_DELAY_BOUNDS.min);
      expect(p.reactionDelayMs).toBeLessThanOrEqual(HUMAN_REACTION_DELAY_BOUNDS.max);
    }

    // Ogre explicitly opts into superhumanOverride
    expect(MORPHOLOGY_PRESETS.ogre.profile.superhumanOverride).toBe(true);

    // clampMorphology enforces grounded 160ms floor by default, unlocks 40ms only when superhumanOverride === true
    const clampedHuman = clampMorphology({
      ...DEFAULT_MORPHOLOGY,
      superhumanOverride: false,
      reactionDelayMs: 65,
    });
    expect(clampedHuman.reactionDelayMs).toBe(160);

    const clampedSuper = clampMorphology({
      ...DEFAULT_MORPHOLOGY,
      superhumanOverride: true,
      reactionDelayMs: 65,
    });
    expect(clampedSuper.reactionDelayMs).toBe(65);
    expect(getMorphologyBounds(false).reactionDelayMs.min).toBe(160);
    expect(getMorphologyBounds(true).reactionDelayMs.min).toBe(40);

    // Zero coupling between reactionDelayMs and metabolicCostRate
    const fastHuman = { ...cloneMorphology(DEFAULT_MORPHOLOGY), reactionDelayMs: 160 };
    const slowHuman = { ...cloneMorphology(DEFAULT_MORPHOLOGY), reactionDelayMs: 320 };
    const mFast = computeMorphologyMetrics(fastHuman);
    const mSlow = computeMorphologyMetrics(slowHuman);
    expect(mFast.metabolicCostRate).toBeCloseTo(mSlow.metabolicCostRate, 8);
    expect(mFast.basalWatts).toBeCloseTo(mSlow.basalWatts, 8);

    // Wolff's Law bone fragility: determined strictly by torsoBulk & heightScale (NOT reaction speed g[5])
    const gFast = decodeMorphologyFromGenes([0.1, 0, 0, 0.25, 0.1, 1.0], false);
    const gSlow = decodeMorphologyFromGenes([0.1, 0, 0, 0.25, 0.1, -1.0], false);
    expect(gFast.reactionDelayMs).toBeLessThan(gSlow.reactionDelayMs);
    expect(gFast.boneFragility).toBeCloseTo(gSlow.boneFragility, 8);
    expect(gFast.boneFragility).toBeCloseTo(
      computeWolffsLawBoneFragility(gFast.torsoBulk, gFast.heightScale),
      6,
    );

    // Heavier/bulkier frame must have strictly lower boneFragility (stronger bones) than slender frame
    const slenderFrag = computeWolffsLawBoneFragility(0.85, 0.95);
    const bulkyFrag = computeWolffsLawBoneFragility(1.25, 1.05);
    expect(bulkyFrag).toBeLessThan(slenderFrag);

    // Accurate encodeMorphologyToGenes -> decodeMorphologyFromGenes round-trip (< 0.05 error)
    const roundTripPresets = [
      'standard_human',
      'tall_outfighter',
      'stocky_brawler',
      'glass_prodigy',
    ] as const;
    for (const id of roundTripPresets) {
      const orig = MORPHOLOGY_PRESETS[id].profile;
      const genes = encodeMorphologyToGenes(orig);
      const decoded = decodeMorphologyFromGenes(genes, true);
      expect(Math.abs(decoded.heightScale - orig.heightScale)).toBeLessThan(0.05);
      expect(Math.abs(decoded.armLengthScale - orig.armLengthScale)).toBeLessThan(0.05);
      expect(Math.abs(decoded.legLengthScale - orig.legLengthScale)).toBeLessThan(0.05);
      expect(Math.abs(decoded.torsoBulk - orig.torsoBulk)).toBeLessThan(0.05);
      expect(Math.abs(decoded.muscleStrengthScale - orig.muscleStrengthScale)).toBeLessThan(0.05);
      expect(Math.abs(decoded.reactionDelayMs - orig.reactionDelayMs)).toBeLessThan(8);
    }
  });

  it('Ruling 1.2: Height-invariant BMI mass scaling and Galileo square-cube CSA torque vs inertia scaling', () => {
    const baseBmi = (() => {
      const m = computeMorphologyMetrics(DEFAULT_MORPHOLOGY);
      return m.totalMassKg / (m.heightMeters * m.heightMeters);
    })();

    // Varying heightScale at constant torsoBulk = 1.0 keeps BMI invariant
    for (const h of [0.82, 0.92, 1.0, 1.12, 1.25]) {
      const p = { ...cloneMorphology(DEFAULT_MORPHOLOGY), heightScale: h, torsoBulk: 1.0 };
      const m = computeMorphologyMetrics(p);
      const bmi = m.totalMassKg / (m.heightMeters * m.heightMeters);
      expect(bmi).toBeCloseTo(baseBmi, 3);
    }

    // Galileo square-cube law: Ogre has far higher raw shoulder torque than Standard Human,
    // yet lower peak angular acceleration (tau / I) due to massive rotational inertia!
    const humanSpecs = computeScaledHumanoidSpecs(MORPHOLOGY_PRESETS.standard_human.profile);
    const ogreSpecs = computeScaledHumanoidSpecs(MORPHOLOGY_PRESETS.ogre.profile);

    const humanShoulderTorque = humanSpecs.jointSpecs.shoulderR.maxTorque;
    const ogreShoulderTorque = ogreSpecs.jointSpecs.shoulderR.maxTorque;
    expect(ogreShoulderTorque).toBeGreaterThan(humanShoulderTorque * 2.5);

    const humanAngAccelProxy =
      humanShoulderTorque / humanSpecs.partInertiaRatios.upperArmR;
    const ogreAngAccelProxy =
      ogreShoulderTorque / ogreSpecs.partInertiaRatios.upperArmR;
    expect(ogreAngAccelProxy).toBeLessThan(humanAngAccelProxy * 0.85);
  });

  it('Ruling 1.4: 18-part articulated rig (abdomen, chest, clavicleL/R), 2H clavicle protraction, and unconscious passive ligaments', async () => {
    expect(HUMANOID_PARTS.length).toBe(18);
    expect(HUMANOID_JOINTS.length).toBe(17);

    const baseMass = HUMANOID_PARTS.reduce((acc, p) => acc + p.mass, 0);
    expect(baseMass).toBeCloseTo(75.3, 1);

    const world = await CombatWorld.create({
      rulesetId: 'hema_blossfechten',
      arenaId: 'flat_duel',
      redLoadout: 'longsword',
      blueLoadout: 'spear',
      seed: 9501,
    });
    world.setAutoResetOnBoutEnd(false);

    const red = world.getFighterRig('red');
    const blue = world.getFighterRig('blue');
    expect(Object.keys(red.parts).length).toBe(18);
    expect(Object.keys(red.joints).length).toBe(17);
    expect(red.parts.abdomen).toBeDefined();
    expect(red.parts.chest).toBeDefined();
    expect(red.parts.clavicleL).toBeDefined();
    expect(red.parts.clavicleR).toBeDefined();
    expect(red.joints.thoracicSpine).toBeDefined();
    expect(red.joints.clavicleL).toBeDefined();
    expect(red.joints.clavicleR).toBeDefined();

    // Run 3 seconds of active 2H Longsword vs Spear combat with zero NaN and live clavicle protraction
    let sawClavicleProtraction = false;
    for (let step = 0; step < PHYSICS_HZ * 3; step++) {
      world.stepPhysicsSubstep();
      for (const rig of [red, blue]) {
        for (const body of Object.values(rig.parts)) {
          const p = body.translation();
          expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
        }
      }
      // Check clavicleL rotates forward relative to chest during 2H grip
      const qRelClav = quatMultiply(
        quatConjugate(red.parts.chest.rotation()),
        red.parts.clavicleL.rotation(),
      );
      const clavLeftInChest = rotateVec3ByQuat({ x: 1, y: 0, z: 0 }, qRelClav);
      if (clavLeftInChest.z > 0.04) {
        sawClavicleProtraction = true;
      }
    }
    expect(sawClavicleProtraction).toBe(true);

    // Passive anatomical ligaments on thoracicSpine & clavicles stay bounded when unconscious (zero muscle torque)
    red.physiology.cnsKnockout = true;
    red.physiology.consciousness = 0;
    red.parts.chest.setAngvel({ x: 14, y: 8, z: 10 }, true);
    red.parts.clavicleL.setAngvel({ x: 10, y: 12, z: 10 }, true);

    let maxThoracicTilt = 0;
    for (let step = 0; step < PHYSICS_HZ * 1.5; step++) {
      world.stepPhysicsSubstep();
      const qRelThor = quatMultiply(
        quatConjugate(red.parts.abdomen.rotation()),
        red.parts.chest.rotation(),
      );
      const chestUpInAbd = rotateVec3ByQuat({ x: 0, y: 1, z: 0 }, qRelThor);
      const tilt = Math.acos(Math.max(-1, Math.min(1, chestUpInAbd.y)));
      expect(Number.isFinite(tilt)).toBe(true);
      maxThoracicTilt = Math.max(maxThoracicTilt, tilt);
    }
    // Thoracic spine passive ligament barrier prevents extreme folding even at zero muscle torque
    expect(maxThoracicTilt).toBeLessThan(1.05);
    world.dispose();
  }, 25_000);

  it('Ruling 1.7: Frame-0 ready-stance FK places soles at floorY + 0.005m, knees bent, guard raised, and zero spawn vertical pop', async () => {
    const weapons: WeaponPresetId[] = ['arming_sword', 'longsword', 'spear'];
    for (const weapon of weapons) {
      const world = await CombatWorld.create(
        {
          rulesetId: 'hema_blossfechten',
          arenaId: 'flat_duel',
          redLoadout: weapon,
          blueLoadout: 'arming_sword',
          seed: 9601,
        },
        {
          red: new QuietStandController(Math.PI * 0.5),
          blue: new QuietStandController(-Math.PI * 0.5),
        },
      );
      world.setAutoResetOnBoutEnd(false);

      const floorY = getArena('flat_duel').floorY;
      const red = world.getFighterRig('red');

      // Compute exact frame-0 lowest foot sole Y across both feet
      let minFootSoleY = Infinity;
      for (const fPart of ['footL', 'footR'] as const) {
        const b = red.parts[fPart];
        const pos = b.translation();
        const rot = b.rotation();
        const he = red.partSpecs[fPart].halfExtents!;
        const ux = rotateVec3ByQuat({ x: he.x, y: 0, z: 0 }, rot);
        const uy = rotateVec3ByQuat({ x: 0, y: he.y, z: 0 }, rot);
        const uz = rotateVec3ByQuat({ x: 0, y: 0, z: he.z }, rot);
        const low = pos.y - (Math.abs(ux.y) + Math.abs(uy.y) + Math.abs(uz.y));
        if (low < minFootSoleY) minFootSoleY = low;
      }

      // Frame 0: lowest foot sole sits at floorY + 0.005m (within 3mm)
      expect(minFootSoleY).toBeGreaterThanOrEqual(floorY + 0.002);
      expect(minFootSoleY).toBeLessThanOrEqual(floorY + 0.008);

      // Frame 0: knees are bent in ready stance (> 0.12 rad flexion)
      const qRelKneeR = quatMultiply(
        quatConjugate(red.parts.thighR.rotation()),
        red.parts.shinR.rotation(),
      );
      const shinDownInThigh = rotateVec3ByQuat({ x: 0, y: -1, z: 0 }, qRelKneeR);
      const kneeFlexion = Math.acos(Math.max(-1, Math.min(1, -shinDownInThigh.y)));
      expect(kneeFlexion).toBeGreaterThan(0.12);

      // Frame 0: hands & weapon raised clear of floor in martial guard
      expect(red.parts.handR.translation().y).toBeGreaterThan(floorY + 0.85);

      // Zero vertical pop over first 60 physics substeps (0.25s)
      const pelvisY0 = red.parts.pelvis.translation().y;
      let maxPelvisY = pelvisY0;
      let maxUpVel = 0;
      for (let step = 0; step < 60; step++) {
        world.stepPhysicsSubstep();
        const py = red.parts.pelvis.translation().y;
        const vy = red.parts.pelvis.linvel().y;
        if (py > maxPelvisY) maxPelvisY = py;
        if (vy > maxUpVel) maxUpVel = vy;
      }
      expect(maxPelvisY - pelvisY0).toBeLessThan(0.06);
      expect(maxUpVel).toBeLessThan(0.65);

      world.dispose();
    }
  }, 20_000);
});
