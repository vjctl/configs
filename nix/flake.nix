{
  description = "Nixify Mac with nix-darwin and Home Manager";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

    nix-darwin.url = "github:nix-darwin/nix-darwin";
    nix-darwin.inputs.nixpkgs.follows = "nixpkgs";

    home-manager.url = "github:nix-community/home-manager";
    home-manager.inputs.nixpkgs.follows = "nixpkgs";

    pi.url = "github:earendil-works/pi/stable";
    paseo.url = "github:getpaseo/paseo";
    maki.url = "github:tontinton/maki";
  };

  outputs = inputs@{ self, nix-darwin, nixpkgs, home-manager, pi, paseo, maki }:
  let
    sudoUser = builtins.getEnv "SUDO_USER";
    username =
      if sudoUser != "" then sudoUser else builtins.getEnv "USER";
    hostname = builtins.getEnv "NIX_DARWIN_HOSTNAME";
    system = "aarch64-darwin";

    claude = final: prev: {
      claude-latest = prev.claude-code.override {
        manifest = {
          version = "2.1.340";
          platforms."darwin-arm64" = {
            binary = "claude.zst";
            checksum = "5791bb4ab3fe5d8bd8486022f77ce49a16b4bc34c94679356e503e28e1a5c30a";
          };
        };
      };
    };

    overlays = [
      pi.overlays.default
      claude
    ];
  in
  {
    darwinConfigurations."${hostname}" = nix-darwin.lib.darwinSystem {
      inherit system;
      modules = [
        ({ pkgs, ... }: {
          nixpkgs.overlays = overlays;
          nixpkgs.config.allowUnfree = true;
          nix.settings.experimental-features = "nix-command flakes";
          nix.enable = false;

          # Enable TouchID for sudo
          security.pam.services.sudo_local.touchIdAuth = true;

          programs.zsh.enable = true;

          users.users.${username}.home = "/Users/${username}";
          users.users.root.home = "/var/root";
          system.primaryUser = username;
          system.stateVersion = 5;

          # Fonts
          fonts.packages = with pkgs; [
            nerd-fonts.ubuntu-mono
          ];

          # Homebrew
          homebrew = {
            enable = true;
            onActivation = {
              autoUpdate = false;
              upgrade = false;
              extraEnv = {
                HOMEBREW_NO_AUTO_UPDATE = "1";
              };
              cleanup = "zap";
            };

            taps = [];

            brews = [
              "dicklesworthstone/tap/dcg"
              "awscli"
              "worktrunk"
            ];

            casks = [
              "1password"
              "azure-cli"
              "claude"
              "docker-desktop"
              "google-chrome"
              "grammarly-desktop"
              "microsoft-outlook"
              "microsoft-teams"
              "notunes"
              "rectangle"
              "slack"
              "thaw"
              "zed"
            ];
          };
        })

        # HOME MANAGER (CLI Tools & Shell)
        home-manager.darwinModules.home-manager
        {
          home-manager.useGlobalPkgs = true;
          home-manager.useUserPackages = true;
          home-manager.backupFileExtension = "backup";
          home-manager.users.${username} = { pkgs, ... }: {
            home.stateVersion = "26.11";
            home.enableNixpkgsReleaseCheck = false;
            home.sessionVariables = {
              HOMEBREW_NO_AUTO_UPDATE = "1";
              HOMEBREW_NO_ENV_HINTS = "1";
              TENV_AUTO_INSTALL = "true";
              EDITOR = "vi";
            };
            manual.manpages.enable = false;
            manual.html.enable = false;
            manual.json.enable = false;

            # Dotfile Symlinks
            # xdg.configFile = {
            #   "starship.toml".source = ./sources/starship/starship.toml;
            # };

            # for zsh-autocomplete
            xdg.dataFile."zsh/.keep".text = "";

            # Nix Packages
            home.packages = with pkgs; [
              claude-latest
              docker-credential-helpers
              eksctl
              gcc
              gnumake
              gnupg
              gopls
              goose-cli
              # herdr
              imagemagick
              jq
              k9s
              ketch
              kubecolor
              kubectl
              kubernetes-helm
              lazygit
              # maki.packages.${system}.default
              nodejs_latest
              neovim
              nono
              # paseo.packages.${system}.default
              pgcli
              (writeShellScriptBin "pi" ''
                export GH_TOKEN="$(${pkgs.gh}/bin/gh auth token)"
                exec ${pkgs.nono}/bin/nono run --allow-cwd --profile nono -- ${pkgs.pi}/bin/pi "$@"
              '')
              (writeShellScriptBin "pii" ''
                exec "$HOME/devel/learn/configs/pi/sandbox.sh" "$@"
              '')
              pngpaste
              pomerium-cli
              python3Packages.python-lsp-server
              ripgrep
              rust-analyzer
              tenv
              terraform-ls
              tree-sitter
              typescript
              typescript-language-server
              uv
              watch
              wget
              yq-go
              ytt
            ];

            # services.ollama = {
            #   enable = true;
            #   host = "127.0.0.1";
            #   port = 11434;
            # };

            # Git
            programs.git = {
              enable = true;
              lfs.enable = true;
              settings = {
                include.path = "~/.config/git/config.local";
                http = {
                  sslCAInfo = "/etc/ssl/certs/ca-certificates.crt";
                  sslBackend = "openssl";
                };
                core = {
                  hooksPath = "~/.config/git/hooks";
                  excludesfile = "~/.config/git/ignore";
                };
                fetch.prune = true;
                credential.gitHubAccountFiltering = false;
                commit.gpgsign = true;
                init.defaultBranch = "main";
                push.autoSetupRemote = true;
              };
            };

            # GitHub CLI
            programs.gh = {
              enable = true;
            };

            # Zsh
            programs.zsh = {
              enable = true;
              enableCompletion = true;
              autosuggestion.enable = true;
              syntaxHighlighting.enable = true;
              plugins = [
                {
                  name = "zsh-autocomplete";
                  src = pkgs.zsh-autocomplete;
                  file = "share/zsh-autocomplete/zsh-autocomplete.plugin.zsh";
                }
              ];
              shellAliases = {
                k = "kubecolor";
                tg = "terragrunt";
                tf = "terraform";
                dev = "cd $HOME/devel";
                refresh = "source $HOME/.zshrc";
                rc = "\${(z)EDITOR} \"$HOME/.zshrc.local\"";
                aws-logout = "aws sso logout && unset AWS_PROFILE && kubectl config unset current-context";
              };
              envExtra = "zstyle ':autocomplete:async' enabled no";
              initContent = ''
                eval "$(/opt/homebrew/bin/brew shellenv zsh)"
                eval "$(command wt config shell init zsh)"
                code() { cd $1;zed .; }
                if [[ -f "$HOME/.zshrc.local" ]]; then
                  source "$HOME/.zshrc.local"
                fi
              '';
            };

            # Starship
            programs.starship = {
              enable = true;
              enableZshIntegration = true;
            };

            # Direnv
            programs.direnv = {
              enable = true;
              enableZshIntegration = true;
              nix-direnv.enable = true;
            };
          };
        }
      ];
    };
  };
}
