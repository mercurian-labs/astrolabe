# The self-contained Almagist CLI (Node single executable plus its web client) from
# mercurian-labs/almagist releases. No host Node is needed. See ../README.md.
class Almagist < Formula
  desc "Control surface for local coding agents: the Almagist server and CLI"
  homepage "https://almagist.app"
  version "0.1.11"
  license "MIT"

  livecheck do
    url :stable
    strategy :github_latest
  end

  on_macos do
    # Node single executables do not support Intel Macs; those use the desktop cask.
    depends_on arch: :arm64

    url "https://github.com/mercurian-labs/almagist/releases/download/v#{version}/t3-#{version}-darwin-arm64.tar.gz"
    sha256 "REPLACE_WITH_SHA256" # t3-#{version}-darwin-arm64.tar.gz, from the release's SHA256SUMS
  end

  on_linux do
    on_arm do
      url "https://github.com/mercurian-labs/almagist/releases/download/v#{version}/t3-#{version}-linux-arm64.tar.gz"
      sha256 "REPLACE_WITH_SHA256" # t3-#{version}-linux-arm64.tar.gz, from the release's SHA256SUMS
    end
    on_intel do
      url "https://github.com/mercurian-labs/almagist/releases/download/v#{version}/t3-#{version}-linux-x64.tar.gz"
      sha256 "REPLACE_WITH_SHA256" # t3-#{version}-linux-x64.tar.gz, from the release's SHA256SUMS
    end
  end

  conflicts_with "gist", because: "both install a `gist` executable"

  def install
    # The executable loads client/, resource-monitor/ and its native modules from beside itself.
    libexec.install Dir["*"]
    # Exec by absolute path, as scripts/install.sh does: through a symlink, argv0 is the link and the
    # Cursor SDK looks for its helpers beside it.
    bin.write_exec_script libexec/"almagist"
    bin.install_symlink "almagist" => "gist"
  end

  def caveats
    <<~EOS
      Update Almagist with `brew upgrade almagist`. `almagist update` downloads into
      ~/.almagist/runtime and leaves this command on the Homebrew version.

      Almagist keeps its data in ~/.almagist, which `brew uninstall` leaves in place.
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/almagist --version")
    assert_match version.to_s, shell_output("#{bin}/gist --version")
  end
end
