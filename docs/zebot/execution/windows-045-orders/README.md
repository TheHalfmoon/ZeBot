# Newly eligible work after 4251a221

Run node --test --test-concurrency=1 acceptance/W01.test.mjs acceptance/W09.test.mjs acceptance/W14.test.mjs acceptance/W20.test.mjs acceptance/W32.test.mjs acceptance/W35.test.mjs with Node 26.12.1 and the staged MCP SDK. [36 passed](orders.txt). The root offline frozen installation, intake, TypeScript and composition checks passed. No live integration was counted.

- [W09](../../../../packages/schedules/README.md) now offers local reminders under a two-stage owner decision. External actions, physical notifications and authenticated cross-device transfer remain open.
- [W14](../../../../apps/connections/README.md) uses real loopback SDK peers. Review exposed a ticket that survived externally revoked authority. W14 now retires it before recovery. Hosted OAuth and desktop selection remain open.
- [W20](../../../../packages/voice/README.md) accepts text events and inhibits locally. Four tests cover Arabic correction, stop priority, echo and expired captures. No microphone, speech synthesis or remote receipt qualification.
- [W32](../../../../tools/restore/README.md) repaired a synthetic backup while denying erased data. The offline file and the live authority were distinct. No physical restore or user trial.
- [W35](../../../../apps/mobile/README.md) has a bilingual, independent local editor and typed SAR arithmetic. A React Native scroll ref type error was fixed before export. Review prompted a backup warning and preserving scroll position after editing. No model or device pairing yet. [Bundle and manifest hashes](../evidence/W35/metro.json) cover the isolated build. No device or native qualification is implied.

## Mobile reproduction

Use an empty disposable directory outside the root workspace. Copy apps/mobile there, including the separate lock and workspace file. Use the pinned package manager and a vetted isolated cache. Set EXPO_NO_TELEMETRY=1 and EXPO_OFFLINE=1.

```text
pnpm install --offline --ignore-scripts --ignore-pnpmfile --frozen-lockfile
node node_modules/typescript/bin/tsc --noEmit
node node_modules/expo/bin/cli export --platform all --max-workers 1 --output-dir verify-export2
node node_modules/expo/bin/cli prebuild --no-install --platform android --template ./node_modules/expo/template.tgz
```

The first generated manifest included broad default permissions. The regenerated source disables backup and explicitly removes seven permissions. The merged manifest needs native verification. No reviewed Gradle or CocoaPods locks or Apple toolchain were present. Android SDK 35 was present. The pinned RN release expects SDK 37, build tools 37.0.0 and NDK 27.1.12297006. Do not replace native pins or count JavaScript bundles as installable apps.
