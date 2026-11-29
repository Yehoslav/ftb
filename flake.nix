{
  description = "FTB România website dev environment";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";
  };

  outputs = {
    self,
    nixpkgs,
  }: let
    system = "x86_64-linux";
    pkgs = import nixpkgs {
      inherit system;
    };
  in {
    devShells.${system}.default = pkgs.mkShell {
      buildInputs = with pkgs; [
        alejandra
        deno
        nodejs
        svelte-language-server
      ];

      shellHook = ''
        export PATH="$PWD/node_modules/.bin/:$PATH"
      '';
    };

    formatter.${system} = pkgs.alejandra;
  };
}
