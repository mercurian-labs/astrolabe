# The Almagist desktop app for macOS from mercurian-labs/almagist releases. See ../README.md.
cask "almagist" do
  arch arm: "arm64", intel: "x64"

  version "0.1.11"
  sha256 arm:   "REPLACE_WITH_SHA256", # Almagist-#{version}-arm64.dmg
         intel: "REPLACE_WITH_SHA256"  # Almagist-#{version}-x64.dmg

  url "https://github.com/mercurian-labs/almagist/releases/download/v#{version}/Almagist-#{version}-#{arch}.dmg",
      verified: "github.com/mercurian-labs/almagist/"
  name "Almagist"
  desc "Desktop control surface for local coding agents"
  homepage "https://almagist.app/"

  livecheck do
    url :url
    strategy :github_latest
  end

  # The app updates itself from the same releases.
  auto_updates true
  depends_on macos: ">= :monterey"

  app "Almagist.app"

  # ~/.almagist holds threads and settings shared with the CLI, so zap leaves it.
  zap trash: [
    "~/Library/Application Support/almagist",
    "~/Library/Caches/com.mercurian.almagist",
    "~/Library/Caches/com.mercurian.almagist.ShipIt",
    "~/Library/HTTPStorages/com.mercurian.almagist",
    "~/Library/Preferences/com.mercurian.almagist.plist",
    "~/Library/Saved Application State/com.mercurian.almagist.savedState",
  ]
end
