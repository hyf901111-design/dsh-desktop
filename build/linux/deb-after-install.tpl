#!/bin/sh

set -e

executable='/opt/${sanitizedProductName}/${executable}'
launcher='/usr/bin/${executable}'
sandbox='/opt/${sanitizedProductName}/chrome-sandbox'
profile_source='/opt/${sanitizedProductName}/resources/apparmor-profile'
profile_target='/etc/apparmor.d/${executable}'

if command -v update-alternatives >/dev/null 2>&1; then
    if [ -L "$launcher" ] && [ "$(readlink "$launcher")" != '/etc/alternatives/${executable}' ]; then
        rm -f "$launcher"
    fi
    update-alternatives --install "$launcher" '${executable}' "$executable" 100 ||
        ln -sf "$executable" "$launcher"
else
    ln -sf "$executable" "$launcher"
fi

profile_loaded=false
if apparmor_status --enabled >/dev/null 2>&1 &&
    apparmor_parser --skip-kernel-load --debug "$profile_source" >/dev/null 2>&1 &&
    install -m 0644 "$profile_source" "$profile_target" &&
    ! ischroot &&
    apparmor_parser --replace --write-cache --skip-read-cache "$profile_target"; then
    profile_loaded=true
fi

# Package configuration runs as root. Probe the Chromium namespace path as an
# unprivileged account and keep the bundled setuid helper as a fallback.
if runuser -u nobody -- unshare --user --map-root-user --pid --net --fork true >/dev/null 2>&1 ||
    { [ "$profile_loaded" = true ] &&
        [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] &&
        [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null)" != 0 ] &&
        [ "$(cat /proc/sys/user/max_user_namespaces 2>/dev/null)" != 0 ]; }; then
    chmod 0755 "$sandbox"
else
    chown root:root "$sandbox"
    chmod 4755 "$sandbox"
fi

if command -v update-mime-database >/dev/null 2>&1; then
    update-mime-database /usr/share/mime || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi
