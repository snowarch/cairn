-- Requests the app can make to Path of Building. Every function gets the
-- request parameters and returns plain tables that turn into JSON.
local api = {}

local json = require("dkjson")
local insert, floor, abs = table.insert, math.floor, math.abs

local function array(t) return setmetatable(t or {}, { __jsontype = "array" }) end
local function object(t) return setmetatable(t or {}, { __jsontype = "object" }) end
local function num(v)
	if type(v) ~= "number" or v ~= v then return nil end
	if v == math.huge then return 1e15 elseif v == -math.huge then return -1e15 end
	return floor(v * 1000 + 0.5) / 1000
end
local function plain(s) return s and (StripEscapes(tostring(s)):gsub("%s+$", "")) or nil end

local build = function() return host.build() end

local function check()
	if launch.promptMsg then
		local message = plain(launch.promptMsg)
		launch.promptMsg = nil
		error(message, 0)
	end
end
local function rebuild()
	local b = build()
	b.buildFlag = true
	host.frame()
	check()
	return b
end

---------------------------------------------------------------------- output

-- Numbers the interface shows. DPS adds what minions do, as PoB's own lists do.
local FIELDS = {
	"Life", "LifeUnreserved", "LifeRegenRecovery", "LifeLeechGainRate", "Mana", "ManaUnreserved", "ManaRegenRecovery",
	"EnergyShield", "EnergyShieldRegenRecovery", "EnergyShieldRecharge", "Ward", "Spirit", "SpiritUnreserved",
	"Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal",
	"FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap", "ChaosResistOverCap",
	"Armour", "Evasion", "PhysicalDamageReduction", "EvadeChance", "MeleeEvadeChance", "DeflectChance",
	"EffectiveBlockChance", "EffectiveMovementSpeedMod", "TotalEHP",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"AverageHit", "AverageDamage", "Speed", "CritChance", "CritMultiplier", "HitChance", "ManaCost", "LifeCost",
	"TotalDPS", "CombinedDPS", "FullDPS", "TotalDotDPS", "IgniteDPS", "BleedDPS", "PoisonDPS", "Cooldown", "Duration",
	"AreaOfEffectRadiusMetres", "ProjectileCount", "PowerChargesMax", "FrenzyChargesMax", "EnduranceChargesMax",
	"ActiveMinionLimit", "StunThreshold", "AilmentThreshold", "EffectiveLootRarityMod", "CharmLimit", "ChaosInoculation",
}
local function dps(o)
	return (o.CombinedDPS or 0) + (o.Minion and o.Minion.CombinedDPS or 0)
end
local function hit(o)
	return (o.AverageDamage or o.AverageHit or 0) + (o.Minion and o.Minion.AverageDamage or 0)
end
local function numbers(o)
	local t = object {}
	for _, k in ipairs(FIELDS) do
		local v = o[k]
		if type(v) == "number" then t[k] = num(v) elseif type(v) == "boolean" then t[k] = v end
	end
	t.dps, t.hit = num(dps(o)), num(hit(o))
	return t
end
-- What a change is judged by: damage per second, or per use when the skill has no rate.
local function damage(o)
	local d = dps(o)
	return d > 0 and d or hit(o)
end

local function changes(before, after)
	local b, list = build(), array {}
	local function walk(stats, actor, x, y, minion)
		for _, s in ipairs(stats) do
			if s.stat and not s.childStat and s.stat ~= "SkillDPS" and s.stat ~= "FullDPS"
				and (not s.flag or actor.mainSkill and actor.mainSkill.activeEffect.statSet.skillFlags[s.flag]) then
				local new, old = y[s.stat] or 0, x[s.stat] or 0
				if type(new) == "number" and type(old) == "number" and abs(new - old) > 0.001
					and (not s.condFunc or s.condFunc(new, y) or s.condFunc(old, x)) then
					local scale = (s.pc or s.mod) and 100 or 1
					insert(list, {
						stat = s.stat, label = s.label, minion = minion or nil, fmt = s.fmt,
						from = num(old * scale), to = num(new * scale), diff = num((new - old) * scale),
						pct = s.compPercent and old ~= 0 and num(new / old * 100 - 100) or nil,
						good = (s.lowerIsBetter and new < old) or (not s.lowerIsBetter and new > old),
					})
				end
			end
		end
	end
	local env = b.calcsTab.mainEnv
	if env.minion and before.Minion and after.Minion then
		walk(b.minionDisplayStats, env.minion, before.Minion, after.Minion, true)
	end
	walk(b.displayStats, env.player, before, after)
	return list
end
local function verdict(before, after)
	local d0, d1 = damage(before), damage(after)
	local e0, e1 = before.TotalEHP or 0, after.TotalEHP or 0
	return {
		dmg = num(d1 - d0), dmgPct = d0 > 0 and num(d1 / d0 * 100 - 100) or nil,
		ehp = num(e1 - e0), ehpPct = e0 > 0 and num(e1 / e0 * 100 - 100) or nil,
	}
end
local function score(v) return (v.dmgPct or 0) + (v.ehpPct or 0) end

----------------------------------------------------------------------- items

local MOD_LISTS = { { "enchantModLines", "enchant" }, { "runeModLines", "rune" }, { "implicitModLines", "implicit" }, { "explicitModLines", "explicit" } }
local MOD_FLAGS = { "crafted", "fractured", "desecrated", "custom", "mutated", "bonded" }
local DAMAGE = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }

local function describe(item, full)
	if not item then return nil end
	local base = item.base or {}
	local t = {
		id = item.id, rarity = item.rarity, title = plain(item.title), base = plain(item.baseName), name = plain(item.name),
		type = base.type, subType = base.subType, quality = num(item.quality or 0), ilvl = item.itemLevel,
		corrupted = item.corrupted or nil, mirrored = item.mirrored or nil, sanctified = item.sanctified or nil,
		sockets = item.itemSocketCount or 0, runes = array {}, mods = array {},
		req = item.requirements and { level = item.requirements.level, str = num(item.requirements.strMod), dex = num(item.requirements.dexMod), int = num(item.requirements.intMod) } or nil,
		spirit = item.spiritValue, charms = item.charmLimit, limit = item.limit, radius = item.jewelRadiusLabel,
	}
	for _, rune in ipairs(item.runes or {}) do insert(t.runes, rune ~= "None" and rune or "") end
	for _, list in ipairs(MOD_LISTS) do
		for _, line in ipairs(item[list[1]] or {}) do
			local text = line.line and line.line ~= "" and item:CheckModLineVariant(line) and itemLib.formatModLine(line, nil, true)
			if text then
				local mod = { text = plain(text), kind = line.enchant and "enchant" or list[2], unsupported = line.extra and true or nil }
				for _, flag in ipairs(MOD_FLAGS) do if line[flag] then mod[flag] = true end end
				insert(t.mods, mod)
			end
		end
	end
	local armour = item.armourData
	if armour then
		t.armour = { armour = num(armour.Armour), evasion = num(armour.Evasion), es = num(armour.EnergyShield), ward = num(armour.Ward), block = num(armour.BlockChance) }
	end
	local weapon = item.weaponData and item.weaponData[1]
	if weapon and (weapon.TotalDPS or 0) > 0 then
		t.weapon = { crit = num(weapon.CritChance), speed = num(weapon.AttackRate), dps = num(weapon.TotalDPS), pdps = num(weapon.PhysicalDPS), edps = num(weapon.ElementalDPS) }
		for _, kind in ipairs(DAMAGE) do
			if (weapon[kind .. "Max"] or 0) > 0 then t.weapon[kind] = array { num(weapon[kind .. "Min"]), num(weapon[kind .. "Max"]) } end
		end
	end
	local flask, charm = item.flaskData, item.charmData
	if flask then
		t.flask = { life = num(flask.lifeTotal), mana = num(flask.manaTotal), duration = num(flask.duration), max = num(flask.chargesMax), used = num(flask.chargesUsed) }
	elseif charm then
		t.flask = { duration = num(charm.duration), max = num(charm.chargesMax), used = num(charm.chargesUsed) }
	end
	for _, skill in ipairs(item.grantedSkills or {}) do
		local effect = data.skills[skill.skillId]
		if effect then t.grants = t.grants or array {}; insert(t.grants, plain(effect.name)) end
	end
	if full then t.raw = item:BuildRaw() end
	return t
end

local function parse(raw)
	local ok, item = pcall(function() return new("Item"):Item(raw) end)
	if not ok or not item or not item.base then error("item", 0) end
	item:BuildModList()
	return item
end

local function slotsFor(item)
	local b, list = build(), {}
	local set = b.calcsTab.mainEnv and b.calcsTab.mainEnv.weaponSet or 1
	b.itemsTab:UpdateSockets()
	for _, slot in ipairs(b.itemsTab.orderedSlots) do
		if b.itemsTab:IsItemValidForSlot(item, slot.slotName) and not slot.inactive
			and (not slot.weaponSet or slot.weaponSet == set) and (slot.weaponSet or slot.shown()) then
			insert(list, slot)
		end
	end
	return list
end

local function worn()
	local b, list = build(), array {}
	b.itemsTab:UpdateSockets()
	for _, slot in ipairs(b.itemsTab.orderedSlots) do
		local item = b.itemsTab.items[slot.selItemId]
		if item or not slot.nodeId and not slot.slotName:find("Jewel Socket") and (slot.weaponSet and slot.weaponSet < 3 or slot.shown()) then
			insert(list, {
				slot = slot.slotName, label = plain(slot.label), node = slot.nodeId, set = slot.weaponSet,
				inactive = slot.nodeId and not b.spec.allocNodes[slot.nodeId] or nil, item = describe(item),
			})
		end
	end
	return list
end

---------------------------------------------------------------------- skills

local COLORS = { "str", "dex", "int" }
local function gems()
	local b, list = build(), array {}
	for index, group in ipairs(b.skillsTab.socketGroupList) do
		local g = {
			index = index, label = plain(group.label), enabled = group.enabled ~= false, main = index == b.mainSocketGroup,
			full = group.includeInFullDPS or nil, slot = group.slot, fromItem = group.sourceItem and plain(group.sourceItem.title or group.sourceItem.name) or nil, itemId = group.sourceItem and group.sourceItem.id,
			fromTree = group.sourceNode and plain(group.sourceNode.name) or nil, set = group.usingSkillSet, gems = array {}, skills = array {},
			active = group.mainActiveSkill or 1,
		}
		for _, gem in ipairs(group.gemList) do
			local effect = gem.grantedEffect or gem.gemData and gem.gemData.grantedEffect
			insert(g.gems, {
				name = plain(gem.nameSpec), id = gem.gemData and gem.gemData.gameId, gemId = gem.gemId, skill = gem.skillId,
				level = gem.level, quality = gem.quality, enabled = gem.enabled ~= false, count = gem.count,
				support = effect and effect.support or nil, lineage = effect and effect.isLineage or nil,
				color = effect and COLORS[effect.color], corrupted = gem.corrupted or nil,
				effective = gem.displayEffect and gem.displayEffect.level or nil, error = plain(gem.errMsg),
				tags = gem.gemData and gem.gemData.tagString or nil,
			})
		end
		for _, skill in ipairs(group.displaySkillList or {}) do
			insert(g.skills, plain(skill.activeEffect.grantedEffect.name))
		end
		insert(list, g)
	end
	return list
end

------------------------------------------------------------------------ tree

local function tree()
	local b = build()
	local spec = b.spec
	local t = {
		version = spec.treeVersion, latest = spec.treeVersion == latestTreeVersion, class = spec.curClassId, base = spec.curClassName, ascendancy = spec.curAscendClassName,
		nodes = array {}, sets = object {}, choices = object {}, jewels = object {}, granted = array {},
	}
	for id, node in pairs(spec.allocNodes) do
		if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and id < 65536 then
			insert(t.nodes, id)
			if (node.allocMode or 0) > 0 then t.sets[tostring(id)] = node.allocMode end
			local choice = spec.hashOverrides[id]
			if choice and choice.dn then t.choices[tostring(id)] = choice.dn end
		end
	end
	for id, itemId in pairs(spec.jewels) do
		if b.itemsTab.items[itemId] and spec.nodes[id] then t.jewels[tostring(id)] = itemId end
	end
	for id in pairs(b.calcsTab.mainEnv.grantedPassives or {}) do insert(t.granted, id) end
	local used, asc, _, sockets, set1, set2 = spec:CountAllocNodes()
	t.points = { used = used, ascendancy = asc, sockets = sockets, set1 = set1, set2 = set2 }
	return t
end

local function sets()
	local b = build()
	local function names(order, all, active)
		local list = array {}
		for i, id in ipairs(order) do insert(list, { id = id, title = plain(all[id].title) or tostring(i), active = id == active }) end
		return list
	end
	local specs = array {}
	for i, spec in ipairs(b.treeTab.specList) do
		insert(specs, { id = i, title = plain(spec.title) or tostring(i), active = i == b.treeTab.activeSpec })
	end
	return {
		items = names(b.itemsTab.itemSetOrderList, b.itemsTab.itemSets, b.itemsTab.activeItemSetId),
		skills = names(b.skillsTab.skillSetOrderList, b.skillsTab.skillSets, b.skillsTab.activeSkillSetId),
		trees = specs,
	}
end

local function snapshot()
	local b = build()
	local env = b.calcsTab.mainEnv
	local warnings = array {}
	for _, w in ipairs(b.controls.warnings and b.controls.warnings.lines or {}) do insert(warnings, plain(w)) end
	local main = env.player.mainSkill
	local asc = b.spec.curAscendClassName
	return {
		name = b.buildName, level = b.characterLevel, class = b.spec.curClassName, ascendancy = asc ~= "None" and asc or nil,
		weaponSet = env.weaponSet or 1, stats = numbers(b.calcsTab.mainOutput), skill = main and plain(main.activeEffect.grantedEffect.name),
		skillGem = main and main.activeEffect.gemData and main.activeEffect.gemData.gameId,
		items = worn(), groups = gems(), tree = tree(), sets = sets(), warnings = warnings,
	}
end

------------------------------------------------------------------------- api

-- p.xml is a PoB build; p.file is a .build plan of the game, applied on top.
function api.open(p)
	launch.promptMsg = nil
	main:SetMode("BUILD", false, p.name or "", p.xml)
	host.frame()
	check()
	local b = build()
	if p.file then
		local import = require("Modules.BuildExportPoE2")
		local plan = json.decode(p.file)
		if not plan then error("file", 0) end
		import.ImportTree(b.spec, plan)
		import.ImportSkills(b.skillsTab, b.skillsTab.skillSets[b.skillsTab.activeSkillSetId], plan)
		b = rebuild()
	end
	-- Builds often leave a utility skill or the plain attack selected: take the one that hits hardest.
	local main = b.skillsTab.socketGroupList[b.mainSocketGroup]
	if damage(b.calcsTab.mainOutput) == 0 or main and main.source == "Default Attack" then
		local best, index = 0, b.mainSocketGroup
		for i, group in ipairs(b.skillsTab.socketGroupList) do
			if group.enabled ~= false and group.source ~= "Default Attack" then
				b.mainSocketGroup = i
				rebuild()
				local d = damage(b.calcsTab.mainOutput)
				if d > best then best, index = d, i end
			end
		end
		b.mainSocketGroup = index
		rebuild()
	end
	return snapshot()
end

function api.snapshot() return snapshot() end

function api.xml() return { xml = build():SaveDB("code") } end

function api.plan(p)
	local b = build()
	local text, err = require("Modules.BuildExportPoE2").Export(b, { name = p.name, description = p.description }, {
		specIndex = b.treeTab.activeSpec, skillSetId = b.skillsTab.activeSkillSetId, itemSetId = b.itemsTab.activeItemSetId,
	})
	if not text then error(err, 0) end
	return { file = text }
end

function api.set(p)
	local b = build()
	if p.items then b.itemsTab:SetActiveItemSet(p.items) end
	if p.skills then b.skillsTab:SetActiveSkillSet(p.skills) end
	if p.tree then b.treeTab:SetActiveSpec(p.tree) end
	if p.level then
		b.characterLevel = math.max(1, math.min(100, p.level))
		b.characterLevelAutoMode = false
		b.configTab:BuildModList()
	end
	if p.main then
		b.mainSocketGroup = p.main
		if p.active then b.skillsTab.socketGroupList[p.main].mainActiveSkill = p.active end
	end
	rebuild()
	return snapshot()
end

-- Damage of every enabled group, each one taken as the main skill.
function api.skills()
	local b, list = build(), array {}
	local keep = b.mainSocketGroup
	for i, group in ipairs(b.skillsTab.socketGroupList) do
		if group.enabled ~= false then
			b.mainSocketGroup = i
			if pcall(rebuild) then
				local o = b.calcsTab.mainOutput
				insert(list, { index = i, dps = num(dps(o)), hit = num(hit(o)), speed = num(o.Speed), crit = num(o.CritChance), cost = num(o.ManaCost), cooldown = num(o.Cooldown) })
			end
		end
	end
	b.mainSocketGroup = keep
	rebuild()
	return list
end

-- PoB tries an item on without touching the skills that items grant: the ones the old piece gives would
-- stay, and with them the damage. Here they leave with it, or take the level the new piece gives them.
local function tryOn(calc, slot, item)
	local b = build()
	local old = b.itemsTab.items[slot.selItemId]
	local given, undo, lost = {}, {}, nil
	for _, skill in ipairs(item and item.grantedSkills or {}) do given[skill.skillId] = skill.level end
	for i, group in ipairs(b.skillsTab.socketGroupList) do
		if old and group.sourceItem == old and group.gemList[1] then
			local gem = group.gemList[1]
			local level = given[gem.skillId]
			insert(undo, { group = group, gem = gem, enabled = group.enabled, level = gem.level })
			if level then gem.level = level
			else
				group.enabled = false
				if i == b.mainSocketGroup then
					local effect = gem.grantedEffect or data.skills[gem.skillId]
					lost = plain(effect and effect.name or gem.nameSpec)
				end
			end
		end
	end
	local ok, out = pcall(calc, { repSlotName = slot.slotName, repItem = item })
	for _, u in ipairs(undo) do u.group.enabled, u.gem.level = u.enabled, u.level end
	if not ok then error(out, 0) end
	return out, lost
end
-- Without the skill the build is measured by there is no damage left to compare.
local function judge(base, out, lost)
	local v = verdict(base, out)
	if lost then v.lost, v.dmg, v.dmgPct = lost, num(-damage(base)), -100 end
	return v
end

function api.item(p) return describe(p.raw and parse(p.raw) or build().itemsTab.items[p.id], true) end

-- What changes when an item takes the place of the one worn, in every slot it fits.
function api.compare(p)
	local b = build()
	local item = p.raw and parse(p.raw) or b.itemsTab.items[p.id]
	if p.unique then
		while main.uniqueDB.loading do host.frame() end
		for _, unique in pairs(main.uniqueDB.list) do
			if unique.title == p.unique and (not item or unique.baseName == p.base) then item = unique end
		end
	end
	if not item then error("item", 0) end
	local calc, base = b.calcsTab:GetMiscCalculator()
	local result = { item = describe(item, true), slots = array {} }
	local use = item.base.flask and { toggleFlask = item } or item.base.charm and { toggleCharm = item }
	for _, slot in ipairs(slotsFor(item)) do
		if not p.slot or p.slot == slot.slotName then
			local out, lost
			if use then out = calc(use) else out, lost = tryOn(calc, slot, item) end
			insert(result.slots, {
				slot = slot.slotName, label = plain(slot.label), worn = describe(b.itemsTab.items[slot.selItemId]),
				verdict = judge(base, out, lost), changes = changes(base, out),
			})
			if use then break end
		end
	end
	table.sort(result.slots, function(a, c) return score(a.verdict) > score(c.verdict) end)
	return result
end

-- Many items at once (search results): only the verdict of the best slot.
function api.rate(p)
	local b, list = build(), array {}
	local calc, base = b.calcsTab:GetMiscCalculator()
	for _, raw in ipairs(p.items) do
		local ok, item = pcall(parse, raw)
		local best = false
		for _, slot in ipairs(ok and slotsFor(item) or {}) do
			if not p.slot or p.slot == slot.slotName then
				local done, out, lost = pcall(tryOn, calc, slot, item)
				if done then
					local v = judge(base, out, lost)
					v.slot = slot.slotName
					v.capped = (out.FireResist or 0) >= (base.FireResist or 0) and (out.ColdResist or 0) >= (base.ColdResist or 0) and (out.LightningResist or 0) >= (base.LightningResist or 0)
					v.usable = (out.ReqStr or 0) <= (out.Str or 0) and (out.ReqDex or 0) <= (out.Dex or 0) and (out.ReqInt or 0) <= (out.Int or 0)
					if not best or score(v) > score(best) then best = v end
				end
			end
		end
		insert(list, best)
	end
	return list
end

function api.equip(p)
	local b = build()
	local slot = b.itemsTab.slots[p.slot]
	if not slot then error("slot", 0) end
	if p.raw then
		local item = parse(p.raw)
		b.itemsTab:AddItem(item, true)
		slot:SetSelItemId(item.id)
	else
		slot:SetSelItemId(p.id or 0)
	end
	b.itemsTab:PopulateSlots()
	rebuild()
	return snapshot()
end

-- What each worn piece gives: the build without it.
function api.weights()
	local b, list = build(), array {}
	local calc, base = b.calcsTab:GetMiscCalculator()
	for _, slot in ipairs(b.itemsTab.orderedSlots) do
		local item = b.itemsTab.items[slot.selItemId]
		if item and not slot.inactive and not item.base.flask and not item.base.charm and (not slot.nodeId or b.spec.allocNodes[slot.nodeId]) then
			local ok, out, lost = pcall(tryOn, calc, slot, nil)
			if ok then
				local v = judge(base, out, lost)
				v.slot = slot.slotName
				insert(list, v)
			end
		end
	end
	return list
end

------------------------------------------------------------------- tree edits

function api.node(p)
	local b = build()
	local node = b.spec.nodes[p.id]
	if not node then error("node", 0) end
	local list, path = {}, array {}
	for _, n in pairs((node.alloc and node.depends or node.path) or {}) do
		list[n] = true
		insert(path, n.id)
	end
	if #path == 0 then return { path = path } end
	local calc, base = b.calcsTab:GetMiscCalculator()
	local out = calc(node.alloc and { removeNodes = list } or { addNodes = list })
	-- The node on its own, apart from what the passives on the way give.
	local own
	if not node.alloc and #path > 1 then
		list[node] = nil
		own = verdict(calc({ addNodes = list }), out)
	end
	return { path = path, alloc = node.alloc or false, verdict = verdict(base, out), own = own, changes = changes(base, out) }
end

function api.allocate(p)
	local b = build()
	local spec = b.spec
	spec.allocMode = p.set or 0
	for _, id in ipairs(p.ids) do
		local node = spec.nodes[id]
		if node then
			if p.choice and node.isAttribute and node.alloc then
				spec:SwitchAttributeNode(id, p.choice)
			elseif not node.alloc and node.path then
				if p.choice then spec.attributeIndex = p.choice end
				spec:AllocNode(node)
			elseif node.alloc and p.toggle and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" then
				spec:DeallocNode(node)
			end
		end
	end
	spec.allocMode = 0
	b.itemsTab:PopulateSlots()
	rebuild()
	return snapshot()
end

-- Takes and refunds loose passives, as the game log reports them.
function api.retree(p)
	local b = build()
	local spec = b.spec
	for _, id in ipairs(p.remove or {}) do
		local node = spec.nodes[id]
		if node and node.alloc then spec:DeallocSingleNode(node) end
	end
	for _, id in ipairs(p.add or {}) do
		local node = spec.nodes[id]
		if node and not node.alloc then
			node.alloc, node.allocMode = true, 0
			spec.allocNodes[id] = node
			if node.isAttribute then spec:SwitchAttributeNode(id, spec.attributeIndex or 3) end
		end
	end
	spec:BuildAllDependsAndPaths()
	b.itemsTab:PopulateSlots()
	rebuild()
	return snapshot()
end

-- Moves passives saved on the tree of an older patch to the current one, as far as they still exist.
function api.modernize()
	build().treeTab:ConvertAllToVersion(latestTreeVersion)
	rebuild()
	return snapshot()
end

function api.class(p)
	local b = build()
	if p.class then b.spec:SelectClass(p.class) end
	if p.ascendancy then b.spec:SelectAscendClass(p.ascendancy) end
	rebuild()
	return snapshot()
end

-- "damage" is whichever number the main skill is judged by.
local function statName(name)
	if name ~= "damage" then return name end
	return dps(build().calcsTab.mainOutput) > 0 and "CombinedDPS" or "AverageDamage"
end

-- What every passive is worth for one stat, alone and with its path.
function api.power(p, id)
	local b = build()
	local calcs = b.calcsTab
	local keep, depth = calcs.powerStat, calcs.nodePowerMaxDepth
	local stat
	for _, s in ipairs(data.powerStatList) do if s.stat == statName(p.stat) then stat = s end end
	calcs.powerStat, calcs.nodePowerMaxDepth = stat, p.depth or 12
	calcs:PowerBuilder()
	host.emit(id, 60)
	if calcs.pathPowerQueue then calcs:PathPowerBuilder() end
	local base = data.powerStatList.GetFromOutput(calcs.mainOutput, stat, true)
	local list = array {}
	for nodeId, node in pairs(b.spec.nodes) do
		local power = node.power
		if power and power.singleStat and power.singleStat ~= 0 and (node.path or node.alloc) and nodeId < 65536 then
			insert(list, array { nodeId, num(power.singleStat), num(power.pathPower or power.singleStat), node.alloc and -#node.depends or #node.path })
		end
	end
	calcs.powerStat, calcs.nodePowerMaxDepth = keep, depth
	return { base = num(base), nodes = list }
end

------------------------------------------------------------------ skill edits

local function instance(gemId, level, quality)
	local gem = data.gems[gemId]
	if not gem then error("gem", 0) end
	return {
		nameSpec = gem.name, gemId = gemId, skillId = gem.grantedEffectId, gemData = gem, level = level or gem.naturalMaxLevel, quality = quality or 0,
		count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true, corruptLevel = 0,
		statSet = {}, statSetCalcs = {}, skillMinionSkillStatSetIndexLookup = {}, skillMinionSkillStatSetIndexLookupCalcs = {},
	}
end

-- Every support that works with a group, measured one by one. `replace` is the
-- position of the gem it would take the place of; without it, one is added.
function api.supports(p, id)
	local b = build()
	local g = b.skillsTab.socketGroupList[p.group]
	if not g then error("group", 0) end
	local keep = b.mainSocketGroup
	if keep ~= p.group then b.mainSocketGroup = p.group; rebuild() end
	local calc, base = b.calcsTab:GetMiscCalculator()
	local old, shown = p.replace and g.gemList[p.replace], g.displayGemList
	local without = base
	if old then
		table.remove(g.gemList, p.replace)
		without = calc()
		insert(g.gemList, p.replace, old)
	end
	local present, candidates = {}, {}
	for i, gem in ipairs(g.gemList) do if i ~= p.replace then present[gem.nameSpec] = true end end
	for _, gem in pairs(b.data.gems) do
		local effect = gem.grantedEffect
		if effect.support and not effect.fromItem and not effect.fromTree and not effect.legacy and not present[gem.name] then
			for _, skill in ipairs(g.displaySkillList or {}) do
				if calcLib.canGrantedEffectSupportActiveSkill(effect, skill) then
					insert(candidates, gem)
					break
				end
			end
		end
	end
	local list = array {}
	for i, gem in ipairs(candidates) do
		if old then g.gemList[p.replace] = instance(gem.id) else insert(g.gemList, instance(gem.id)) end
		local ok, out = pcall(calc)
		if old then g.gemList[p.replace] = old else g.gemList[#g.gemList] = nil end
		g.displayGemList = shown
		if ok then
			local v = verdict(base, out)
			insert(list, {
				name = gem.name, gemId = gem.id, id = gem.gameId, lineage = gem.grantedEffect.isLineage or nil, color = COLORS[gem.grantedEffect.color],
				dmgPct = v.dmgPct, ehpPct = v.ehpPct, level = gem.grantedEffect.levels[1] and gem.grantedEffect.levels[1].levelRequirement or 0,
			})
		end
		if i % 20 == 0 then host.emit(id, floor(i / #candidates * 100)) end
	end
	if keep ~= p.group then b.mainSocketGroup = keep; rebuild() end
	table.sort(list, function(a, c)
		if (a.dmgPct or 0) ~= (c.dmgPct or 0) then return (a.dmgPct or 0) > (c.dmgPct or 0) end
		return a.name < c.name
	end)
	return { list = list, worth = old and verdict(without, base).dmgPct or nil }
end

function api.gem(p)
	local b = build()
	local groups = b.skillsTab.socketGroupList
	local g = p.group and groups[p.group]
	if p.op == "group" then
		g = { label = "", enabled = true, gemList = { instance(p.gemId, p.level, p.quality) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1, set1 = true, set2 = true, set3 = true }
		insert(groups, g)
	elseif p.op == "drop" then
		table.remove(groups, p.group)
		if b.mainSocketGroup >= p.group and b.mainSocketGroup > 1 then b.mainSocketGroup = b.mainSocketGroup - 1 end
		g = nil
	elseif p.op == "add" then insert(g.gemList, instance(p.gemId, p.level, p.quality))
	elseif p.op == "replace" then g.gemList[p.position] = instance(p.gemId, p.level, p.quality)
	elseif p.op == "remove" then table.remove(g.gemList, p.position)
	elseif p.position then
		local gem = g.gemList[p.position]
		gem.level, gem.quality = p.level or gem.level, p.quality or gem.quality
		if p.enabled ~= nil then gem.enabled = p.enabled end
	elseif p.enabled ~= nil then
		g.enabled = p.enabled
	end
	if g then b.skillsTab:ProcessSocketGroup(g) end
	rebuild()
	return snapshot()
end

---------------------------------------------------------------------- config

local labels
function api.config(p)
	local b = build()
	if not labels then
		labels = {}
		for _, option in ipairs(require("Modules.ConfigOptions")) do if option.var then labels[option.var] = option.label end end
	end
	local tab = b.configTab
	local set = tab.configSets[tab.activeConfigSetId]
	if p.var then
		if p.value == json.null then set.input[p.var] = nil else set.input[p.var] = p.value end
		tab:BuildModList()
		tab:UpdateControls()
		rebuild()
	end
	tab.toggleConfigs = p.all or false
	local names = {}
	for var, control in pairs(tab.varControls) do names[control] = var end
	local sections = array {}
	for _, section in ipairs(tab.sectionList) do
		local list = array {}
		for _, control in ipairs(section.varControlList) do
			local var = names[control]
			if var and control:IsShown() then
				local label = labels[var] or control.label
				if type(label) == "function" then label = label() end
				local entry = { var = var, label = (plain(label or ""):gsub("[:?]$", "")) }
				if control._className == "CheckBoxControl" then
					entry.type, entry.value = "check", set.input[var] and true or false
				elseif control._className == "DropDownControl" then
					entry.type, entry.options = "list", array {}
					for _, option in ipairs(control.list) do
						if type(option) == "table" then insert(entry.options, { value = option.val, label = plain(option.label) }) end
					end
					entry.value = set.input[var]
					if entry.value == nil then entry.value = tab:GetDefaultState(var) end
				elseif control._className == "EditControl" then
					entry.type, entry.value, entry.hint = "number", set.input[var], set.placeholder[var]
				end
				if entry.type then insert(list, entry) end
			end
		end
		if #list > 0 then insert(sections, { title = plain(section.label), list = list }) end
	end
	tab.toggleConfigs = false
	return { sections = sections, snapshot = p.var and snapshot() or nil }
end

---------------------------------------------------------------- better pieces

-- PoB measures what every modifier is worth in a slot and writes with it the
-- weighted search of the official trade site.
local generator
function api.search(p, id)
	local b = build()
	local tab = b.itemsTab
	local slot = tab.slots[p.slot]
	if not slot then error("slot", 0) end
	if not generator then
		generator = new("TradeQueryGenerator"):TradeQueryGenerator({ itemsTab = tab })
	end
	generator.itemsTab, generator.tradeTypeIndex = tab, 1
	local query, problem
	generator.requesterCallback = function(_, q, err) query, problem = q, err end
	generator:StartQuery(slot, {
		statWeights = {
			{ stat = statName("damage"), label = "Damage", weightMult = p.damage or 1 },
			{ stat = "TotalEHP", label = "Effective Hit Pool", weightMult = p.defence or 0.5 },
		},
		maxPrice = p.price, maxPriceType = p.currency, maxLevel = p.level or b.characterLevel,
		includeCorrupted = true, includeMirrored = false, jewelType = p.jewel or "Base",
	})
	local context = generator.calcContext
	if not context or not context.co then error("slot", 0) end
	local steps = 0
	while coroutine.status(context.co) ~= "dead" do
		local ok, err = coroutine.resume(context.co, generator)
		if not ok then error(err, 0) end
		steps = steps + 1
		if steps % 4 == 0 then host.emit(id, steps) end
	end
	generator:FinishQuery()
	generator.calcContext = {}
	if problem then error(problem, 0) end
	local mods = array {}
	for i, w in ipairs(generator.modWeights) do
		if i > 14 then break end
		insert(mods, { id = w.tradeModId, weight = num(w.weight), gain = num(w.meanStatDiff) })
	end
	return { query = query, mods = mods }
end

---------------------------------------------------------------------- library

-- PoB's own lists, once, for the codex and the global search.
function api.library()
	local b = build()
	local out = { gems = array {}, uniques = array {} }
	for _, gem in pairs(b.data.gems) do
		local effect = gem.grantedEffect
		if not effect.fromItem and not effect.fromTree and not effect.legacy then
			insert(out.gems, {
				name = gem.name, gemId = gem.id, id = gem.gameId, support = effect.support or nil, lineage = effect.isLineage or nil, color = COLORS[effect.color],
				tags = gem.tagString, text = plain(effect.description), max = gem.naturalMaxLevel, tier = gem.Tier,
				level = effect.levels[1] and effect.levels[1].levelRequirement or 0,
			})
		end
	end
	while main.uniqueDB.loading do host.frame() end
	for _, item in pairs(main.uniqueDB.list) do
		local d = describe(item)
		d.source, d.league = item.source and plain(item.source) or nil, item.league
		insert(out.uniques, d)
	end
	return out
end

function api.gemdetail(p)
	local b = build()
	local gem = b.data.gems[p.gemId]
	if not gem then error("gem", 0) end
	local effect = gem.grantedEffect
	local gemInstance = instance(p.gemId, p.level)
	b.skillsTab:ProcessSocketGroup({ gemList = { gemInstance } })
	local level = effect.levels[gemInstance.level] or {}
	local lines = array {}
	for _, set in ipairs(effect.statSets or {}) do
		local ok, text = pcall(function()
			local stats = calcLib.buildSkillInstanceStats({ level = gemInstance.level, quality = 0 }, effect, set)
			return b.data.describeStats(stats, set.statDescriptionScope or effect.statDescriptionScope)
		end)
		for _, line in ipairs(ok and text or {}) do insert(lines, { set = #effect.statSets > 1 and plain(set.label) or nil, text = plain(line) }) end
	end
	return {
		name = gem.name, level = gemInstance.level, levels = #effect.levels, lines = lines, castTime = num(effect.castTime),
		mana = level.cost and num(level.cost.Mana), spirit = num(level.spiritReservationFlat), crit = num(level.critChance),
		requirement = level.levelRequirement, cooldown = num(level.cooldown),
	}
end

return api
