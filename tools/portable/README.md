# ZeBot development build for Windows x64

This local, unsigned development folder runs the W06 report experience. Open **ZeBot.exe** only in a complete build folder with a successful `manifest.json`. Keep its runtime files and notices together. No separate Node installation, cloud account, administrator rights or installer is needed to run it. No external redistribution or production approval is implied.

See manifest.json for the exact build version and source revision. Open Actions or press Ctrl+K to filter commands. Choose English or Arabic and preview a controlled test report. Use Details to inspect the decision, pause, resume or approve once. Save and reopen it with the same report details. History lists the latest 50 local report actions. Filter by sample, report number, date, language or outcome. Reopening a verified save requires the same sample and a fresh receipt check. Use Pending reports with the same sample selected to review a paused report after restart. Cancel a pending preview or recover an interrupted operation. Use only bundled synthetic data. This build has no general chat, live inference or personal data support. The portable folder includes its own runtimes. Saved reports and Electron profile data remain on the computer under `%APPDATA%\ZeBot\synthetic-reports`. They are shared by local W06 builds.

## Reproduce from the repository

Use the commit in `manifest.json`. Build from a clean checkout in the Windows development environment with Python 3.11 or later, Git, the W02 release ZIP under `%TEMP%\zebot-w02-runtime\electron-win32-x64.zip` and the W01 Node directory specified in `tools/portable/build.py`. Run the following from the checkout.

```powershell
python -I tools/portable/build.py
```

Each build creates a fresh folder under `D:\ZeBot-Astra\builds`. The builder selects committed Git objects, verifies both pinned runtimes and starts the actual packaged application with `--smoke` using a temporary report profile. The evidence folder contains screenshots of the start, preview, verified and Arabic views plus `desktop.json` measurements. The manifest lists the tested source commit and SHA-256 file checksums. Only the manifest itself is outside that list. The checksums detect drift against a trusted manifest. They do not authenticate a release.

Run `.\ZeBot.exe --smoke` from the resulting folder to repeat the native test without collecting screenshots. A local `--preview` build explicitly includes uncommitted changes and must not be used as commit evidence.

Close ZeBot before removing the specific build folder. To discard reports separately, first confirm no other build needs the shared synthetic profile, then remove only that profile directory. There is no uninstaller, updater or background service.

## Source and notices

Reuses the W02 Electron runtime and the W06 renderer, launcher checks and owner entry point. The bootstrap supplies bundled Node and resolves the two generated workspace imports to local package files at build time. The remaining runtime source bytes come from the checkout or the selected commit as indicated by the build mode. No pnpm links, donor install scripts or downloads are used.

Keep the Nod license and notice in resources/app/packages/memory and the source trace in resources/app/apps/shell. Keep Electron's LICENSE and LICENSES.chromium.html at the folder root, Node's LICENSE in resources/node, the OpenWorker and Electron notices under resources/app/labs/owner-spike/ui/notices, and the T3 Code and Effect notices under resources/app/labs/owner-spike/notices. See resources/app/packages/report/README.md for source adaptations. Dependency and distribution qualification remains open.
