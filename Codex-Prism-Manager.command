#!/bin/bash
# Codex Prism (macOS) — Double-click in Finder to install, launch, diagnose, or uninstall.
# Licensed under GPL-3.0-only
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

find_node_bin() {
  local cand=""
  if command -v node >/dev/null 2>&1; then
    cand="$(command -v node)"
    if [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  fi

  for cand in \
    /opt/homebrew/bin/node \
    /usr/local/bin/node \
    "$HOME/.volta/bin/node" \
    "$HOME/.asdf/shims/node" \
    "$HOME/.local/share/mise/shims/node"; do
    if [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  done

  if [ -d "$HOME/.nvm/versions/node" ]; then
    cand="$(ls -d "$HOME"/.nvm/versions/node/v*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  fi

  if [ -d "$HOME/.fnm/node-versions" ]; then
    cand="$(ls -d "$HOME"/.fnm/node-versions/v*/installation/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  fi

  return 1
}

NODE_BIN="$(find_node_bin || true)"

if [ -z "$NODE_BIN" ]; then
  echo ""
  echo "❌ 未检测到 Node.js（Codex Prism 需要 Node.js >= 22）。"
  echo ""
  echo "请任选一种方式安装 Node.js 后，再重新双击本文件："
  echo "  1. Homebrew:  brew install node"
  echo "  2. 官网安装包: https://nodejs.org/"
  echo ""
  read -r -p "按回车键关闭窗口..."
  exit 1
fi

NODE_VER="$("$NODE_BIN" -v 2>/dev/null || echo v0.0.0)"
NODE_MAJOR="$(printf '%s' "$NODE_VER" | sed -E 's/^v([0-9]+).*/\1/')"
if [ "${NODE_MAJOR:-0}" -lt 22 ]; then
  echo ""
  echo "⚠️ 当前检测到的 Node.js 版本为 $NODE_VER（位于 $NODE_BIN），建议升级到 >= 22。"
  echo "   若后续运行报错，请执行 brew upgrade node 或从 https://nodejs.org/ 安装最新 LTS。"
  echo ""
fi

exec "$NODE_BIN" "$SCRIPT_DIR/src/tools/mac-manager.mjs"
