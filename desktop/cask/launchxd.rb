# frozen_string_literal: true

# A draft for our own tap (rishabh21g/homebrew-launchxd, Casks/launchxd.rb). Nothing reads it here.
# Fill in the version and both sums from the published release: shasum -a 256 LaunchXd-<version>-<arch>.dmg
cask "launchxd" do
  arch arm: "arm64", intel: "x64"

  version "0.0.0"
  sha256 arm:   "0000000000000000000000000000000000000000000000000000000000000000",
         intel: "0000000000000000000000000000000000000000000000000000000000000000"

  url "https://github.com/rishabh21g/launchxd/releases/download/v#{version}/LaunchXd-#{version}-#{arch}.dmg"
  name "LaunchXd"
  desc "Launch films made by agents, changed by you"
  homepage "https://rishabh21g.github.io/launchxd/"

  livecheck do
    url :url
    strategy :github_latest
  end

  # films need it, and the app does not carry it
  depends_on formula: "ffmpeg"
  depends_on macos: ">= :ventura"

  app "LaunchXd.app"

  uninstall quit: "io.github.rishabh21g.launchxd"

  # ~/.launchxd is shared with npx launchxd, and films are the person's own: both stay
  zap trash: [
    "~/Library/Application Support/LaunchXd",
    "~/Library/Caches/io.github.rishabh21g.launchxd",
    "~/Library/HTTPStorages/io.github.rishabh21g.launchxd",
    "~/Library/Preferences/io.github.rishabh21g.launchxd.plist",
    "~/Library/Saved Application State/io.github.rishabh21g.launchxd.savedState",
  ]
end
