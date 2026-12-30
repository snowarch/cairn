-- Runs Path of Building 2 without its window and answers JSON requests on stdin.
-- Started with the PoB folder as working directory: luajit host.lua <engineDir> <userDir>
local engineDir, userDir = arg[1], arg[2]
arg = {}

local out = io.stdout
out:setvbuf("full")
io.stdout:setvbuf("full")
print = function(...)
	local t = {}
	for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
	io.stderr:write(table.concat(t, "\t"), "\n")
end

package.path = "./?.lua;./lua/?.lua;./lua/?/init.lua;" .. engineDir .. "/?.lua;" .. package.path

local ffi = require("ffi")
ffi.cdef [[ int mkdir(const char *path, unsigned mode); int _mkdir(const char *path); ]]
local windows = ffi.os == "Windows"

-- Lua 5.1 patterns are byte based, which is enough for what PoB formats here.
package.preload["lua-utf8"] = function()
	return setmetatable({ next = function(s, i, n) return i + (n or 1) end }, { __index = string })
end
package.preload["lcurl.safe"] = function() return {} end
package.preload["lzip"] = function() return {} end
package.preload["socket"] = function() return {} end

local callbacks, mainObject = {}, nil
function SetCallback(name, func) callbacks[name] = func end
function GetCallback(name) return callbacks[name] end
function SetMainObject(o) mainObject = o end
local function run(name, ...)
	if callbacks[name] then return callbacks[name](...) end
	if mainObject and mainObject[name] then return mainObject[name](mainObject, ...) end
end

local image = {}
image.__index = image
function image:Load() self.valid = true end
function image:Unload() self.valid = false end
function image:IsValid() return self.valid end
function image:IsLoading() return false end
function image:SetLoadingPriority() end
function image:LoadArtRectangle() self.valid = true end
function image:LoadArtArcBand() self.valid = true end
function image:ImageSize() return 1, 1 end
function NewImageHandle() return setmetatable({}, image) end
function NewArtHandle() return { Size = function() return 1, 1 end } end

local none = function() end
for _, name in ipairs {
	"SetClearColor", "SetDrawLayer", "SetViewport", "SetBlendMode", "SetDrawColor", "SetDPIScaleOverridePercent",
	"DrawImage", "DrawImageQuad", "DrawString", "RenderInit", "SetWindowTitle", "SetCursorPos", "ShowCursor",
	"Copy", "Paste", "RemoveDir", "SetWorkDir", "LaunchSubScript", "AbortSubScript", "IsSubScriptRunning",
	"ConPrintTable", "ConExecute", "ConClear", "SpawnProcess", "OpenURL", "SetProfiling", "TakeScreenshot",
	"Restart", "Exit", "SetForeground", "GetDrawLayer", "NewFileSearch", "GetCloudProvider", "IsKeyDown",
} do _G[name] = none end

function GetScreenSize() return 1920, 1080 end
function GetVirtualScreenSize() return 1920, 1080 end
function GetScreenScale() return 1 end
function GetDPIScaleOverridePercent() return 1 end
function GetDrawColor() return 1, 1, 1, 1 end
function GetCursorPos() return 0, 0 end
function DrawStringWidth(height, font, text) return #tostring(text) * height * 0.5 end
function DrawStringCursorIndex() return 0 end
function StripEscapes(text) return (tostring(text):gsub("%^%d", ""):gsub("%^x%x%x%x%x%x%x", "")) end
function GetAsyncCount() return 0 end
function GetTime() return math.floor(os.clock() * 1000) end
function GetScriptPath() return "." end
function GetRuntimePath() return "./runtime" end
function GetWorkDir() return "." end
function GetUserPath() return userDir end
function MakeDir(path)
	if windows then return ffi.C._mkdir(path) == 0 end
	return ffi.C.mkdir(path, 493) == 0
end
-- Node does the compression; PoB only sees plain XML here.
function Deflate() return "" end
function Inflate() return "" end
function ConPrintf(fmt, ...) end

function PCall(func, ...)
	local ret = { xpcall(func, function(e) return debug.traceback(e, 2) end, ...) }
	if ret[1] then return nil, unpack(ret, 2, table.maxn(ret)) end
	return ret[2]
end
local function chunk(name)
	if not name:match("%.lua$") then name = name .. ".lua" end
	local func, err = loadfile(name)
	if not func then error("cannot load " .. name .. ": " .. tostring(err)) end
	return func
end
function LoadModule(name, ...) return chunk(name)(...) end
function PLoadModule(name, ...) return PCall(chunk(name), ...) end

do
	local file = assert(io.open("Launch.lua", "r"))
	local source = file:read("*a"):gsub("^#[^\n]*", "")
	file:close()
	assert(loadstring(source, "@Launch.lua"))()
end
function launch:CheckForUpdate() end
function launch:DownloadPage(_, callback) callback(nil, "offline") end
launch.installedMode = true
run("OnInit")
if launch.promptMsg then
	io.stderr:write(StripEscapes(launch.promptMsg), "\n")
	os.exit(1)
end
run("OnFrame")

host = { frame = function() run("OnFrame") end, build = function() return main.modes.BUILD end }

local json = require("dkjson")
local api = dofile(engineDir .. "/api.lua")

local function send(t)
	out:write(json.encode(t), "\n")
	out:flush()
end
host.emit = function(id, value) send { id = id, partial = value } end

send { ready = true, version = launch.versionNumber }
for line in io.stdin:lines() do
	local req = json.decode(line)
	if req then
		local func = api[req.method]
		if not func then
			send { id = req.id, error = "unknown method " .. tostring(req.method) }
		else
			local ok, res = xpcall(func, function(e) return debug.traceback(tostring(e), 2) end, req.params or {}, req.id)
			if ok then send { id = req.id, result = res == nil and json.null or res }
			else send { id = req.id, error = res } end
		end
	end
end
