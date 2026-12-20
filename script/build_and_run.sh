#!/bin/bash

set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$project_root"

mode="${1:---run}"
machine_arch="$(uname -m)"
if [ "$machine_arch" = "arm64" ]; then
  formal_app="$project_root/dist-notarized/mac-arm64/EWork Odyssey.app"
else
  formal_app="$project_root/dist-notarized/mac/EWork Odyssey.app"
fi
formal_executable="$formal_app/Contents/MacOS/EWork Odyssey"
# Another copied app may have the same executable name and its own profile.
# Match only this checkout's actual app path, with literal regexp metacharacters.
formal_process_pattern="^$(printf '%s' "$formal_executable" | sed 's/[][\\.^$*+?(){}|]/\\&/g')([[:space:]]|$)"
formal_runtime_node="$formal_app/Contents/Resources/app/node_modules/node/bin/node"
workspace_runtime_node="$project_root/node_modules/node/bin/node"

stop_sherlock_apps() {
  pkill -f "$formal_process_pattern" 2>/dev/null || true
  for _attempt in $(seq 1 40); do
    if ! pgrep -f "$formal_process_pattern" >/dev/null; then
      return 0
    fi
    sleep 0.25
  done
  echo 'The previous EWork Odyssey process did not exit; refusing to verify a stale runtime.' >&2
  return 1
}

ensure_workspace_runtime() {
  if [ ! -x "$workspace_runtime_node" ]; then
    echo 'Workspace Node.js runtime is missing; rebuilding the node package.'
    npm rebuild node
  fi
  test -x "$workspace_runtime_node" || {
    echo "Workspace Node.js runtime could not be prepared at: $workspace_runtime_node" >&2
    exit 1
  }
}

build_formal_app() {
  stop_sherlock_apps
  ensure_workspace_runtime
  npm run package:formal:dir
  test -x "$formal_executable" || {
    echo "EWork Odyssey executable was not built at: $formal_executable" >&2
    exit 1
  }
  test -x "$formal_runtime_node" || {
    echo "Bundled Node.js runtime was not built at: $formal_runtime_node" >&2
    exit 1
  }
  codesign --verify --deep --strict --verbose=2 "$formal_app"
}

open_formal_app() {
  # Packaging takes minutes. An app reopened in that interval still owns the
  # Electron singleton, even when its on-disk bundle has since been replaced.
  stop_sherlock_apps
  open -na "$formal_app"
}

case "$mode" in
  --run)
    build_formal_app
    open_formal_app
    ;;
  --verify)
    build_formal_app
    open_formal_app
    stable_checks=0
    for _attempt in $(seq 1 80); do
      if pgrep -f "$formal_process_pattern" >/dev/null; then
        stable_checks=$((stable_checks + 1))
        if [ "$stable_checks" -ge 4 ]; then
          echo 'EWork Odyssey is running.'
          exit 0
        fi
      else
        stable_checks=0
      fi
      sleep 0.5
    done
    echo 'EWork Odyssey did not stay running.' >&2
    exit 1
    ;;
  --debug)
    build_formal_app
    exec /usr/bin/lldb -- "$formal_executable"
    ;;
  --logs)
    build_formal_app
    open_formal_app
    exec /usr/bin/log stream --style compact --predicate 'process == "EWork Odyssey"'
    ;;
  --telemetry)
    build_formal_app
    open_formal_app
    exec /usr/bin/log stream --style compact --predicate 'subsystem == "com.evanarts.sherlock"'
    ;;
  --formal)
    stop_sherlock_apps
    test "$machine_arch" = "arm64" || {
      echo 'The local formal release currently supports Apple Silicon only.' >&2
      exit 1
    }
    node "$project_root/scripts/verify-formal-git-state.mjs" --repo "$project_root"
    legacy_identity='8B8FCCFB659D94D5C9A9CE2B735EB0FAE457CC7B'
    developer_identity='DDFBC7F4DA5EC49721E454BB06329C6D1E8A7B9F'
    signing_identities="$(security find-identity -v -p codesigning)"
    printf '%s\n' "$signing_identities" | grep -F "$legacy_identity" | grep -F 'Sherlock Desktop Update Signing' >/dev/null || {
      echo 'The Sherlock Desktop Update Signing identity is not prepared.' >&2
      exit 1
    }
    printf '%s\n' "$signing_identities" | grep -F "$developer_identity" | grep -F 'Developer ID Application: yafeng he (FAV8TLDK73)' >/dev/null || {
      echo 'The Developer ID Application identity is not prepared.' >&2
      exit 1
    }
    skip_notarization="${SHERLOCK_SKIP_MACOS_NOTARIZATION:-0}"
    # The two signed app bundles must be readable in /Applications. Host
    # umask differences also invalidate large sections of the ZIP directory.
    original_umask="$(umask)"
    umask 022
    bridge_options=(--identity "$legacy_identity")
    if [ "$skip_notarization" = 1 ]; then
      npm run prepare:bundled-plugin-profile
      npm run build
      CSC_NAME="$developer_identity" ./node_modules/.bin/electron-builder --mac --arm64 --publish never \
        --config electron-builder.notarized.cjs --config.mac.notarize=false
      npm run verify:package:mac -- --app "$formal_app"
      bridge_options+=(--allow-unnotarized-app)
    else
      APPLE_API_KEY="${APPLE_API_KEY:-/Users/heyafeng/Downloads/AuthKey_KSJ7725349.p8}"
      APPLE_API_KEY_ID="${APPLE_API_KEY_ID:-KSJ7725349}"
      APPLE_API_ISSUER="${APPLE_API_ISSUER:-840d0b5c-4924-4f62-8a86-6201e832a4d6}"
      export APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER
      test -f "$APPLE_API_KEY" || {
        echo "The App Store Connect API key is missing: $APPLE_API_KEY" >&2
        exit 1
      }

      CSC_NAME="$developer_identity" npm run package:mac:notarized:arm64
      xcrun stapler validate "$formal_app"
    fi

    notarized_dmg="$project_root/dist-notarized/sherlock-mac-arm64.dmg"
    release_version="$(node -p "require('./package.json').version")"
    node "$project_root/scripts/build-legacy-migration-bridge.mjs" \
      --version "$release_version" \
      --app "$formal_app" \
      --output "$project_root/dist-legacy" \
      "${bridge_options[@]}"
    if [ "$skip_notarization" != 1 ]; then
      xcrun notarytool submit "$notarized_dmg" \
        --key "$APPLE_API_KEY" \
        --key-id "$APPLE_API_KEY_ID" \
        --issuer "$APPLE_API_ISSUER" \
        --wait
      xcrun stapler staple "$notarized_dmg"
      xcrun stapler validate "$formal_app"
      xcrun stapler validate "$notarized_dmg"
      spctl --assess --type execute --verbose=2 "$formal_app"
      spctl --assess --type open --context context:primary-signature --verbose=2 "$notarized_dmg"
    fi
    node "$project_root/scripts/refresh-mac-update-metadata.mjs" \
      --metadata "$project_root/dist-notarized/latest-mac.yml" \
      --dmg "$notarized_dmg"
    codesign --verify --deep --strict --verbose=2 "$formal_app"
    codesign --verify --verbose=2 "$notarized_dmg"
    hdiutil verify "$notarized_dmg"
    node "$project_root/scripts/prepare-macos-dual-release.mjs" \
      --version "$release_version" \
      --arch arm64 \
      --legacy "$project_root/dist-legacy" \
      --notarized "$project_root/dist-notarized" \
      --output "$project_root/dist-release"
    umask "$original_umask"
    test -d "$formal_app" || {
      echo "Formal EWork Odyssey app was not built at: $formal_app" >&2
      exit 1
    }
    formal_smoke_user_data="$(mktemp -d /tmp/sherlock-formal-smoke.XXXXXX)"
    open -na "$formal_app" --args "--sherlock-user-data-dir=$formal_smoke_user_data"
    ;;
  *)
    echo 'Usage: ./script/build_and_run.sh [--run|--verify|--debug|--logs|--telemetry|--formal]' >&2
    exit 2
    ;;
esac
