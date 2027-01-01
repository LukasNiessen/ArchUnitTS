# [3.1.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v3.0.0...v3.1.0) (2027-01-01)


### Features

* **files:** transitive dependency rules, and rules for npm packages, built-ins and package.json ([#139](https://github.com/LukasNiessen/ArchUnitTS/issues/139)) ([df7995a](https://github.com/LukasNiessen/ArchUnitTS/commit/df7995a741e9708b2761b0c6aa58d1a77bafd2b4))

# [3.0.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.7.3...v3.0.0) (2027-01-01)


### Bug Fixes

* **extraction:** treat workspace packages as part of the project ([ae23f50](https://github.com/LukasNiessen/ArchUnitTS/commit/ae23f506416bd5e7c2e7288628e91645dc9479aa))
* fail cycle, slice, Nx and distance rules that check nothing ([0018996](https://github.com/LukasNiessen/ArchUnitTS/commit/001899696fa845581b8fb657fd11433b46180c9c))
* say in the empty test of a distance rule that its target is not a glob ([ed79423](https://github.com/LukasNiessen/ArchUnitTS/commit/ed79423601563a16a04546f38e11faf115f4b899))
* **slices:** name slices after folders with dashes, dots or brackets ([d5a2e34](https://github.com/LukasNiessen/ArchUnitTS/commit/d5a2e347ef641d861a321a3d2cba7ff10e3620e3))


### Documentation

* add upgrade notes for 3.0 ([cd66f0c](https://github.com/LukasNiessen/ArchUnitTS/commit/cd66f0cf0edf9f59a4ffec4e5cf2d3078fed1c40)), closes [#138](https://github.com/LukasNiessen/ArchUnitTS/issues/138)


### Features

* **extraction:** count re-exports, import() and require() by default ([9bd56e1](https://github.com/LukasNiessen/ArchUnitTS/commit/9bd56e1e2ec3b4fd8e4c9e130ef08aa0d093d82a))


### BREAKING CHANGES

* re-exports, import(), require(), import x = require() and import('x') types count as dependencies by default ({ extendedDependencies: false } restores the 2.x graph); imports of workspace packages are dependencies inside the project; slice names are whole folder names, and `*` outside `(**)` throws in slice patterns; cycle, slice, Nx and distance rules fail as empty tests when their patterns select nothing. See "Upgrading From 2.x" in the README.

## [2.7.3](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.7.2...v2.7.3) (2027-01-01)


### Bug Fixes

* **files:** read FileInfo content relative to a found tsconfig too ([e442d38](https://github.com/LukasNiessen/ArchUnitTS/commit/e442d385fe07db172207792485acfc6e62cdbc8f))
* **files:** resolve FileInfo content against tsconfig directory ([42908ce](https://github.com/LukasNiessen/ArchUnitTS/commit/42908cea6ecc2eced8a3975bc996e8e108c01ebc))

## [2.7.2](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.7.1...v2.7.2) (2026-12-27)


### Bug Fixes

* include anonymous classes in metrics extraction ([07393c7](https://github.com/LukasNiessen/ArchUnitTS/commit/07393c7480756b1098ccdce6698c65b0f0d9d8a3))

## [2.7.1](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.7.0...v2.7.1) (2026-12-27)


### Bug Fixes

* **deps:** compile globs with picomatch instead of minimatch 10 ([#147](https://github.com/LukasNiessen/ArchUnitTS/issues/147)) ([e1f4f60](https://github.com/LukasNiessen/ArchUnitTS/commit/e1f4f60a8853f16860f5957e62b48d65ce41449b))

# [2.7.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.6.4...v2.7.0) (2026-12-27)


### Features

* add junit xml architecture reports ([#130](https://github.com/LukasNiessen/ArchUnitTS/issues/130)) ([1bce1d8](https://github.com/LukasNiessen/ArchUnitTS/commit/1bce1d87d20fa42fb29b34ae72ca821aa26786ef))

## [2.6.4](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.6.3...v2.6.4) (2026-12-27)


### Bug Fixes

* **metrics:** count static fields read through the class name ([29649f8](https://github.com/LukasNiessen/ArchUnitTS/commit/29649f8941bceedcde8bb0829579edbebfb7e1df))
* **metrics:** only count this-based field accesses in LCOM96b ([bfb7f91](https://github.com/LukasNiessen/ArchUnitTS/commit/bfb7f91b4c82cd3cfcaba744ec40aeb888992126))

## [2.6.3](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.6.2...v2.6.3) (2026-12-27)


### Bug Fixes

* key the graph cache on the absolute tsconfig path ([99b53f8](https://github.com/LukasNiessen/ArchUnitTS/commit/99b53f88e3c2f61d440a8c7b814d8c225dc4e1cc))


### Performance Improvements

* compute the relative path of each file once ([443d5f1](https://github.com/LukasNiessen/ArchUnitTS/commit/443d5f1287e46638e204116ec8c41aad1134b10b))
* copy import specifiers out of the source texts ([0e6d9f4](https://github.com/LukasNiessen/ArchUnitTS/commit/0e6d9f4bf644ac9cdce04786a8b7f48de4b0fd15))
* look up matching edges in sets in dependency rules ([6608a03](https://github.com/LukasNiessen/ArchUnitTS/commit/6608a03ae6d08006545aa7d57979ff80054e35b2))
* project edges and nodes in linear time ([536c4d2](https://github.com/LukasNiessen/ArchUnitTS/commit/536c4d27795c8d30987d2d2ad8f8ce602c71bd5d)), closes [LukasNiessen/ArchUnitTS#115](https://github.com/LukasNiessen/ArchUnitTS/issues/115)
* release each syntax tree once TypeScript has read its imports ([0f9529f](https://github.com/LukasNiessen/ArchUnitTS/commit/0f9529f1908d06d228b74ccb1b1e72e3149bdd86))
* resolve imports with a shared module resolution cache ([5a50aa6](https://github.com/LukasNiessen/ArchUnitTS/commit/5a50aa6c57cdfeeb239b85250bdbae220859807a))

## [2.6.2](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.6.1...v2.6.2) (2026-12-27)


### Bug Fixes

* **vitest:** support matcher types in Vitest 4 and 5 ([#119](https://github.com/LukasNiessen/ArchUnitTS/issues/119)) ([15ea755](https://github.com/LukasNiessen/ArchUnitTS/commit/15ea7553736c74be1af000c0f36962cbe41dd28d))

## [2.6.1](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.6.0...v2.6.1) (2026-12-27)


### Bug Fixes

* index projected edges by label pair so projectEdges is linear ([e9b3000](https://github.com/LukasNiessen/ArchUnitTS/commit/e9b300045da63e6e3e68b3228e8803668bf30187))
* **metrics:** resolve fields declared after methods ([9fbbe77](https://github.com/LukasNiessen/ArchUnitTS/commit/9fbbe77a0b465b67c2e6c47a408385a95891de98))

# [2.6.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.5...v2.6.0) (2026-12-21)


### Features

* explain failing architecture rules to people and coding agents ([46404a9](https://github.com/LukasNiessen/ArchUnitTS/commit/46404a91eae0dc7d9aa1c757f81df00ba6979588))
* make the new dependency kinds opt-in with extendedDependencies ([6e6d3af](https://github.com/LukasNiessen/ArchUnitTS/commit/6e6d3afd76177f8bad998678781f31687ba07e32))

## [2.5.5](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.4...v2.5.5) (2026-11-13)


### Bug Fixes

* **deps-dev:** bump the minor-and-patch group across 1 directory with 9 updates ([c9d027c](https://github.com/LukasNiessen/ArchUnitTS/commit/c9d027cbd6e15dcb501c480208aea6907720ef1e))

## [2.5.4](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.3...v2.5.4) (2026-09-13)


### Bug Fixes

* **deps:** bump the actions-updates group across 1 directory with 4 updates ([a5838c6](https://github.com/LukasNiessen/ArchUnitTS/commit/a5838c6c501956712a2b5d835ee7367566b49d53))

## [2.5.3](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.2...v2.5.3) (2026-09-13)


### Bug Fixes

* **deps-dev:** bump linkify-it from 5.0.1 to 5.0.2 ([a905455](https://github.com/LukasNiessen/ArchUnitTS/commit/a9054553ceed8578eabb3a64bb30a0ab380a7a3c))
* **deps-dev:** bump lodash-es from 4.17.23 to 4.18.1 ([404e8fb](https://github.com/LukasNiessen/ArchUnitTS/commit/404e8fba098e1474e49a508c6a45eafb46988d55))

## [2.5.2](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.1...v2.5.2) (2026-09-13)


### Bug Fixes

* **deps-dev:** bump browserslist from 4.28.2 to 4.28.9 ([a893267](https://github.com/LukasNiessen/ArchUnitTS/commit/a89326700b7ab32faf891899708161cf318fbb19))

## [2.5.1](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.5.0...v2.5.1) (2026-09-13)


### Bug Fixes

* **deps-dev:** bump @humanfs/node from 0.16.7 to 0.16.8 ([e54f703](https://github.com/LukasNiessen/ArchUnitTS/commit/e54f703b71019d0668711ebb62455385969e8780))
* **deps:** bump the minor-and-patch group across 1 directory with 12 updates ([5629aab](https://github.com/LukasNiessen/ArchUnitTS/commit/5629aab5973f001c1f718c8cd90e26fcd8ffe921))
* **deps:** bump undici ([487272c](https://github.com/LukasNiessen/ArchUnitTS/commit/487272c517eb878f0cc23a37dc3585ee02d30963))

# [2.5.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.4.3...v2.5.0) (2026-09-12)


### Features

* resolve imports in referenced tsconfig contexts ([7c8e828](https://github.com/LukasNiessen/ArchUnitTS/commit/7c8e828cb963d6428a59a883a72f627f204b8bcd))

## [2.4.3](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.4.2...v2.4.3) (2026-09-12)


### Bug Fixes

* calculate distance coupling from resolved edges ([ab9fbee](https://github.com/LukasNiessen/ArchUnitTS/commit/ab9fbee504e8ab742fc27b888d90c09a83c5273e))

## [2.4.2](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.4.1...v2.4.2) (2026-09-12)


### Bug Fixes

* apply filters to distance metric summaries ([3d59a9d](https://github.com/LukasNiessen/ArchUnitTS/commit/3d59a9d4353cf54de4e3de61eebc170f3f6c3316))

## [2.4.1](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.4.0...v2.4.1) (2026-09-12)


### Bug Fixes

* run unfiltered count metrics through package entrypoint ([c9509e9](https://github.com/LukasNiessen/ArchUnitTS/commit/c9509e90b854d94a60a94ead5f7b15e7c23d71ed))

# [2.4.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.3.3...v2.4.0) (2026-07-26)


### Features

* improve README dependency graph visualization example ([2818e98](https://github.com/LukasNiessen/ArchUnitTS/commit/2818e98c6db05bc45af665c077dde7da88023758)), closes [#66](https://github.com/LukasNiessen/ArchUnitTS/issues/66)

## [2.3.3](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.3.2...v2.3.3) (2026-07-05)


### Bug Fixes

* **deps:** resolve vulnerable npm transitive dependencies ([06a73fd](https://github.com/LukasNiessen/ArchUnitTS/commit/06a73fd9be6c3c43ad4218e14ffb9e403523320c))

## [2.3.2](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.3.1...v2.3.2) (2026-07-05)


### Bug Fixes

* **deps-dev:** bump markdown-it from 14.1.1 to 14.2.0 ([cffe225](https://github.com/LukasNiessen/ArchUnitTS/commit/cffe2257644ad01321fb7e4d9fa51353033c27a4))

## [2.3.1](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.3.0...v2.3.1) (2026-06-28)


### Bug Fixes

* restore pipeline and add sponsorship ([1228624](https://github.com/LukasNiessen/ArchUnitTS/commit/1228624ce19b65f8f78fc1df07671b5ba994c944))

# [2.3.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.2.0...v2.3.0) (2026-05-03)


### Features

* add exclude option to pattern methods ([4f5ed1f](https://github.com/LukasNiessen/ArchUnitTS/commit/4f5ed1fdee501514dea5801dbf4d96b531465172))

# [2.2.0](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.69...v2.2.0) (2026-05-03)


### Features

* add dependency graph generation ([a2a928a](https://github.com/LukasNiessen/ArchUnitTS/commit/a2a928a7438add6cc2eac9c9765602e44fe301ff))

## [2.1.69](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.68...v2.1.69) (2026-04-15)


### Bug Fixes

* **deps:** bump lodash from 4.17.23 to 4.18.1 ([46eeb0c](https://github.com/LukasNiessen/ArchUnitTS/commit/46eeb0c7de4ccb2d6ab0322af2d253051705b911))

## [2.1.68](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.67...v2.1.68) (2026-04-06)


### Bug Fixes

* **deps:** bump the actions-updates group with 2 updates ([3cb96ee](https://github.com/LukasNiessen/ArchUnitTS/commit/3cb96eece572478d73336bdaaf9437a29fda61a5))

## [2.1.67](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.66...v2.1.67) (2026-04-05)


### Bug Fixes

* **deps:** bump actions/setup-node from 4 to 6 ([1b68cc9](https://github.com/LukasNiessen/ArchUnitTS/commit/1b68cc9148b3f9806903fe93561c528e9b658a8a))

## [2.1.66](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.65...v2.1.66) (2026-03-31)


### Bug Fixes

* **deps:** bump actions/checkout from 3 to 6 ([9676d17](https://github.com/LukasNiessen/ArchUnitTS/commit/9676d17222ea01bd23af34696e8f153a4e6e44df))

## [2.1.65](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.64...v2.1.65) (2026-03-31)


### Bug Fixes

* **deps-dev:** bump @eslint/js from 8.57.1 to 10.0.1 ([c267e3e](https://github.com/LukasNiessen/ArchUnitTS/commit/c267e3e26ba33c7d56995a2cfe266fcc48688ab6))
* **deps-dev:** bump @types/node from 20.17.50 to 25.5.0 ([b6a4fe5](https://github.com/LukasNiessen/ArchUnitTS/commit/b6a4fe56d0d9d37d2ec65d25c60c26f49189423c))
* **deps-dev:** bump @typescript-eslint/eslint-plugin ([bec202c](https://github.com/LukasNiessen/ArchUnitTS/commit/bec202c3e118c4b8a9842fbf85eee4ff33aa79c6))
* **deps-dev:** bump @typescript-eslint/parser from 6.21.0 to 8.58.0 ([90873f6](https://github.com/LukasNiessen/ArchUnitTS/commit/90873f66b73463f3d12321a1eebc38b36e26a8a2))
* **deps-dev:** bump cross-env from 7.0.3 to 10.1.0 ([4500ddf](https://github.com/LukasNiessen/ArchUnitTS/commit/4500ddf2da258f3dc4f7991dd77a0849ee19686a))
* **deps-dev:** bump eslint from 8.57.1 to 10.1.0 ([73cd4ac](https://github.com/LukasNiessen/ArchUnitTS/commit/73cd4ac533a0e7c80eec68bda3232de55a77a05b))
* **deps-dev:** bump eslint-config-prettier from 9.1.0 to 10.1.8 ([449413d](https://github.com/LukasNiessen/ArchUnitTS/commit/449413df808b896d5a7d45fa7badc7ca729f2b02))
* **deps-dev:** bump eslint-plugin-import from 2.31.0 to 2.32.0 ([e63f7f9](https://github.com/LukasNiessen/ArchUnitTS/commit/e63f7f9a64177f99a13afc3ca1872e75b8c502e6))
* **deps-dev:** bump eslint-plugin-jsdoc from 48.11.0 to 62.8.1 ([9d42629](https://github.com/LukasNiessen/ArchUnitTS/commit/9d426290c973f554f98b945e543fa62d108657cd))
* **deps-dev:** bump globals from 13.24.0 to 17.4.0 ([6c72e84](https://github.com/LukasNiessen/ArchUnitTS/commit/6c72e8487947deec2438adf63408764223254d71))
* **deps-dev:** bump jest and @types/jest ([d61ba45](https://github.com/LukasNiessen/ArchUnitTS/commit/d61ba45a34d719425d594e5cca05d71c42823285))
* **deps-dev:** bump lint-staged from 15.5.2 to 16.4.0 ([fecd1f8](https://github.com/LukasNiessen/ArchUnitTS/commit/fecd1f8e603ffb428ae3ad52d88e42063bfc2033))
* **deps-dev:** bump prettier from 3.5.3 to 3.8.1 ([726c0f2](https://github.com/LukasNiessen/ArchUnitTS/commit/726c0f2cc268efaa1c1a307c1d998f29a3862960))
* **deps-dev:** bump ts-jest from 29.3.4 to 29.4.6 ([c783107](https://github.com/LukasNiessen/ArchUnitTS/commit/c783107887817e13fff3c19dd469480bc6e59087))
* **deps-dev:** bump typedoc from 0.25.13 to 0.28.18 ([8b45a35](https://github.com/LukasNiessen/ArchUnitTS/commit/8b45a35b94644edb86470d6e1d2f8012591c8042))
* **deps:** bump actions/cache from 4 to 5 ([4c4af10](https://github.com/LukasNiessen/ArchUnitTS/commit/4c4af1003f2ec59b7cf25f3de77fbf4fa14a5974))
* **deps:** bump actions/configure-pages from 4 to 6 ([88eea19](https://github.com/LukasNiessen/ArchUnitTS/commit/88eea19b2f140970d6dad5b906b395d0ecccfa0e))
* **deps:** bump actions/deploy-pages from 4 to 5 ([e4db24f](https://github.com/LukasNiessen/ArchUnitTS/commit/e4db24f4a7fa442145755bf7ead2d45c8a6f81c3))
* **deps:** bump actions/stale from 5 to 10 ([98769c2](https://github.com/LukasNiessen/ArchUnitTS/commit/98769c284bb75c1279f0a8c32c4c34d3709afd43))
* **deps:** bump actions/upload-pages-artifact from 3 to 4 ([7859d52](https://github.com/LukasNiessen/ArchUnitTS/commit/7859d52b3d8acb617eb52485bb4019cb8f19f25f))
* **deps:** bump typescript from 5.4.5 to 6.0.2 ([e8d607e](https://github.com/LukasNiessen/ArchUnitTS/commit/e8d607e6b24530887106f62bfcda828418ee1634))
* fix lint issue and typedoc config ([d19011b](https://github.com/LukasNiessen/ArchUnitTS/commit/d19011b3ff9a9a436681b0a552bcaf3ac6e7352d))

## [2.1.64](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.63...v2.1.64) (2026-03-31)


### Bug Fixes

* **test:** update README ([db085d5](https://github.com/LukasNiessen/ArchUnitTS/commit/db085d55864a6fb382c357c3d4c82bc8302abce7))

## [2.1.55](https://github.com/LukasNiessen/ArchUnitTS/compare/v2.1.54...v2.1.55) (2026-03-31)


### Bug Fixes

* added convential commits and dependabot config ([4a560e3](https://github.com/LukasNiessen/ArchUnitTS/commit/4a560e3a24a7e451d9e9fff4f74d2ff0a1f31b69))

# Changelog

All notable changes to ArchUnitTS will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

<!-- This file is automatically updated by semantic-release. -->
