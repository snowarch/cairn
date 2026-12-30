// What Path of Building calls each number and each warning, in the language of the interface.
import { t, isSpanish } from './i18n.js'

const STATS = {
  AverageHit: 'Golpe promedio', AverageDamage: 'Daño promedio', Speed: 'Usos por segundo', HitSpeed: 'Golpes por segundo', PreEffectiveCritChance: 'Prob. de crítico', CritChance: 'Prob. de crítico efectiva', CritMultiplier: 'Daño crítico', HitChance: 'Prob. de acierto',
  TotalDPS: 'DPS de golpes', TotalDot: 'DPS de daño en el tiempo', TotalDotDPS: 'DPS de daño en el tiempo', WithDotDPS: 'DPS total', CombinedDPS: 'DPS total', BleedDPS: 'DPS de sangrado', BleedDamage: 'Daño por sangrado', IgniteDPS: 'DPS de ignición', IgniteDamage: 'Daño por ignición', PoisonDPS: 'DPS de veneno', PoisonDamage: 'Daño por veneno',
  WithBleedDPS: 'DPS con sangrado', WithIgniteDPS: 'DPS con ignición', WithPoisonDPS: 'DPS con veneno', Cooldown: 'Enfriamiento', Duration: 'Duración', DurationSecondary: 'Duración secundaria', AuraDuration: 'Duración del aura', AreaOfEffectRadiusMetres: 'Radio', ProjectileCount: 'Proyectiles', ProjectileSpeedMod: 'Velocidad de proyectil', PierceCountString: 'Perforación', ReloadTime: 'Recarga',
  CurseEffectMod: 'Efecto de maldición', ActiveMinionLimit: 'Límite de esbirros', StoredUses: 'Usos guardados', ManaCost: 'Costo de maná', ManaPerSecondCost: 'Maná por segundo', LifeCost: 'Costo de vida', ESCost: 'Costo de escudo', WardCost: 'Costo de guarda', CombinedAvg: 'Daño total',
  Str: 'Fuerza', Dex: 'Destreza', Int: 'Inteligencia', ReqStr: 'Fuerza requerida', ReqDex: 'Destreza requerida', ReqInt: 'Inteligencia requerida', TotalEHP: 'Vida efectiva',
  PhysicalMaximumHitTaken: 'Golpe físico máximo', FireMaximumHitTaken: 'Golpe de fuego máximo', ColdMaximumHitTaken: 'Golpe de frío máximo', LightningMaximumHitTaken: 'Golpe elemental máximo', ChaosMaximumHitTaken: 'Golpe de caos máximo',
  Life: 'Vida', LifeUnreserved: 'Vida sin reservar', LifeUnreservedPercent: 'Vida sin reservar', LifeRecoverable: 'Vida recuperable', LifeRegenRecovery: 'Regeneración de vida', LifeLeechGainRate: 'Robo de vida', LifeLeechGainPerHit: 'Robo de vida por golpe', NetLifeRegen: 'Vida neta por segundo',
  Mana: 'Maná', ManaUnreserved: 'Maná sin reservar', ManaUnreservedPercent: 'Maná sin reservar', ManaRegenRecovery: 'Regeneración de maná', ManaLeechGainRate: 'Robo de maná', ManaLeechGainPerHit: 'Robo de maná por golpe', NetManaRegen: 'Maná neto por segundo', TotalNetRegen: 'Recuperación neta', TotalBuildDegen: 'Degeneración',
  EnergyShield: 'Escudo de energía', EnergyShieldRecoveryCap: 'Escudo recuperable', EnergyShieldRegenRecovery: 'Regeneración de escudo', EnergyShieldLeechGainRate: 'Robo de escudo', NetEnergyShieldRegen: 'Escudo neto por segundo', Ward: 'Guarda rúnica', WardRegenRecovery: 'Regeneración de guarda', NetWardRegen: 'Guarda neta por segundo',
  Spirit: 'Espíritu', SpiritUnreserved: 'Espíritu libre', SpiritUnreservedPercent: 'Espíritu libre', Evasion: 'Evasión', EvadeChance: 'Prob. de evadir', MeleeEvadeChance: 'Evadir cuerpo a cuerpo', ProjectileEvadeChance: 'Evadir proyectiles', SpellEvadeChance: 'Evadir hechizos', SpellProjectileEvadeChance: 'Evadir proyectiles mágicos', DeflectChance: 'Prob. de desvío', DeflectionRating: 'Desvío',
  Armour: 'Armadura', PhysicalDamageReduction: 'Reducción física', EffectiveBlockChance: 'Bloqueo', EffectiveSpellBlockChance: 'Bloqueo de hechizos', FireResist: 'Resistencia al fuego', ColdResist: 'Resistencia al frío', LightningResist: 'Resistencia al rayo', ChaosResist: 'Resistencia al caos',
  FireResistOverCap: 'Fuego de sobra', ColdResistOverCap: 'Frío de sobra', LightningResistOverCap: 'Rayo de sobra', ChaosResistOverCap: 'Caos de sobra', EffectiveMovementSpeedMod: 'Movimiento', MovementSpeedWhileUsingSkill: 'Movimiento al usarla', LootRarity: 'Rareza de ítems', LootQuantity: 'Cantidad de ítems', RageRegenRecovery: 'Regeneración de furia', PresenceRadiusMetres: 'Presencia',
}
export const statName = change => (isSpanish() && STATS[change.stat]) || change.label

const RESOURCES = { Spirit: 'espíritu', Life: 'vida', Mana: 'maná', 'Energy Shield': 'escudo de energía' }
const WARNINGS = [
  [/^Your unreserved (.+) is negative/, m => `Reservás más ${RESOURCES[m[1]] ?? m[1]} del que tenés`],
  [/^You have too many passive points/, () => 'Usás más puntos de pasivas de los que tenés'], [/^You have too many ascendancy points/, () => 'Usás más puntos de ascendencia de los que tenés'],
  [/^Enabled charms exceed available charm slots \((\d+) enabled, (\d+)/, m => `${m[1]} charms puestos y lugar para ${m[2]}`],
  [/^You are exceeding (?:jewel|augment) limit with(?:: | the jewel )(.+)/, m => `Superás el límite de ${m[1]}`],
  [/^You have too many gems in your (.+) socket group/, m => `Demasiadas gemas en ${m[1]}`], [/^You have too many (.+) lineage support gems allocated\. Max allowed is (\d+)/, m => `Demasiados supports de linaje ${m[1]} (máximo ${m[2]})`],
  [/^You have too many gem groups allocated\. Max allowed is (\d+)/, m => `Demasiadas habilidades (máximo ${m[1]})`],
  [/^You do not have enough (?:Unreserved )?(.+?)%? to use: (.+)/i, m => `No te alcanza ${RESOURCES[m[1]] ?? m[1]} para ${m[2]}`],
]
export function warning(text) {
  if (isSpanish()) for (const [pattern, say] of WARNINGS) { const m = text.match(pattern); if (m) return say(m) }
  return text
}
/* The conditions of a fight. What the game names stays as the game names it. */
const SECTIONS = { General: 'General', 'Skill Options': 'De tus habilidades', 'When In Combat': 'Tu personaje', 'For Effective DPS': 'El enemigo', 'Enemy Stats': 'Números del enemigo', 'Map Modifiers and Player Debuffs': 'Mapa y maldiciones', 'Custom Modifiers': 'Modificadores propios' }
export const sectionName = title => (isSpanish() && SECTIONS[title]) || title
const CONDITIONS = {
  'Elemental Resistance penalty': 'Penalidad de resistencias', 'Enemy Corpse Life': 'Vida del cadáver', 'Ailment calculation mode': 'Cálculo de ailments', 'Cooldown calculation mode': 'Cálculo de cooldown', 'EHP calc unlucky': 'Suerte al calcular la vida efectiva', 'Boosted calc mode': 'Cálculo de golpes potenciados',
  'Ignore Jewel Limits': 'Ignorar límites de joyas', 'Time spent stationary': 'Segundos quieto', 'Are you always moving': 'Siempre en movimiento', 'Guard': 'Guard', 'Is a Companion in your Presence': 'Companion en tu presencia', 'Used a Mana Flask in past 8 Seconds': 'Flask de maná en los últimos 8 s',
  'Distance to enemy': 'Distancia al enemigo', 'Enemy Level': 'Nivel del enemigo', 'Is the enemy a Boss': 'Tipo de enemigo', 'Delirious Effect': 'Efecto de Delirious', 'Enemy Phys. Damage Reduction': 'Reducción física', 'Enemy Max Resistance is always 75%': 'Resistencia máxima siempre 75%',
  'Enemy Block Chance': 'Bloqueo', 'Enemy Base Evasion': 'Evasión base', 'Enemy Base Armour': 'Armadura base', 'Boss Skill Preset': 'Ataque del jefe', 'Enemy Damage Type': 'Tipo de daño', 'Enemy attack / cast time in ms': 'Tiempo de ataque en ms', 'Enemy critical strike chance': 'Prob. de crítico', 'Enemy critical strike multiplier': 'Daño crítico',
}
const ELEMENT = { Physical: 'físico', Lightning: 'rayo', Cold: 'frío', Fire: 'fuego', Chaos: 'caos' }
const PATTERNS = [
  [/^Enemy (\w+) Resistance$/, m => `Resistencia: ${ELEMENT[m[1]]}`], [/^Enemy Skill (\w+) Damage$/, m => `Daño: ${ELEMENT[m[1]]}`], [/^Enemy Skill (\w+) (?:Pen|Overwhelm)$/, m => `Penetración: ${ELEMENT[m[1]]}`],
  [/^Are you always on (.+)$/, m => `Siempre en ${m[1]}`], [/^Do you have a (.+) active$/, m => `${m[1]} activo`], [/^Do you have (.+)$/, m => `Con ${m[1]}`], [/^Do you use (.+)$/, m => `Usás ${m[1]}`], [/^Is the enemy (.+)$/, m => m[1][0].toUpperCase() + m[1].slice(1)],
  [/^Are you (?:in |on )?(.+)$/, m => m[1]], [/^Have you (?:been )?(.+?) Recently$/i, m => `${m[1]} hace poco`], [/^# of (.+)$/, m => `Cantidad: ${m[1]}`], [/^(.+) recently$/i, m => `${m[1]} hace poco`],
]
export function conditionName(label) {
  if (!isSpanish()) return label
  if (CONDITIONS[label]) return CONDITIONS[label]
  for (const [pattern, say] of PATTERNS) { const m = label.match(pattern); if (m) return say(m) }
  return label
}
export { t }
