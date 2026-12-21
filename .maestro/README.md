# Kirkit Maestro E2E Test Flows

These flows drive the real Android APK/emulator tap-by-tap using Kirkit's existing accessibility labels.

## Prerequisites
1. Install Android platform-tools (`adb`) and [Maestro](https://maestro.mobile.dev):
   - Windows/macOS/Linux: follow https://docs.maestro.dev/getting-started/installing-maestro
2. Connect an Android phone via USB (with USB Debugging ON) **or** start an Android emulator.
3. Install the Kirkit preview/dev APK (`com.ashishpundir.kirkit`) and **sign in once manually with Google** (flows do not clear app state so the saved session stays active).

## Run all flows
```sh
maestro test .maestro/
```

## Run a single flow
```sh
maestro test .maestro/01-create-and-score-match.yaml
```

## Stress test (random taps for crash hunting)
```sh
adb shell monkey -p com.ashishpundir.kirkit --throttle 100 -v 500
```
