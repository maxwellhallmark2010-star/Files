-- Put in ServerScriptService (Script). Builds a low poly city and listens for widget requests.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local GRID, BLOCK, STREET = 6, 60, 20 -- 6x6 blocks, 60 stud blocks, 20 stud streets
local PITCH = BLOCK + STREET
local PALETTE = {
	Color3.fromRGB(214, 220, 228), Color3.fromRGB(240, 196, 120), Color3.fromRGB(226, 130, 112),
	Color3.fromRGB(128, 178, 210), Color3.fromRGB(160, 200, 150), Color3.fromRGB(190, 160, 210),
}

local remote = Instance.new("RemoteEvent")
remote.Name = "RegenerateCity"
remote.Parent = ReplicatedStorage

local function part(parent, name, size, cframe, color, shape)
	local p = Instance.new("Part")
	p.Name, p.Size, p.CFrame, p.Color = name, size, cframe, color
	p.Anchored, p.Material, p.TopSurface, p.BottomSurface = true, Enum.Material.SmoothPlastic, Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
	if shape then p.Shape = shape end
	p.Parent = parent
	return p
end

local function wedge(parent, size, cframe, color)
	local w = Instance.new("WedgePart")
	w.Size, w.CFrame, w.Color, w.Anchored, w.Material = size, cframe, color, true, Enum.Material.SmoothPlastic
	w.Parent = parent
	return w
end

local function building(folder, rng, x, z)
	local w, d = rng:NextInteger(18, 40), rng:NextInteger(18, 40)
	local tall = rng:NextNumber() < 0.2
	local h = tall and rng:NextInteger(70, 130) or rng:NextInteger(14, 45)
	local color = PALETTE[rng:NextInteger(1, #PALETTE)]
	part(folder, "Building", Vector3.new(w, h, d), CFrame.new(x, h / 2, z), color)
	-- window bands (flat dark strips) for a stylised look
	for y = 8, h - 6, 10 do
		part(folder, "Windows", Vector3.new(w + 0.2, 3, d - 4), CFrame.new(x, y, z), Color3.fromRGB(60, 80, 100))
	end
	local roof = color:Lerp(Color3.new(0.2, 0.2, 0.25), 0.5)
	if not tall and rng:NextNumber() < 0.6 then -- gable roof from two wedges
		local rh = rng:NextInteger(6, 10)
		wedge(folder, Vector3.new(d, rh, w / 2), CFrame.new(x, h + rh / 2, z - w / 4) * CFrame.Angles(0, math.rad(90), 0), roof)
		wedge(folder, Vector3.new(d, rh, w / 2), CFrame.new(x, h + rh / 2, z + w / 4) * CFrame.Angles(0, math.rad(-90), 0), roof)
	else
		part(folder, "Roof", Vector3.new(w + 1, 1.5, d + 1), CFrame.new(x, h + 0.75, z), roof)
	end
	return 1
end

local function tree(folder, x, z)
	part(folder, "Trunk", Vector3.new(1.5, 5, 1.5), CFrame.new(x, 2.5, z), Color3.fromRGB(110, 80, 55))
	for i = 0, 1 do -- two blocks rotated 45 degrees -> chunky faceted canopy
		part(folder, "Leaves", Vector3.new(7 - i * 2, 6, 7 - i * 2), CFrame.new(x, 8 + i * 3, z) * CFrame.Angles(0, math.rad(45 * i), 0), Color3.fromRGB(80, 160, 95))
	end
end

local function generate(seed)
	local old = workspace:FindFirstChild("City")
	if old then old:Destroy() end
	local city = Instance.new("Folder")
	city.Name = "City"
	local rng = Random.new(seed)
	local size = GRID * PITCH + STREET
	local count = 0

	part(city, "Ground", Vector3.new(size + 200, 2, size + 200), CFrame.new(0, -1, 0), Color3.fromRGB(120, 175, 110))
	for i = 0, GRID do -- streets both directions with dashed center lines
		local c = (i - GRID / 2) * PITCH
		part(city, "Road", Vector3.new(size, 0.4, STREET), CFrame.new(0, 0.2, c), Color3.fromRGB(70, 72, 80))
		part(city, "Road", Vector3.new(STREET, 0.45, size), CFrame.new(c, 0.22, 0), Color3.fromRGB(70, 72, 80))
	end
	for bx = 1, GRID do
		for bz = 1, GRID do
			local cx = (bx - 0.5 - GRID / 2) * PITCH
			local cz = (bz - 0.5 - GRID / 2) * PITCH
			part(city, "Sidewalk", Vector3.new(BLOCK, 0.8, BLOCK), CFrame.new(cx, 0.4, cz), Color3.fromRGB(185, 185, 190))
			if rng:NextNumber() < 0.18 then -- park block
				part(city, "Park", Vector3.new(BLOCK - 6, 0.9, BLOCK - 6), CFrame.new(cx, 0.45, cz), Color3.fromRGB(100, 170, 100))
				for _ = 1, 5 do tree(city, cx + rng:NextInteger(-20, 20), cz + rng:NextInteger(-20, 20)) end
			else
				for qx = -1, 1, 2 do for qz = -1, 1, 2 do
					count += building(city, rng, cx + qx * BLOCK / 4, cz + qz * BLOCK / 4)
				end end
			end
		end
	end
	city:SetAttribute("Buildings", count)
	city:SetAttribute("Seed", seed)
	city.Parent = workspace

	local spawn = workspace:FindFirstChildOfClass("SpawnLocation") or Instance.new("SpawnLocation")
	spawn.Anchored, spawn.Position = true, Vector3.new(0, 1, 0)
	spawn.Parent = workspace
end

generate(os.time())

local last = 0
remote.OnServerEvent:Connect(function()
	if os.clock() - last < 3 then return end -- simple cooldown
	last = os.clock()
	generate(math.random(1, 1e6))
	for _, plr in game.Players:GetPlayers() do plr:LoadCharacter() end
end)
