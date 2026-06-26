# ============================================================
#  Obsidian Brainstorm — Setup & Vault Manager
#  Double-click this file to configure Claude + Obsidian
# ============================================================

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$MCP_DIR    = "$env:APPDATA\obsidian-brainstorm"
$CFG_FILE   = "$MCP_DIR\config.json"
$CLAUDE_CFG = "$env:APPDATA\Claude\claude_desktop_config.json"
$MCP_DIR_SCRIPT = Split-Path -Parent $MyInvocation.MyCommand.Path
$MCP_JS         = Join-Path $MCP_DIR_SCRIPT "dist\index.js"

# ─── Helpers ──────────────────────────────────────────────────────────────────

function Show-Msg($title, $text, $icon = [System.Windows.Forms.MessageBoxIcon]::Information) {
    [System.Windows.Forms.MessageBox]::Show($text, $title, [System.Windows.Forms.MessageBoxButtons]::OK, $icon) | Out-Null
}

function Pick-Folder($desc) {
    $d = New-Object System.Windows.Forms.FolderBrowserDialog
    $d.Description = $desc
    $d.ShowNewFolderButton = $false
    $d.RootFolder = [System.Environment+SpecialFolder]::MyComputer
    if ($d.ShowDialog() -eq "OK") { return $d.SelectedPath }
    return $null
}

function Is-Vault($folder) { Test-Path (Join-Path $folder ".obsidian") }

function Read-Cfg {
    if (-not (Test-Path $CFG_FILE)) { return @{ vaults = @{}; active = "" } }
    try { return Get-Content $CFG_FILE -Raw | ConvertFrom-Json } catch { return @{ vaults = @{}; active = "" } }
}

function Write-Cfg($cfg) {
    New-Item -ItemType Directory -Force $MCP_DIR | Out-Null
    $cfg | ConvertTo-Json -Depth 5 | Out-File $CFG_FILE -Encoding UTF8
}

function Update-ClaudeConfig {
    $raw = if (Test-Path $CLAUDE_CFG) { Get-Content $CLAUDE_CFG -Raw -Encoding UTF8 } else { "{}" }
    try { $config = $raw | ConvertFrom-Json } catch { $config = [PSCustomObject]@{} }

    if (-not $config.PSObject.Properties["mcpServers"]) {
        $config | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue ([PSCustomObject]@{})
    }
    $entry = [PSCustomObject]@{ command = "node"; args = @($MCP_JS.Replace("\","\\")) }
    if ($config.mcpServers.PSObject.Properties["obsidian"]) {
        $config.mcpServers.obsidian = $entry
    } else {
        $config.mcpServers | Add-Member -NotePropertyName "obsidian" -NotePropertyValue $entry
    }
    $config | ConvertTo-Json -Depth 10 | Out-File $CLAUDE_CFG -Encoding UTF8
}

# ─── Main Window ──────────────────────────────────────────────────────────────

$form = New-Object System.Windows.Forms.Form
$form.Text = "Obsidian Brainstorm — Vault Manager"
$form.Size = New-Object System.Drawing.Size(560, 500)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.BackColor = [System.Drawing.Color]::White
$form.Font = New-Object System.Drawing.Font("Segoe UI", 10)

# Title
$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text = "🔗  Obsidian Brainstorm — Vault Manager"
$lblTitle.Font = New-Object System.Drawing.Font("Segoe UI", 13, [System.Drawing.FontStyle]::Bold)
$lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(80, 50, 160)
$lblTitle.AutoSize = $true
$lblTitle.Location = New-Object System.Drawing.Point(20, 20)
$form.Controls.Add($lblTitle)

$lblSub = New-Object System.Windows.Forms.Label
$lblSub.Text = "Add, remove, or switch between your Obsidian Vaults connected to Claude."
$lblSub.AutoSize = $false
$lblSub.Size = New-Object System.Drawing.Size(510, 30)
$lblSub.Location = New-Object System.Drawing.Point(20, 55)
$lblSub.ForeColor = [System.Drawing.Color]::DimGray
$form.Controls.Add($lblSub)

# Vault list
$lblVaultList = New-Object System.Windows.Forms.Label
$lblVaultList.Text = "Configured Vaults:"
$lblVaultList.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$lblVaultList.AutoSize = $true
$lblVaultList.Location = New-Object System.Drawing.Point(20, 95)
$form.Controls.Add($lblVaultList)

$listBox = New-Object System.Windows.Forms.ListBox
$listBox.Size = New-Object System.Drawing.Size(510, 160)
$listBox.Location = New-Object System.Drawing.Point(20, 115)
$listBox.Font = New-Object System.Drawing.Font("Consolas", 9)
$form.Controls.Add($listBox)

function Refresh-List {
    $listBox.Items.Clear()
    $cfg = Read-Cfg
    $vaults = $cfg.vaults
    if ($vaults -is [PSCustomObject]) {
        $vaults.PSObject.Properties | ForEach-Object {
            $marker = if ($_.Name -eq $cfg.active) { "✅ [ACTIVE]" } else { "        " }
            $listBox.Items.Add("$marker  $($_.Name)  →  $($_.Value)") | Out-Null
        }
    }
    if ($listBox.Items.Count -eq 0) { $listBox.Items.Add("(no vaults configured yet)") | Out-Null }
}

Refresh-List

# Buttons row 1
$btnAdd = New-Object System.Windows.Forms.Button
$btnAdd.Text = "➕  Add Vault"
$btnAdd.Size = New-Object System.Drawing.Size(150, 38)
$btnAdd.Location = New-Object System.Drawing.Point(20, 290)
$btnAdd.BackColor = [System.Drawing.Color]::FromArgb(100, 70, 200)
$btnAdd.ForeColor = [System.Drawing.Color]::White
$btnAdd.FlatStyle = "Flat"; $btnAdd.FlatAppearance.BorderSize = 0
$btnAdd.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$btnAdd.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnAdd)

$btnSetActive = New-Object System.Windows.Forms.Button
$btnSetActive.Text = "✅  Set as Active"
$btnSetActive.Size = New-Object System.Drawing.Size(150, 38)
$btnSetActive.Location = New-Object System.Drawing.Point(185, 290)
$btnSetActive.BackColor = [System.Drawing.Color]::FromArgb(34, 139, 34)
$btnSetActive.ForeColor = [System.Drawing.Color]::White
$btnSetActive.FlatStyle = "Flat"; $btnSetActive.FlatAppearance.BorderSize = 0
$btnSetActive.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$btnSetActive.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnSetActive)

$btnRemove = New-Object System.Windows.Forms.Button
$btnRemove.Text = "🗑  Remove"
$btnRemove.Size = New-Object System.Drawing.Size(120, 38)
$btnRemove.Location = New-Object System.Drawing.Point(350, 290)
$btnRemove.BackColor = [System.Drawing.Color]::FromArgb(180, 50, 50)
$btnRemove.ForeColor = [System.Drawing.Color]::White
$btnRemove.FlatStyle = "Flat"; $btnRemove.FlatAppearance.BorderSize = 0
$btnRemove.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$btnRemove.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnRemove)

# Status label
$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = ""
$lblStatus.AutoSize = $false
$lblStatus.Size = New-Object System.Drawing.Size(510, 30)
$lblStatus.Location = New-Object System.Drawing.Point(20, 345)
$lblStatus.ForeColor = [System.Drawing.Color]::DimGray
$form.Controls.Add($lblStatus)

# Save & Close
$btnSave = New-Object System.Windows.Forms.Button
$btnSave.Text = "💾  Save & Register with Claude"
$btnSave.Size = New-Object System.Drawing.Size(260, 42)
$btnSave.Location = New-Object System.Drawing.Point(20, 400)
$btnSave.BackColor = [System.Drawing.Color]::FromArgb(34, 139, 34)
$btnSave.ForeColor = [System.Drawing.Color]::White
$btnSave.FlatStyle = "Flat"; $btnSave.FlatAppearance.BorderSize = 0
$btnSave.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnSave.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnSave)

$btnClose = New-Object System.Windows.Forms.Button
$btnClose.Text = "Close"
$btnClose.Size = New-Object System.Drawing.Size(100, 42)
$btnClose.Location = New-Object System.Drawing.Point(295, 400)
$btnClose.FlatStyle = "Flat"
$btnClose.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnClose)

# ─── Events ───────────────────────────────────────────────────────────────────

$btnAdd.Add_Click({
    $picked = Pick-Folder "Select your Obsidian Vault folder"
    if ($null -eq $picked) { return }
    if (-not (Is-Vault $picked)) {
        $lblStatus.Text = "⚠  This folder doesn't look like an Obsidian Vault (.obsidian not found)."
        $lblStatus.ForeColor = [System.Drawing.Color]::OrangeRed
        return
    }
    $vaultName = Split-Path -Leaf $picked
    $nameInput = [Microsoft.VisualBasic.Interaction]::InputBox("Enter a name for this vault:", "Vault Name", $vaultName)
    if ([string]::IsNullOrWhiteSpace($nameInput)) { return }

    $cfg = Read-Cfg
    if ($cfg.vaults -isnot [PSCustomObject]) { $cfg.vaults = [PSCustomObject]@{} }
    $cfg.vaults | Add-Member -NotePropertyName $nameInput -NotePropertyValue $picked -Force
    if ([string]::IsNullOrWhiteSpace($cfg.active)) { $cfg.active = $nameInput }
    Write-Cfg $cfg
    Refresh-List
    $lblStatus.Text = "✅  Vault '$nameInput' added."
    $lblStatus.ForeColor = [System.Drawing.Color]::Green
})

$btnSetActive.Add_Click({
    $selected = $listBox.SelectedItem
    if ($null -eq $selected -or $selected -like "*(no vaults*") { return }
    $parts = $selected -split "→"
    $rawName = $parts[0] -replace "✅ \[ACTIVE\]", "" -replace "^\s+|\s+$", ""
    $cfg = Read-Cfg
    $cfg.active = $rawName
    Write-Cfg $cfg
    Refresh-List
    $lblStatus.Text = "✅  Active vault set to '$rawName'."
    $lblStatus.ForeColor = [System.Drawing.Color]::Green
})

$btnRemove.Add_Click({
    $selected = $listBox.SelectedItem
    if ($null -eq $selected -or $selected -like "*(no vaults*") { return }
    $parts = $selected -split "→"
    $rawName = $parts[0] -replace "✅ \[ACTIVE\]", "" -replace "^\s+|\s+$", ""
    $confirm = [System.Windows.Forms.MessageBox]::Show(
        "Remove vault '$rawName' from the list?`n(Your actual files will NOT be deleted.)",
        "Confirm Remove",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question
    )
    if ($confirm -ne "Yes") { return }
    $cfg = Read-Cfg
    $cfg.vaults.PSObject.Properties.Remove($rawName)
    if ($cfg.active -eq $rawName) { $cfg.active = "" }
    Write-Cfg $cfg
    Refresh-List
    $lblStatus.Text = "🗑  Vault '$rawName' removed."
    $lblStatus.ForeColor = [System.Drawing.Color]::Gray
})

$btnSave.Add_Click({
    try {
        Update-ClaudeConfig
        Show-Msg "All done! ✅" (
            "Configuration saved and Claude Desktop has been updated.`n`n" +
            "Please RESTART Claude Desktop for the changes to take effect.`n`n" +
            "After restarting, just ask Claude about your Obsidian notes!"
        )
        $form.Close()
    } catch {
        Show-Msg "Error" "Something went wrong:`n$_" ([System.Windows.Forms.MessageBoxIcon]::Error)
    }
})

$btnClose.Add_Click({ $form.Close() })

Add-Type -AssemblyName Microsoft.VisualBasic
$form.ShowDialog() | Out-Null
