# Homebrew Cask template for Rentrer/homebrew-tap (Casks/codex-prism-mac.rb)
# Using a Cask with `auto_updates true` keeps Homebrew users on the exact same
# unified signed in-app updater (~/.codex-prism/update/versions/) as ZIP users.
cask "codex-prism-mac" do
  version "0.3.1"
  sha256 "REPLACE_WITH_RELEASE_ZIP_SHA256"

  url "https://github.com/Rentrer/codex-prism-mac/releases/download/v#{version}/Codex-Prism-macOS-v#{version}.zip"
  name "Codex Prism (macOS)"
  desc "Optical UI, Prism Dock, Wallpaper Studio & Pixel Companions for OpenAI Codex Desktop"
  homepage "https://github.com/Rentrer/codex-prism-mac"

  auto_updates true
  depends_on macos: ">= :ventura"
  depends_on formula: "node"

  postflight do
    system_command Formula["node"].opt_bin/"node",
                   args: ["#{staged_path}/Codex-Prism-macOS-v#{version}/bin/codex-prism.mjs", "install"]
  end

  uninstall_preflight do
    cli = Dir["#{Dir.home}/.codex-prism/update/versions/*/bin/codex-prism.mjs"].last
    if cli && File.exist?(cli)
      system_command Formula["node"].opt_bin/"node", args: [cli, "uninstall"]
    end
  end

  caveats <<~EOS
    Codex Prism has been installed into ~/.codex-prism/update/versions/ with
    ~/Applications/Codex (Prism).app and its LaunchAgent registered.

    Future updates happen directly inside Prism Dock (System -> Software updates)
    via signed release manifests, without quitting Codex.
  EOS
end
