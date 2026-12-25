# W20 + X12. Fixed Windows desktop recognizer & local TTS synthesizer.
# The owner requests native consent for microphone dictation.
# 'speak' uses local Windows System.Speech.Synthesis (zero network);
# 'synthWav' + 'listenWav' enable repeatable offline audio-file verification.
param(
    [Parameter(Mandatory=$true)][ValidateSet('list','listen','speak','synthWav','listenWav')][string]$Mode,
    [string]$Language = 'en-US',
    [string]$TextOrPath = '',
    [string]$OutWavPath = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech

if ($Mode -eq 'speak') {
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
        $voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like ($Language.Substring(0,2) + '*') } | Select-Object -First 1
        if (-not $voice) {
            ConvertTo-Json -Compress -InputObject @{ spoken=$false; culture=$Language; reason='voice_unavailable' }
            exit 0
        }
        $synth.SelectVoice($voice.VoiceInfo.Name)
        $synth.Speak($TextOrPath)
        ConvertTo-Json -Compress -InputObject @{ spoken=$true; culture=$Language; voice=($synth.Voice.Name) }
        exit 0
    } finally {
        $synth.Dispose()
    }
}

if ($Mode -eq 'synthWav') {
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
        $voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like ($Language.Substring(0,2) + '*') } | Select-Object -First 1
        if ($voice) { $synth.SelectVoice($voice.VoiceInfo.Name) }
        $synth.SetOutputToWaveFile($OutWavPath)
        $synth.Speak($TextOrPath)
        $synth.SetOutputToNull()
        ConvertTo-Json -Compress -InputObject @{ wav=$OutWavPath; culture=$Language; voice=($synth.Voice.Name) }
        exit 0
    } finally {
        $synth.Dispose()
    }
}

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
    if ($Mode -eq 'listenWav') {
        $engine.SetInputToWaveFile($TextOrPath)
        $answer = $engine.Recognize()
        if ($answer) {
            ConvertTo-Json -Compress -InputObject @{ text=$answer.Text; confidence=[Math]::Round($answer.Confidence, 3); culture=$Language }
        } else { exit 3 }
    } else {
        $engine.SetInputToDefaultAudioDevice()
        $answer = $engine.Recognize([TimeSpan]::FromSeconds(6))
        if ($answer -and $answer.Confidence -ge 0.8) {
            ConvertTo-Json -Compress -InputObject @{ text=$answer.Text; culture=$Language }
        } else { exit 3 }
    }
} finally {
    $engine.Dispose()
}
