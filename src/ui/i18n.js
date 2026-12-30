// Interface words. Names of the game (items, skills, stats) always stay as the game writes them in English.
const words = {
  // navigation
  character: ['Character', 'Personaje'], tree: ['Passives', 'Pasivas'], skills: ['Skills', 'Habilidades'], upgrades: ['Upgrades', 'Mejoras'],
  compare: ['Compare', 'Comparar'], market: ['Market', 'Mercado'], codex: ['Codex', 'Códice'], session: ['Session', 'Sesión'],
  search: ['Search', 'Buscar'], price: ['Price an item', 'Preciar ítem'], settings: ['Settings', 'Ajustes'], builds: ['Builds', 'Builds'],
  // rail
  damage: ['Damage', 'Daño'], perHit: ['per hit', 'por golpe'], perSecond: ['per second', 'por segundo'], defence: ['Defence', 'Defensa'], ehp: ['Effective life', 'Vida efectiva'],
  life: ['Life', 'Vida'], mana: ['Mana', 'Maná'], es: ['Energy Shield', 'Escudo de energía'], ward: ['Runic Ward', 'Guarda rúnica'], spirit: ['Spirit', 'Espíritu'],
  resist: ['Resistances', 'Resistencias'], armour: ['Armour', 'Armadura'], evasion: ['Evasion', 'Evasión'], evade: ['Evade', 'Evadir'], block: ['Block', 'Bloqueo'], deflect: ['Deflect', 'Desvío'], move: ['Movement', 'Movimiento'],
  crit: ['Critical chance', 'Prob. de crítico'], critBonus: ['Critical damage', 'Daño crítico'], speed: ['Uses per second', 'Usos por segundo'], cost: ['Mana cost', 'Costo de maná'], hitChance: ['Hit chance', 'Prob. de acierto'],
  hitTaken: ['Largest hit survived', 'Golpe máximo'], regen: ['Regeneration', 'Regeneración'], rarity: ['Item rarity', 'Rareza de ítems'], stun: ['Stun threshold', 'Umbral de aturdimiento'],
  offence: ['Offence', 'Ofensiva'], reserved: ['free', 'libre'], conditions: ['Combat conditions', 'Condiciones de combate'], more: ['More', 'Más'],
  against: ['vs. start', 'vs. inicio'], pin: ['Compare from here', 'Comparar desde acá'], revert: ['Back to the start', 'Volver al inicio'],
  // items
  worth: ['Gives', 'Aporta'], better: ['Find better', 'Buscar mejor'], similar: ['Similar on trade', 'Parecidos en trade'], empty: ['Empty', 'Vacío'], quality: ['Quality', 'Calidad'], requires: ['Requires', 'Requiere'],
  level: ['Level', 'Nivel'], itemLevel: ['Item Level', 'Nivel de ítem'], jewels: ['Jewels', 'Joyas'], corrupted: ['Corrupted', 'Corrupted'], unsupported: ['Not simulated', 'No se simula'], charges: ['Charges', 'Cargas'],
  remove: ['Remove', 'Quitar'], equip: ['Try it on', 'Probarlo'], replaces: ['instead of', 'en lugar de'], copy: ['Copy', 'Copiar'], copied: ['Copied', 'Copiado'], open: ['Open', 'Abrir'],
  // tree
  points: ['points', 'puntos'], heat: ['Highlight', 'Resaltar'], best: ['Best next', 'Lo que más suma'], weakest: ['Worth least', 'Lo que menos suma'], perPoint: ['per point', 'por punto'], findNode: ['Name or stat', 'Nombre o stat'],
  take: ['Allocate', 'Asignar'], refund: ['Refund', 'Reembolsar'], none: ['Off', 'Nada'], both: ['Both', 'Los dos'],
  // skills
  supports: ['Supports', 'Supports'], main: ['Main', 'Principal'], add: ['Add', 'Agregar'], replace: ['Replace', 'Reemplazar'], off: ['Disabled', 'Apagada'], addSkill: ['Add a skill', 'Agregar habilidad'], lineage: ['Lineage', 'Linaje'], measured: ['Measured on this build', 'Medido en tu build'],
  // upgrades
  budget: ['Up to', 'Hasta'], findUpgrades: ['Search', 'Buscar'], everySlot: ['Every slot', 'Todo el equipo'], priority: ['Priority', 'Prioridad'], weighing: ['Weighing modifiers', 'Pesando modificadores'], searching: ['Searching trade', 'Buscando en trade'], rating: ['Trying each item on', 'Probando cada ítem'],
  results: ['results', 'resultados'], cheapest: ['Cheapest', 'Más barato'], perDivine: ['Best for its price', 'Más por su precio'], strongest: ['Strongest', 'Más fuerte'], instant: ['Instant buyout', 'Compra instantánea'], anyStatus: ['Any seller', 'Cualquier vendedor'], onSite: ['On the trade site', 'En el sitio de trade'], nothing: ['Nothing better at this price', 'Nada mejor a este precio'], weights: ['What counts here', 'Lo que cuenta acá'], breaksResist: ['Uncaps resistances', 'Baja resistencias'], missingStats: ['Attributes missing', 'Faltan atributos'],
  // compare
  target: ['Another build', 'Otra build'], pasteBuild: ['Link or code', 'Link o código'], mine: ['Yours', 'Tuya'], theirs: ['Target', 'Objetivo'], ifYouTake: ['On your character', 'En tu personaje'], itsTree: ['Its passives', 'Sus pasivas'], itsSkills: ['Its skills', 'Sus habilidades'], itsItems: ['Its gear', 'Su equipo'], adopt: ['Use', 'Usar'], toTake: ['to take', 'por tomar'], toRefund: ['to refund', 'por reembolsar'], gear: ['Gear', 'Equipo'], total: ['Total', 'Total'], same: ['Same', 'Igual'],
  // market
  currency: ['Currency', 'Monedas'], uniques: ['Uniques', 'Únicos'], day: ['24 h', '24 h'], week: ['7 days', '7 días'], volume: ['Traded last hour', 'Movido última hora'], all: ['All', 'Todo'], name: ['Name', 'Nombre'], value: ['Price', 'Precio'], convert: ['Convert', 'Convertir'],
  // codex
  gems: ['Gems', 'Gemas'], supportGems: ['Supports', 'Supports'], passives: ['Passives', 'Pasivas'], keywords: ['Keywords', 'Términos'], runes: ['Augments', 'Augments'],
  // session
  maps: ['Areas', 'Zonas'], deaths: ['Deaths', 'Muertes'], time: ['Time', 'Tiempo'], average: ['Average', 'Promedio'], played: ['Played', 'Jugado'], inHideout: ['Hideout and towns', 'Refugio y pueblos'], perHour: ['per hour', 'por hora'], noLog: ['The game was not found', 'No encontré el juego'], chooseLog: ['Choose Client.txt', 'Elegir Client.txt'], liveTree: ['Passives follow the game', 'Las pasivas siguen al juego'],
  // price check
  pasteItem: ['Copy an item in the game with Ctrl+C and paste it here', 'Copiá un ítem en el juego con Ctrl+C y pegalo acá'], notItem: ['That is not an item', 'Eso no es un ítem'], matches: ['Matching', 'Coinciden'], of: ['of', 'de'], forYou: ['For your build', 'Para tu build'], stack: ['Stack', 'Pila'], each: ['each', 'c/u'], listed: ['On sale', 'En venta'], seeListings: ['See listings', 'Ver publicados'],
  // trade choice
  tradeTitle: ['Trade results', 'Resultados de trade'], tradeHere: ['Show them here', 'Verlos acá'], tradeSite: ['Open the site', 'Abrir el sitio'], tradeNote: ['The site has no public API for tools. Searching from here uses the same address as the site, only when you ask and within its limits.', 'El sitio no tiene una API pública para programas. Buscar desde acá usa la misma dirección que el sitio, solo cuando lo pedís y dentro de sus límites.'],
  // builds
  newBuild: ['New', 'Nueva'], import: ['Import', 'Importar'], importHint: ['poe.ninja, maxroll, pobb.in link, PoB code or .build', 'Link de poe.ninja, maxroll o pobb.in, código de PoB o .build'], file: ['File', 'Archivo'], fromPob: ['Path of Building', 'Path of Building'], recent: ['Yours', 'Tuyas'], duplicate: ['Duplicate', 'Duplicar'], delete: ['Delete', 'Borrar'], rename: ['Rename', 'Renombrar'], update: ['Update', 'Actualizar'], sendToGame: ['Send to the game', 'Mandar al juego'], sent: ['In the Build Planner', 'En el Build Planner'], copyCode: ['Copy code', 'Copiar código'], sourceChanged: ['The file changed', 'El archivo cambió'], cantRead: ['I could not read that build', 'No pude leer esa build'],
  // settings
  language: ['Language', 'Idioma'], league: ['League', 'Liga'], automatic: ['Automatic', 'Automática'], pobFolder: ['PoB builds folder', 'Carpeta de builds de PoB'], gameLog: ['Game log', 'Log del juego'], choose: ['Choose', 'Elegir'], engine: ['Path of Building', 'Path of Building'], checkUpdate: ['Look for updates', 'Buscar actualización'], upToDate: ['Up to date', 'Al día'], about: ['About', 'Acerca de'],
  disclaimer: ["This product isn't affiliated with or endorsed by Grinding Gear Games in any way.", "This product isn't affiliated with or endorsed by Grinding Gear Games in any way."],
  // states
  downloading: ['Getting Path of Building', 'Bajando Path of Building'], loading: ['Loading', 'Cargando'], retry: ['Try again', 'Reintentar'], offline: ['No connection', 'Sin conexión'], limitUntil: ['Trade asks to wait', 'Trade pide esperar'], needsLuajit: ['LuaJIT 2.1 from 2025 or later is missing', 'Falta LuaJIT 2.1 de 2025 o más nuevo'], close: ['Close', 'Cerrar'],
}
let index = 0
export const setLanguage = code => { index = code === 'es' ? 1 : 0; document.documentElement.lang = code }
export const t = key => words[key]?.[index] ?? key
export const locale = () => index ? 'es-AR' : 'en-US'
