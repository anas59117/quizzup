#!/usr/bin/env bash
set -euo pipefail

# Use the official universal release instead of compiling Homebrew's formula on
# Intel runners. Keep the executable beside its bundled setting presets.
version='2.49.1'
sha256='ff0f326038509375ba0406181d6c3c395250c0a451e0a4cf4e7f918a6ee27529'
install_dir="${RUNNER_TEMP:?RUNNER_TEMP is required}/quizzup-xcodegen-${version}"
archive="${install_dir}/xcodegen.artifactbundle.zip"
mkdir -p "$install_dir"
curl --fail --location --retry 3 \
  "https://github.com/yonaskolb/XcodeGen/releases/download/${version}/xcodegen.artifactbundle.zip" \
  --output "$archive"
printf '%s  %s\n' "$sha256" "$archive" | shasum -a 256 --check -
unzip -q -o "$archive" -d "$install_dir"
binary_dir="${install_dir}/xcodegen.artifactbundle/xcodegen-${version}-macosx/bin"
chmod +x "${binary_dir}/xcodegen"
"${binary_dir}/xcodegen" --version
printf '%s\n' "$binary_dir" >> "${GITHUB_PATH:?GITHUB_PATH is required}"
