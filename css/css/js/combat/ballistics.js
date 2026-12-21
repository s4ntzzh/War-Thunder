export const ModuleState = { OK: 'OK', YELLOW: 'YELLOW', ORANGE: 'ORANGE', BLACK: 'BLACK' };
export const ModuleHex = { OK: 0x64748b, YELLOW: 0xeab308, ORANGE: 0xf97316, BLACK: 0x0f172a };

export class BallisticsEngine {
  static gravity = 9.81;

  static calcEffectiveArmor(thicknessMm, hitNormal, shellDir) {
    const incoming = shellDir.clone().normalize().negate();
    const cosTheta = Math.max(0.05, Math.min(1, incoming.dot(hitNormal.clone().normalize())));
    return {
      effectiveMm: thicknessMm / cosTheta,
      angleDeg: (Math.acos(cosTheta) * 180) / Math.PI
    };
  }

  static resolveHit(shell, armorMeta, target) {
    const { effectiveMm, angleDeg } = this.calcEffectiveArmor(
      armorMeta.thicknessMm,
      shell.hitNormal,
      shell.velocity
    );
    const penAtRange = shell.basePenMm * Math.max(0.4, 1 - (shell.distance / 4000) * 0.35);

    if (angleDeg >= shell.ricochetAngleDeg) {
      return { outcome: 'RICOCHETE', penAtRange, effectiveMm, hits: [] };
    }
    if (penAtRange < effectiveMm) {
      return { outcome: 'NAO_PENETROU', penAtRange, effectiveMm, hits: [] };
    }

    const residual = Math.max(0, penAtRange - effectiveMm);
    const spallDmg = (shell.type === 'APHE' ? 45 : shell.type === 'HE' ? 35 : 28) + Math.min(70, residual * 0.2);
    const hits = [];

    for (const mod of target.modules) {
      if (mod.state === ModuleState.BLACK || Math.random() > 0.6) continue;
      mod.hp = Math.max(0, mod.hp - spallDmg);
      const ratio = mod.hp / mod.maxHp;
      mod.state = ratio === 0 ? ModuleState.BLACK : ratio <= 0.35 ? ModuleState.ORANGE : ratio <= 0.85 ? ModuleState.YELLOW : ModuleState.OK;
      if (mod.mesh) mod.mesh.material.color.setHex(ModuleHex[mod.state]);
      hits.push({ name: mod.name, state: mod.state, type: mod.type });

      if (mod.type === 'AMMO_RACK' && mod.state === ModuleState.BLACK) {
        const chance = Math.min(0.95, Math.max(0.25, target.ammoCount / 30));
        if (Math.random() <= chance) {
          target.destroyed = true;
          target.killReason = 'Explosão do Ammo Rack';
        }
      }
    }

    const crewAlive = target.modules.filter((m) => m.isCrew && m.state !== ModuleState.BLACK).length;
    if (crewAlive < 2) {
      target.destroyed = true;
      target.killReason = 'Tripulação incapacitada';
    }

    return { outcome: 'PENETRACAO', penAtRange, effectiveMm, hits };
  }
}
