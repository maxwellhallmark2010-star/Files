-- Put in StarterPlayer > StarterPlayerScripts (LocalScript). In-game widget panel.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Lighting = game:GetService("Lighting")
local TweenService = game:GetService("TweenService")

local remote = ReplicatedStorage:WaitForChild("RegenerateCity")
local gui = Instance.new("ScreenGui")
gui.Name, gui.ResetOnSpawn = "CityWidget", false
gui.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")

local panel = Instance.new("Frame")
panel.Size, panel.Position = UDim2.fromOffset(220, 150), UDim2.fromOffset(16, 16)
panel.BackgroundColor3, panel.BackgroundTransparency = Color3.fromRGB(25, 28, 38), 0.1
panel.Parent = gui
Instance.new("UICorner", panel).CornerRadius = UDim.new(0, 12)
local pad = Instance.new("UIPadding", panel)
pad.PaddingTop, pad.PaddingBottom, pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 12), UDim.new(0, 12), UDim.new(0, 12), UDim.new(0, 12)
local list = Instance.new("UIListLayout", panel)
list.Padding, list.SortOrder = UDim.new(0, 8), Enum.SortOrder.LayoutOrder

local function label(text, order, size)
	local l = Instance.new("TextLabel")
	l.Size, l.BackgroundTransparency, l.LayoutOrder = UDim2.new(1, 0, 0, size), 1, order
	l.Text, l.TextColor3, l.Font, l.TextSize = text, Color3.new(1, 1, 1), Enum.Font.GothamBold, size - 4
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.Parent = panel
	return l
end

local function button(text, order, color, onClick)
	local b = Instance.new("TextButton")
	b.Size, b.LayoutOrder, b.BackgroundColor3 = UDim2.new(1, 0, 0, 34), order, color
	b.Text, b.TextColor3, b.Font, b.TextSize = text, Color3.new(1, 1, 1), Enum.Font.GothamMedium, 14
	b.AutoButtonColor = true
	b.Parent = panel
	Instance.new("UICorner", b).CornerRadius = UDim.new(0, 8)
	b.Activated:Connect(onClick)
	return b
end

label("Low Poly City", 1, 22)
local info = label("Buildings: -", 2, 18)
info.Font, info.TextColor3 = Enum.Font.Gotham, Color3.fromRGB(180, 190, 210)

button("New City", 3, Color3.fromRGB(70, 120, 220), function() remote:FireServer() end)

local night = false
button("Toggle Day / Night", 4, Color3.fromRGB(90, 70, 160), function()
	night = not night
	TweenService:Create(Lighting, TweenInfo.new(1.5), {ClockTime = night and 21 or 14}):Play()
end)

local function refresh(city)
	info.Text = ("Buildings: %d   Seed: %d"):format(city:GetAttribute("Buildings") or 0, city:GetAttribute("Seed") or 0)
end
local function watch(city)
	refresh(city)
	city:GetAttributeChangedSignal("Buildings"):Connect(function() refresh(city) end)
end
workspace.ChildAdded:Connect(function(c) if c.Name == "City" then watch(c) end end)
local existing = workspace:FindFirstChild("City")
if existing then watch(existing) end
Lighting.ClockTime = 14
