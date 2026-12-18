#!/bin/sh
# Build on the target host. x64 uses the UOS 20 sysroot, ARM64 uses the
# build host's libcap-dev and libselinux1-dev. Stage notices and source.
set -eu
export LC_ALL=C

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  echo "Usage: $0 GLIBC_2_28_SYSROOT|arm64 OUTPUT_DIRECTORY [DISTFILES_DIRECTORY]" >&2
  exit 2
fi
case "$(uname -sm):$1" in
  'Linux aarch64:arm64') multiarch=aarch64-linux-gnu ;;
  'Linux x86_64:arm64') echo 'Use a native ARM64 host.' >&2; exit 1 ;;
  'Linux x86_64:'*) multiarch=x86_64-linux-gnu; sysroot=$(realpath "$1") ;;
  *) echo 'Unsupported Bubblewrap build host or target.' >&2; exit 1 ;;
esac
mkdir -p "$2"
output=$(realpath "$2")
distfiles=${3:-}
if [ -n "$distfiles" ]; then distfiles=$(realpath "$distfiles"); fi
version=0.13.1
source_archive="bubblewrap-$version.tar.xz"
libcap_devel='libcap-dev_2.25-2_amd64.deb'
selinux_devel='libselinux1-dev_2.8.1-1+rebuild_amd64.deb'
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"

download() {
  archive=$1
  source=$2
  sha=$3
  if [ -n "$distfiles" ] && [ -f "$distfiles/$archive" ]; then
    cp "$distfiles/$archive" "$archive"
  else
    curl --fail --silent --show-error --location --retry 2 --connect-timeout 15 \
      --max-time 90 "$source/$archive" --output "$archive"
  fi
  printf '%s  %s\n' "$sha" "$archive" | sha256sum -c -
}

download "$source_archive" "https://github.com/containers/bubblewrap/releases/download/v$version" \
  '0e85c8702248b8dd64144f594147553650cdd0e4c951690345faace79c217c4d'
tar --no-same-owner -xJf "$source_archive"
if [ "$multiarch" = aarch64-linux-gnu ]; then
  deps=/usr
  set --
else
  libdir="$sysroot/lib/$multiarch"
  if [ ! -f "$libdir/libselinux.so.1" ] || [ ! -d "$sysroot/usr/lib/gcc/$multiarch/8" ]; then
    echo 'The sysroot must contain UOS libselinux and GNU C libgcc 8.' >&2
    exit 1
  fi
  download "$libcap_devel" 'https://uos.deepin.cn/uos/pool/main/libc/libcap2' \
    '4578be676cc590c776d67c288201f640bfb4ad1cd93943968f6ac14896c9fa4d'
  download "$selinux_devel" 'https://uos.deepin.cn/uos/pool/main/libs/libselinux' \
    '36a8196212839a9ea2f8f1061a05566f5a18e542e06409e6a574fedc25bdbb32'
  dpkg-deb -x "$libcap_devel" deps
  dpkg-deb -x "$selinux_devel" deps
  deps="$scratch/deps/usr"
  set -- --sysroot="$sysroot" -B"$sysroot/usr/lib/$multiarch/" \
    -L"$sysroot/usr/lib/gcc/$multiarch/8" -L"$libdir" -Wl,-rpath-link,"$libdir"
fi
source_dir="bubblewrap-$version"

# Match upstream Meson defaults for SELinux, debug logging and kernel support.
# Link libcap statically under its BSD license so minimal Linux hosts can run it.
printf '#define PACKAGE_STRING "bubblewrap %s"\n' "$version" > config.h
printf '#define HAVE_SELINUX 1\n#define HAVE_SELINUX_2_3 1\n' >> config.h
"${CC:-gcc}" "$@" \
  -D_GNU_SOURCE -D_FORTIFY_SOURCE=2 -O2 -fPIE -pie -fstack-protector-strong \
  -Wformat -Werror=format-security -Wl,-z,relro,-z,now,-z,noexecstack \
  -I"$scratch" -I"$deps/include" \
  "$source_dir/bubblewrap.c" "$source_dir/bind-mount.c" "$source_dir/network.c" \
  "$source_dir/utils.c" "$source_dir/chroot_realpath.c" "$source_dir/safe_openat.c" \
  "$deps/lib/$multiarch/libcap.a" \
  -Wl,-l:libselinux.so.1 -o bwrap

max_glibc=$(readelf --version-info bwrap | sed -n 's/.*Name: GLIBC_\([0-9.]*\).*/\1/p' | sort -V | tail -n 1)
test -n "$max_glibc"
if [ "$multiarch" = x86_64-linux-gnu ] && [ "$(printf '2.28\n%s\n' "$max_glibc" | sort -V | tail -n 1)" != '2.28' ]; then
  echo "Expected a glibc 2.28-compatible binary, found ${max_glibc:-no glibc symbols}." >&2
  exit 1
fi

./bwrap --version | grep -Fx "bubblewrap $version"
install -m 0755 bwrap "$output/bwrap"
install -m 0644 "$source_dir/COPYING" "$output/bubblewrap-LGPL-2.1.txt"
install -m 0644 "$deps/share/doc/libcap-dev/copyright" "$output/libcap-BSD-3-Clause.txt"
install -m 0644 "$source_archive" "$output/$source_archive"
sha256sum "$output/bwrap"
