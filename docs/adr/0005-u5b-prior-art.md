# U5b spike dependencies

All packages and binaries install under `node_modules/u5b/`. The spike does not change the application dependency tree. Versions were checked against PyPI, npm and the upstream release assets. The setup script verifies SHA-256 for downloaded binaries and the standalone checker.

| Dependency and version | Why | Alternative |
| --- | --- | --- |
| openpyxl 3.1.5, pyxform 5.0.0 | Generate actual XLSForm files and convert them with ODK's converter | Hand-authored XForm XML would bypass the pipeline under test |
| rxeval 0.1.2 | Run the released Python binding's `check_form` | Build the Rust crate and call it directly |
| enketo-validate 4.0.0, enketo-transformer 4.0.0, NAN 2.23.1, nwsapi 2.2.7 | Run the published CLI with its expected stylesheets, Node 20-compatible native bindings, and the selector engine version in Enketo’s Yarn lock | Hosted Enketo Validate, which combines multiple validators |
| ODK Validate 2.0.0, XFormTest 0.3.2, Temurin 8u514-b01 | Run JavaRosa validation and PMA's authored scenarios. The old PMA release needs Java 8's Nashorn classes | Compare only initialization diagnostics, or use a compatible legacy JDK |
| Swiss TPH checker `3085e6ba4b598b70ba4870219a7d06ff5e3a8905`, pandas 3.0.3 | Run the upstream deterministic spreadsheet checks. Pin its Python dependencies NumPy 2.5.5, python-dateutil 4.0.0 and tzdata 2026.6 for this run | Run only pyxform conversion checks |
| @getodk/xforms-engine 1.2.0, jsdom 31.2.0 | Execute the form model used by ODK Web Forms in Node | Mount the full Vue UI or use another form engine |
| playwright-core 1.58.2 | Rerun FormPath's public samples and capture their report text | Click through the examples manually |
| Node 20.20.2, node-gyp 12.3.0 from npm 11.13.0 | Build Enketo's two native bindings for the CLI's supported Node generation | Use an existing Node 20 installation and a compatible node-gyp |
