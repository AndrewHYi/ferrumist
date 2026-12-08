# Contributing to Ferrumist

Use Node 24 and rustup. The repository pins Rust and the Wasm target in `rust-toolchain.toml`. Run these commands from the repository root.

```sh
npm ci
rustup component add rustfmt clippy
cargo install --locked wasm-bindgen-cli --version 0.2.130
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
npm test
npm run build:wasm
npx --no-install playwright install chromium firefox
npm run test:browser
```

Edit the Rust uploader in `src/lib.rs` and `src/http.rs`, and its JavaScript adapter in `src/adapter.js`. Include the generated `pkg/index.js` and relevant lockfiles when updating the package. Review the third-party notices for dependency license changes.

CI builds the canonical browser module on Ubuntu 24.04 x86-64. Other architectures may generate different bytes. To retrieve the canonical file for the exact source revision on your PR, use the run ID of its CI build.

```sh
gh run download RUN_ID --name ferrumist-linux-x64 --dir pkg
git add pkg/index.js
```

Push the canonical file to the PR. CI rebuilds and compares it byte for byte. After merging, a consumer can update its Git dependency pin and run its integration tests. The Fargate demo and its deployment run in separate repositories. [Demo integration guide](https://github.com/AndrewHYi/nr-fargate-lb-sign-research/blob/main/docs/add-an-implementation.md)
