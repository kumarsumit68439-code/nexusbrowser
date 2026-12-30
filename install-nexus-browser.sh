#!/usr/bin/env bash
# Nexus Browser: based on Obscura (Apache-2.0) https://github.com/h4ckf0r0day/obscura
set -e
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)  P=x86_64-linux ;;
  Linux-aarch64) P=aarch64-linux ;;
  Darwin-arm64)  P=aarch64-macos ;;
  Darwin-x86_64) P=x86_64-macos ;;
  *) echo "Platform support nahi hai"; exit 1 ;;
esac
D="$HOME/.local/share/nexus-browser"
mkdir -p "$D" "$HOME/.local/bin"
curl -fL "https://github.com/h4ckf0r0day/obscura/releases/latest/download/obscura-$P.tar.gz" | tar xz -C "$D"
curl -fL https://raw.githubusercontent.com/h4ckf0r0day/obscura/main/LICENSE -o "$D/LICENSE"
ln -sf "$D/obscura" "$HOME/.local/bin/nexus-browser"
echo "✅ Installed: ~/.local/bin/nexus-browser"
