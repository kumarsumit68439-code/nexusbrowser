#!/usr/bin/env bash
echo "🦀 Building Native Rust/V8 Obscura Engine Plugin for NexusBrowser..."
if ! command -v cargo &> /dev/null; then
  echo "❌ Rust (cargo) not installed. Install via: pkg install rust (or rustup.rs)"
  exit 1
fi
git clone https://github.com /tmp/obscura-build
cd /tmp/obscura-build
cargo build --release
mkdir -p "$HOME/.local/bin"
cp target/release/obscura "$HOME/.local/bin/obscura"
echo "✅ Native Obscura Engine installed at ~/.local/bin/obscura!"
