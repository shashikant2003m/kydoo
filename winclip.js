// The real Windows file clipboard, so copy / cut / paste works both ways with File Explorer.
// Uses PowerShell, which every Windows PC has. Paths go through standard input, never into the command.
const { execFile } = require('child_process');
const path = require('path');
const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

const START = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$in = $reader.ReadToEnd() | ConvertFrom-Json
`;
const WRITE = `${START}
if (-not $in.paths) { [Windows.Forms.Clipboard]::Clear(); exit }
$list = New-Object Collections.Specialized.StringCollection
foreach ($p in $in.paths) { [void]$list.Add($p) }
$data = New-Object Windows.Forms.DataObject
$data.SetFileDropList($list)
$effect = [byte[]]($(if ($in.cut) { 2 } else { 5 }), 0, 0, 0)
$data.SetData('Preferred DropEffect', (New-Object IO.MemoryStream(, $effect)))
[Windows.Forms.Clipboard]::SetDataObject($data, $true)
`;
const READ = `${START}
$data = [Windows.Forms.Clipboard]::GetDataObject()
$paths = @(); $cut = $false
if ($data.GetDataPresent('FileDrop')) {
  $paths = @($data.GetData('FileDrop'))
  $effect = $data.GetData('Preferred DropEffect')
  if ($effect) { $cut = ($effect.ReadByte() -band 2) -ne 0 }
}
ConvertTo-Json -Compress @{ paths = $paths; cut = $cut }
`;

const run = (script, input) => new Promise((resolve, reject) => {
  const child = execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { timeout: 8000, windowsHide: true, maxBuffer: 4e6 }, (error, out) => (error ? reject(error) : resolve(out)));
  child.stdin.end(JSON.stringify(input));
});

module.exports = {
  write: (paths, cut) => run(WRITE, { paths, cut }),
  read: async () => JSON.parse(await run(READ, {})),
};
