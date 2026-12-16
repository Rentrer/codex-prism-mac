# Homebrew Formula template for Rentrer/homebrew-tap (Formula/codex-prism-mac.rb)
# When publishing v0.3.0:
#   1. Tag and push v0.3.0 on Rentrer/codex-prism-mac
#   2. Compute SHA-256 of https://github.com/Rentrer/codex-prism-mac/archive/refs/tags/v0.3.0.tar.gz
#   3. Copy this file to Rentrer/homebrew-tap/Formula/codex-prism-mac.rb with url & sha256 filled in
class CodexPrismMac < Formula
  desc "Optical UI, Prism Dock, Wallpaper Studio & Pixel Companions for OpenAI Codex Desktop on macOS"
  homepage "https://github.com/Rentrer/codex-prism-mac"
  url "https://github.com/Rentrer/codex-prism-mac/archive/refs/tags/v0.3.0.tar.gz"
  sha256 "REPLACE_WITH_RELEASE_TARBALL_SHA256"
  license "GPL-3.0-only"

  depends_on :macos
  depends_on "node"

  def install
    libexec.install Dir["*"]
    (bin/"codex-prism").write <<~EOS
      #!/bin/bash
      exec "#{Formula["node"].opt_bin}/node" "#{libexec}/bin/codex-prism.mjs" "$@"
    EOS
    chmod 0755, bin/"codex-prism"
  end

  def caveats
    <<~EOS
      Finish setup (creates ~/Applications/Codex (Prism).app and LaunchAgent):
        codex-prism install --launch

      Or open the interactive manager & 26.1212 diagnostics:
        codex-prism manage

      After future `brew upgrade codex-prism-mac`, the running daemon automatically
      detects the new version and reloads itself cleanly.
    EOS
  end

  test do
    assert_match "Usage:", shell_output("#{bin}/codex-prism help")
  end
end
