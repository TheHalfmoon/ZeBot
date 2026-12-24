# W20. Fixed Windows desktop recognizer. The owner requests native consent
# for each utterance. Listing cultures never opens an audio input.
param(
    [Parameter(Mandatory=$true)][ValidateSet('list','listen')][string]$Mode,
    [string]$Language
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech
$engines = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
    Where-Object { $_.Culture.Name -cmatch '^(en|ar)-[A-Z]{2}$' })
if ($Mode -eq 'list') {
    ConvertTo-Json -Compress -InputObject @($engines | ForEach-Object { $_.Culture.Name } | Sort-Object -Unique)
    exit 0
}
$selected = $engines | Where-Object { $_.Culture.Name -ceq $Language } | Select-Object -First 1
if (-not $selected) { exit 2 }
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($selected)
try {
    $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
    $engine.SetInputToDefaultAudioDevice()
    $answer = $engine.Recognize([TimeSpan]::FromSeconds(6))
    if ($answer -and $answer.Confidence -ge 0.8) {
        ConvertTo-Json -Compress -InputObject @{ text=$answer.Text; culture=$Language }
    } else { exit 3 }
} finally {
    $engine.Dispose()
}
