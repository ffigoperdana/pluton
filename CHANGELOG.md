# Changelog

## [0.18.0-alpha.2](https://github.com/ffigoperdana/pluton/compare/v0.18.0-alpha.1...v0.18.0-alpha.2) (2026-12-23)


### Features

* **activity:** list backups in progress, read only, with a link to t… ([8010ada](https://github.com/ffigoperdana/pluton/commit/8010ada8b141696c2c5ed7bcd744637504bc1262))
* **activity:** list backups in progress, read only, with a link to their plan ([2ffed02](https://github.com/ffigoperdana/pluton/commit/2ffed02c6ee54d6b65766dcf79fc6a27d3afb3c4))
* **activity:** page lists, fold finished exports, and polish the panel ([c1df3e7](https://github.com/ffigoperdana/pluton/commit/c1df3e718603ec75e291c47d9a25e9a3e05ced37))
* **activity:** page lists, fold finished exports, and polish the panel ([28e78dd](https://github.com/ffigoperdana/pluton/commit/28e78dd4362f1ba839d1ec9b23dcfe5466c89df2))
* **activity:** show the replication queue per plan, with pause and r… ([b56de0d](https://github.com/ffigoperdana/pluton/commit/b56de0d9d3d0985f6b8b304b8753073e29be2f7b))
* **activity:** show the replication queue per plan, with pause and resume ([9f4fdcd](https://github.com/ffigoperdana/pluton/commit/9f4fdcdb91a6790696ef90959974ebafbb691625))
* add application-encrypted HCP reliable downloads ([63ea282](https://github.com/ffigoperdana/pluton/commit/63ea282caf17637d1ca887e6069a3798cabf0010))
* add verified resumable managed snapshot downloads ([12e5fd7](https://github.com/ffigoperdana/pluton/commit/12e5fd7753eb27fe61225fda07faeefe690c591b))
* add verified resumable managed snapshot downloads ([4d05d38](https://github.com/ffigoperdana/pluton/commit/4d05d381fce73955833a9975e7410f58ae031b56))
* add verified snapshot review and approved config reapply ([7be5c0c](https://github.com/ffigoperdana/pluton/commit/7be5c0cba6a51b993b3645f3c7b48bd1e15ffcc4))
* **agent-distribution:** accept Agent 0.8.0 for new installations ([a9b827e](https://github.com/ffigoperdana/pluton/commit/a9b827e4158cb1c668d8662d08193c60f9b4318f))
* **agent-s3:** accept repository backend capabilities from the Agent ([0a13051](https://github.com/ffigoperdana/pluton/commit/0a130519256f043fcf7bb7c07c1783bd968b6985))
* **agent-s3:** add frontend helpers for S3 primary gating ([899fc04](https://github.com/ffigoperdana/pluton/commit/899fc040ece27d9db013c2418a0202b637603947))
* **agent-s3:** allow an S3 primary for Agents that report S3 support ([4e9cc03](https://github.com/ffigoperdana/pluton/commit/4e9cc0325b22e3c0f1aaf549a3d4f3925856adbf))
* **agent-s3:** offer S3 primaries in the plan form for capable Agents ([f8a97c7](https://github.com/ffigoperdana/pluton/commit/f8a97c736a9125d48357f362ee39b6d9c91ec5f5))
* **agent-s3:** project S3 storage onto the Agent option allowlist ([5bae174](https://github.com/ffigoperdana/pluton/commit/5bae1742bbbc355b702e5d7122f735ea58248b5b))
* **agent-s3:** read Agent repositories through a session chosen by storage type ([1fde24f](https://github.com/ffigoperdana/pluton/commit/1fde24f65a4c757d6eead44c1724c40425d4b479))
* **agent-s3:** seal command secrets for payload version 5 ([2a2084b](https://github.com/ffigoperdana/pluton/commit/2a2084b67f7becc98fc706012152948c6ca0a196))
* **agent-s3:** seal command secrets with the delivered lease ([7959205](https://github.com/ffigoperdana/pluton/commit/7959205a582cfebe461ace10958adead3545ce55))
* **agent-s3:** seal database passwords in payload version 5 ([ab73e45](https://github.com/ffigoperdana/pluton/commit/ab73e45cbb6ff05021980691a20f0905aac46368))
* **agent-s3:** send payload version 5 with sealed repository secrets ([1346c2d](https://github.com/ffigoperdana/pluton/commit/1346c2d4c7d1142bd5d743f2f6919cf8589819b3))
* **agent-s3:** show replication as unavailable for an S3 primary ([f128ab3](https://github.com/ffigoperdana/pluton/commit/f128ab3361e6c9da4110ce9f67225c016e85b96b))
* **agent:** add safe upgrade-only installer ([c41e7e3](https://github.com/ffigoperdana/pluton/commit/c41e7e309097eedcb8549e515c4d3d29cc599bcf))
* **agent:** add safe upgrade-only installer ([d938bd4](https://github.com/ffigoperdana/pluton/commit/d938bd43892732ce9aa8f87dab1448cc868a9af8))
* **agent:** enroll new machines from pinned standalone distribution ([b9aaa77](https://github.com/ffigoperdana/pluton/commit/b9aaa77731dee939d0c4f0446502de5df0db4813))
* **agent:** enroll new machines from pinned standalone distribution ([99d6613](https://github.com/ffigoperdana/pluton/commit/99d6613700b77e3ee934c420f164dca0c4b53d8f))
* **agents:** keep enrollment tokens valid for one day ([0206833](https://github.com/ffigoperdana/pluton/commit/020683343a717e02f29295105719785af4541e16))
* **agents:** keep enrollment tokens valid for one day ([d538b06](https://github.com/ffigoperdana/pluton/commit/d538b064673f95f3994a4fa5e49ad91f8a09d8a6))
* **agents:** keep long Managed Agent backups and their schedules alive ([9869528](https://github.com/ffigoperdana/pluton/commit/986952857c2a9c1a5c1edf1c990c98ef89bff284))
* **agent:** support server-managed and host-approved source access ([a74c957](https://github.com/ffigoperdana/pluton/commit/a74c957b56f9d66465afa82162b78b63e97a00db))
* **agent:** support server-managed and host-approved source access ([268c8c6](https://github.com/ffigoperdana/pluton/commit/268c8c656c2edb926a7d00cf4a4fef84f077cbe6))
* **backup:** add safe exclusions and plan visibility ([c68f2f4](https://github.com/ffigoperdana/pluton/commit/c68f2f44bb82b81c1575394c2a95096f5dee6947))
* backups come first, and an Activity panel for server reads ([ea5902c](https://github.com/ffigoperdana/pluton/commit/ea5902c41ec01be0adb02e3633fc0172e2d343dd))
* **backups:** expose private source access diagnostics ([4377c7c](https://github.com/ffigoperdana/pluton/commit/4377c7c586df5297a00a789b19a1aea38e29da34))
* **backups:** guide source access troubleshooting ([9b6842a](https://github.com/ffigoperdana/pluton/commit/9b6842af65dd36e5f0e324d261bbbe5044a1c116))
* **browse:** list MinIO objects in a snapshot and download one as its original file ([eddb0ae](https://github.com/ffigoperdana/pluton/commit/eddb0ae60d0280802792495c766fa0adc93de8fd))
* **browse:** prepare large snapshot indexes after backup and keep th… ([b79484d](https://github.com/ffigoperdana/pluton/commit/b79484d0ba71b98ffec010083250e7079796ec17))
* **browse:** prepare large snapshot indexes after backup and keep them longer ([1274f76](https://github.com/ffigoperdana/pluton/commit/1274f76566cea12560fed67f19ba2059de2ff4d3))
* **browse:** show Odoo filestore attachments under their original names ([44cd48e](https://github.com/ffigoperdana/pluton/commit/44cd48e16e5153777da1fefdaae3b67ec01a10f3))
* **browse:** show Odoo filestore attachments under their original names ([dd6ce45](https://github.com/ffigoperdana/pluton/commit/dd6ce45382897c0c6c1721d08d6c0ef67d846b40))
* **diagnostics:** add the Agent S3 probe for stage 0 and its Docker lab ([05501e7](https://github.com/ffigoperdana/pluton/commit/05501e7e51678368b6deb48bf9a9079ef9f9b80d))
* fail backups over to a verified replica (stage 3) ([460e0ef](https://github.com/ffigoperdana/pluton/commit/460e0efab163950e2c91d41a96305b15b26c21f8))
* fail backups over to a verified replica (stage 3) ([c895e89](https://github.com/ffigoperdana/pluton/commit/c895e89f6a3691e2e3671731f475e444d7aa42cd))
* **mcp:** add administrator client and audit dashboard ([839ffdf](https://github.com/ffigoperdana/pluton/commit/839ffdfc20be829c3daa02803de80eff624579d1))
* **mcp:** add native tokens and durable human-approved actions ([152396f](https://github.com/ffigoperdana/pluton/commit/152396f786031f342ab115d13982767604966307))
* **mcp:** add scoped read-only OAuth resource server ([55f7069](https://github.com/ffigoperdana/pluton/commit/55f7069d8d17f7473f5419b93d0e449fe00c1314))
* **minio:** list large buckets by restoring xl.meta in batches ([a39cfbb](https://github.com/ffigoperdana/pluton/commit/a39cfbba6c6b7455ef0fb6235a6d2278df282420))
* **minio:** list large buckets by restoring xl.meta in batches ([3170990](https://github.com/ffigoperdana/pluton/commit/3170990842f86f252633c3d7fba06021a776fa5b))
* **minio:** page through every folder and cancel a bucket list ([aba41ed](https://github.com/ffigoperdana/pluton/commit/aba41ed6aad2e92de51508b92345ff1c822dca33))
* notify failed replica copies and offline Agents ([f1d6e21](https://github.com/ffigoperdana/pluton/commit/f1d6e21f382f9cf18a0e0e4a68230df75db2814a))
* notify failed replica copies and offline Agents ([ba0bfb9](https://github.com/ffigoperdana/pluton/commit/ba0bfb97fc3374ced9bda0c4cfcb8eed7a012a50))
* promote a verified replica to primary (stage 4) ([1367900](https://github.com/ffigoperdana/pluton/commit/13679001ac5d321837eefb03415a0772a2c29945))
* promote a verified replica to primary (stage 4) ([60494a0](https://github.com/ffigoperdana/pluton/commit/60494a01de01837f38d1a6106f61567fab2dd463))
* rebrand the UI as GoRecover and make notification emails readable ([40e6e63](https://github.com/ffigoperdana/pluton/commit/40e6e63d434340fe0f50a7a7a2281600c71fd23e))
* rebrand the UI as GoRecover and make notification emails readable ([f7d4d9b](https://github.com/ffigoperdana/pluton/commit/f7d4d9b7ad5595cb09b72387174fa34d68d999ee))
* **recovery:** add approved staging from verified S3 replicas ([04f5f2d](https://github.com/ffigoperdana/pluton/commit/04f5f2d63b158e2de86ad965bf283718e87e9f4f))
* **recovery:** add approved staging from verified S3 replicas ([a84038d](https://github.com/ffigoperdana/pluton/commit/a84038d4f9965637f6a6acf4847f75a72f5d8444))
* **recovery:** add MySQL Internal lifecycle with durable explicit Resume ([56dd252](https://github.com/ffigoperdana/pluton/commit/56dd2520c3b262a383004b059cba0dd3354f414f))
* **recovery:** add opt-in Automatic Failover recovery source policy ([3af88b3](https://github.com/ffigoperdana/pluton/commit/3af88b3288b07cfd8640115e04b1b62bb30a335e))
* **recovery:** guard whole-snapshot downloads and oversized Internal restores ([8c090e4](https://github.com/ffigoperdana/pluton/commit/8c090e4ed9f8bd7fc98b4bb9bd9c942b98ad1980))
* **recovery:** guard whole-snapshot downloads and oversized Internal… ([f13cfd4](https://github.com/ffigoperdana/pluton/commit/f13cfd47f45658df46c2f102429496644e133f8b))
* **relocation:** move one managed plan repository to another SFTP Storage ([16a9b91](https://github.com/ffigoperdana/pluton/commit/16a9b91125413c5a515a808498f06159ed1b5138))
* replicate an S3 primary to SFTP (stage 2) ([18e546e](https://github.com/ffigoperdana/pluton/commit/18e546e4c3def567603287ee66b1bdc9266f17be))
* replicate an S3 primary to SFTP (stage 2) ([ca1044e](https://github.com/ffigoperdana/pluton/commit/ca1044e045ebd523ea6d43e1483d8926c57d42a6))
* **replication:** add durable Managed Agent S3 replication and HCP s… ([e2575cc](https://github.com/ffigoperdana/pluton/commit/e2575cc734ec002518e919c7e71567832fc4ded7))
* **replication:** add durable Managed Agent S3 replication and HCP support ([cbf767f](https://github.com/ffigoperdana/pluton/commit/cbf767f6ea69c3075700a74486edcd3d3ae9408a))
* **replication:** pause and resume replication per plan, and share t… ([2433753](https://github.com/ffigoperdana/pluton/commit/2433753b026a487e4a8caf17a39703fc0305af81))
* **replication:** pause and resume replication per plan, and share turns between plans ([ffbf82b](https://github.com/ffigoperdana/pluton/commit/ffbf82b9eff7151e2b16a6b2b5fa42a449f7a998))
* reserve shared S3 namespace for reliable exports ([5de7b20](https://github.com/ffigoperdana/pluton/commit/5de7b207e600c15258d9bfc148a15d008772da6e))
* restore Managed Agent backups directly on the Agent host ([8cc8052](https://github.com/ffigoperdana/pluton/commit/8cc8052deac5180b300da03b824767c6eed38f22))
* **source-access:** add compact paged request history ([f778e8f](https://github.com/ffigoperdana/pluton/commit/f778e8f590dc0a8481bd7c9b82d40cfe6148382a))
* support verified nonversioned HCP exports ([0811d85](https://github.com/ffigoperdana/pluton/commit/0811d852ad0037f237f4814055cfc2a335679f79))
* support verified nonversioned HCP exports ([c17c776](https://github.com/ffigoperdana/pluton/commit/c17c77646a54a52bcdc3b339bfbc82458f6a5dc5))
* **ui:** add Move repository dialog for Remote Agent plans ([190d0f7](https://github.com/ffigoperdana/pluton/commit/190d0f71c1727caac3728391a88e57708524106a))
* **ui:** confirm before turning replication off ([265accf](https://github.com/ffigoperdana/pluton/commit/265accff424f44077162a2ebe98fd92b503ca0ab))
* wire reliable download for controlled UAT ([12d4235](https://github.com/ffigoperdana/pluton/commit/12d4235da32aeb5efc9cfb534fb5c9093c788f7b))


### Bug Fixes

* **agent-s3:** close remaining gaps in S3 primary eligibility ([e95e523](https://github.com/ffigoperdana/pluton/commit/e95e52309e8156494755a4e8cdcc35dc17f28c25))
* **agent-s3:** refuse S3 primaries the Agent would refuse ([3331faa](https://github.com/ffigoperdana/pluton/commit/3331faaef67b11e227f523767b8f33310da37eb1))
* **agent:** bound and classify post-dump status failures ([edcfe5f](https://github.com/ffigoperdana/pluton/commit/edcfe5fba3a2eb47730307fa53c90730177b5430))
* **agent:** bound and classify post-dump status failures ([c4f2548](https://github.com/ffigoperdana/pluton/commit/c4f25489afffb23d2091b3a5b9cced923ff5ec89))
* **agent:** bound full-tree provenance verification separately ([4b34320](https://github.com/ffigoperdana/pluton/commit/4b343206a5ee00df32c0cbadf8e5b460efa334e8))
* **agent:** bound full-tree provenance verification separately ([b278ec4](https://github.com/ffigoperdana/pluton/commit/b278ec4ed79578397c71fba8e7b609eb598d388d))
* **agent:** canonicalize integrity hashes and document backup operations ([9021b12](https://github.com/ffigoperdana/pluton/commit/9021b1274f3ea084a887446e321bc6984a688497))
* **agent:** canonicalize integrity hashes and document backup operations ([1ec588b](https://github.com/ffigoperdana/pluton/commit/1ec588b3d3f85ea56880a6328b9d9f1a0e6eaa7d))
* **agent:** keep enrollment errors visible inside dialog ([2633c66](https://github.com/ffigoperdana/pluton/commit/2633c66299fef0941024d86e9c866ed7d1bda86f))
* **agent:** keep enrollment errors visible inside dialog ([828b5c2](https://github.com/ffigoperdana/pluton/commit/828b5c29ec3e7903525a0b899a75542a9a688644))
* **agent:** preserve safe upgrade failure diagnostics ([d46e72c](https://github.com/ffigoperdana/pluton/commit/d46e72caae05b46b038414edf747f22666455290))
* **agent:** preserve safe upgrade failure diagnostics ([d33734f](https://github.com/ffigoperdana/pluton/commit/d33734fca652e3fd5818ce5607d80a19fa938f71))
* **agents:** list Agent 0.8.1 in the frontend test, docs and env templates ([d474a80](https://github.com/ffigoperdana/pluton/commit/d474a80c2128fec54c1b86634d487f3397882043))
* **agent:** sync upgrade backups without following build links ([23d2716](https://github.com/ffigoperdana/pluton/commit/23d2716867eb9e27de076f31d7dfea6182e1c4a8))
* **agent:** sync upgrade backups without following build links ([d3b9b5c](https://github.com/ffigoperdana/pluton/commit/d3b9b5c142b27d40cf1f7aacbf11c5cfaacb178c))
* **browse:** index large managed snapshots with a Restic metadata cac… ([9d3f818](https://github.com/ffigoperdana/pluton/commit/9d3f818546bebd5b60e25f9a9b8ac1338774cb79))
* **browse:** index large managed snapshots with a Restic metadata cache and a no-progress limit ([0e81da3](https://github.com/ffigoperdana/pluton/commit/0e81da345a10993e7c753b54965f6561da4edc9f))
* **browse:** use a persistent Restic cache and a compact index for la… ([df6fcc8](https://github.com/ffigoperdana/pluton/commit/df6fcc8f905832253b718ec042ed18d148459d46))
* **browse:** use a persistent Restic cache and a compact index for large snapshots ([c942d4a](https://github.com/ffigoperdana/pluton/commit/c942d4a3b71ff919450245cafc00c32abcb43aa0))
* **ci:** isolate replica recovery fixture TLS key ([3ed5e50](https://github.com/ffigoperdana/pluton/commit/3ed5e503b0c11081542c6cb738b5c875ef59154c))
* **ci:** wait for measured MySQL fixture admission ([5e5d34d](https://github.com/ffigoperdana/pluton/commit/5e5d34df75a8e840ae23c73ea998de464eed9c95))
* close Jest logging transports before environment teardown ([dee456a](https://github.com/ffigoperdana/pluton/commit/dee456a35d175d5aa8028c786b595d3f28802e32))
* compare verified database snapshot roots safely ([b4aa748](https://github.com/ffigoperdana/pluton/commit/b4aa7488694ec1f63c69590095a13d0a4f6cc3d1))
* compare verified database snapshot roots safely ([e7c26ac](https://github.com/ffigoperdana/pluton/commit/e7c26ac30030f44bb4a02befb58ca5726b9e568a))
* **diagnostics:** keep the probe cleanup alive through a second interrupt ([68c2efe](https://github.com/ffigoperdana/pluton/commit/68c2efe064a7c84b151803030a76c40a3e29319f))
* **diagnostics:** let the lab run the downloaded Rclone from tmpfs and fix the question count ([0fb69b3](https://github.com/ffigoperdana/pluton/commit/0fb69b3e9e77fa2edf1cc67ab8a4c0f0cc43c7b3))
* distinguish export NO-GO and recover global background activity ([b6ddae6](https://github.com/ffigoperdana/pluton/commit/b6ddae69d0ccb9ab02c2918ad89a95319b56a1bc))
* distinguish export NO-GO and recover global background activity ([5cf3bbc](https://github.com/ffigoperdana/pluton/commit/5cf3bbc999ad7ef355709a61a32e5bb656dd1d86))
* distinguish HCP completion acknowledgements and schema failures ([3952c27](https://github.com/ffigoperdana/pluton/commit/3952c27213cf7c0e23a91b024da1488a60add0a3))
* distinguish HCP completion acknowledgements and schema failures ([6448a62](https://github.com/ffigoperdana/pluton/commit/6448a62ca34effadbe7d3009ed6c3bc5a7e3c2f7))
* **download:** stop calling a snapshot with extended attributes malfo… ([e6d8e00](https://github.com/ffigoperdana/pluton/commit/e6d8e00ffbc70cfccf0c4fb307e58b5aa742c605))
* **download:** stop calling a snapshot with extended attributes malformed ([a28bcaa](https://github.com/ffigoperdana/pluton/commit/a28bcaa961ab4d66853378d855080b0b4384578e))
* **enrollment:** accept reviewed standalone Agent 0.7.1 for new installs ([159fef5](https://github.com/ffigoperdana/pluton/commit/159fef5ddc7b8eedcfb2f2366bb28b37d3b8fa1c))
* **enrollment:** accept reviewed standalone Agent 0.7.1 for new installs ([04da631](https://github.com/ffigoperdana/pluton/commit/04da631ec3d28ec4d526bb472de80ef3b0df7b14))
* harden deletion safety and improve collection tables ([c69dfd8](https://github.com/ffigoperdana/pluton/commit/c69dfd8b0c93ad97cb50a28ad4a9b2310edae95a))
* harden deletion safety and improve collection tables ([5565773](https://github.com/ffigoperdana/pluton/commit/55657735aa1c148d7bc13c962637c987b3f955bc))
* improve snapshot recovery actions and diagnostics ([6c93262](https://github.com/ffigoperdana/pluton/commit/6c9326299839b8f312e965574196476536c7f1e8))
* improve snapshot recovery actions and diagnostics ([52a9487](https://github.com/ffigoperdana/pluton/commit/52a94878e63958fb208a6321d60ba9422490a2c8))
* journal HCP publication races before evaluating outcomes ([86cc5d0](https://github.com/ffigoperdana/pluton/commit/86cc5d072641390d0647d50e0ebbba6bd5d8cafd))
* journal HCP publication races before evaluating outcomes ([672e053](https://github.com/ffigoperdana/pluton/commit/672e053fa89869098f1b5ab90832e3a2c94aae45))
* keep reliable downloads outside PWA navigation fallback ([298ae42](https://github.com/ffigoperdana/pluton/commit/298ae429a041d80b3ba834a8c91d5229f116791a))
* keep reliable downloads outside PWA navigation fallback ([9c62783](https://github.com/ffigoperdana/pluton/commit/9c62783ee80f548385279db90fa8063439824ab6))
* **managed:** await cancelled index cleanup before retry ([295e281](https://github.com/ffigoperdana/pluton/commit/295e281f5bef25e5ce073d1fd1f420bc2115f6a4))
* **managed:** prepare snapshot downloads asynchronously ([061aa34](https://github.com/ffigoperdana/pluton/commit/061aa34539dc2ed2c39597c1fd13641c52e87a2c))
* **managed:** preserve POSIX snapshot paths and stabilize recovery browsing ([bdf2f5f](https://github.com/ffigoperdana/pluton/commit/bdf2f5ff4e390e981efcb972ef91c93356a5afc6))
* **managed:** prevent no-op search debounce from resetting pages ([2919d08](https://github.com/ffigoperdana/pluton/commit/2919d08af25fc86b8f41b9511cf70189c8fae26a))
* **managed:** restore classic browser and bound index admission ([b086189](https://github.com/ffigoperdana/pluton/commit/b0861892b1a1e9e511a33decd02f76102725bbfd))
* **managed:** stream and paginate snapshot metadata ([ac77329](https://github.com/ffigoperdana/pluton/commit/ac7732910f020930cd4bb147caf693a1146fdd4c))
* **mysql-worker:** isolate manifest types and verify startup ([4f3e020](https://github.com/ffigoperdana/pluton/commit/4f3e0200e16372be25dbe2fdb8d1bdc0c7fac84a))
* **mysql:** install pinned worker packages from Oracle archive ([23f1d9e](https://github.com/ffigoperdana/pluton/commit/23f1d9e6761c4a8579b3fc88ed1d8c3c58517928))
* **mysql:** install pinned worker packages from Oracle archive ([fc0a4a8](https://github.com/ffigoperdana/pluton/commit/fc0a4a8ba3d6642b2643e855cb4e767503c6706e))
* **mysql:** install verified worker packages in one APT transaction ([ba83c36](https://github.com/ffigoperdana/pluton/commit/ba83c362fd848f10196a853abe71a3c24877b2ae))
* **notifications:** stop reporting an Agent offline when its backup ends ([a42b19d](https://github.com/ffigoperdana/pluton/commit/a42b19d1631d14a13dd4128a9ddab093794b869c))
* **notifications:** stop reporting an Agent offline when its backup ends ([642c199](https://github.com/ffigoperdana/pluton/commit/642c199a423c00af391075e12885ab34445ceb2c))
* preserve export verification failures and calm storage wait status ([648d97e](https://github.com/ffigoperdana/pluton/commit/648d97e8cfebd0fd28f3d2f798be8e3b3be301e5))
* preserve export verification failures and calm storage wait status ([2e0b511](https://github.com/ffigoperdana/pluton/commit/2e0b51169253b216b38b84813c10a00d50e8dc48))
* preserve HCP preflight and cleanup failure evidence ([7536fcc](https://github.com/ffigoperdana/pluton/commit/7536fcce164f07991d46a29439857b609e4413c8))
* preserve lexical binding in export encryption stream ([d3f98d8](https://github.com/ffigoperdana/pluton/commit/d3f98d871cd4c4181e5052c98c68f4bf278585dd))
* preserve remote device settings during display rename ([c2e6ae1](https://github.com/ffigoperdana/pluton/commit/c2e6ae1c0a83ee06a062390e9742bde0d83c664a))
* preserve remote device settings during display rename ([afbc14e](https://github.com/ffigoperdana/pluton/commit/afbc14eea3c9baf4283947ecc4265eb106e1ad16))
* recognize promotion trigger refusals from another realm ([5655ba3](https://github.com/ffigoperdana/pluton/commit/5655ba34ba5ce73e253f9b9075a7a3915c3b0c78))
* **recovery:** diagnose replica timeouts and show live progress ([3e51e5c](https://github.com/ffigoperdana/pluton/commit/3e51e5c24d8b1651b651a64d91c158f27d8ddf67))
* **recovery:** diagnose replica timeouts and show live progress ([c779af9](https://github.com/ffigoperdana/pluton/commit/c779af98123d161c57af666112f085029e35feba))
* **recovery:** observe replica readback stalls and finalize after cle… ([8becbe9](https://github.com/ffigoperdana/pluton/commit/8becbe9c9c708762ecb64c686a5157102558e0c8))
* **recovery:** observe replica readback stalls and finalize after cleanup ([e38ca82](https://github.com/ffigoperdana/pluton/commit/e38ca82f1a2ef82d1ecab3ed0289816da4b351ca))
* **recovery:** report restic backend retries instead of idle archive output ([ac7a03c](https://github.com/ffigoperdana/pluton/commit/ac7a03c227015b34e6f3518237c2a01bbfb1cc98))
* **recovery:** stop requesting gzip on managed S3 rclone sessions ([0b8d83c](https://github.com/ffigoperdana/pluton/commit/0b8d83c6a74a2beb0bb0ee57ee6ca7f51117c00b))
* **recovery:** verify managed symlink exports and staged restores ([3a78cee](https://github.com/ffigoperdana/pluton/commit/3a78cee1870fc1a23302a9f8f0ccaaf4b2a963d8))
* **recovery:** verify managed symlink exports and staged restores ([c9017b8](https://github.com/ffigoperdana/pluton/commit/c9017b809efa92a62a542a346910a862a2b3a07f))
* **recovery:** wait for replica archive consumer completion ([647dfa9](https://github.com/ffigoperdana/pluton/commit/647dfa9f991feca2e99570f26826ab73f6e48fd1))
* **recovery:** wait for replica archive consumer completion ([65456f8](https://github.com/ffigoperdana/pluton/commit/65456f896b3d507c017e8b87053302534250f7ad))
* **relocation:** compare relocation locations per SFTP server ([351b31e](https://github.com/ffigoperdana/pluton/commit/351b31e7f05fe7e583eeb5eb3d440986eeb3107e))
* **relocation:** compare relocation locations per SFTP server ([6a51a19](https://github.com/ffigoperdana/pluton/commit/6a51a19de162bddff92d004d04b0c287a70a3823))
* **relocation:** refuse to move a primary repository that is not SFTP ([20b00e1](https://github.com/ffigoperdana/pluton/commit/20b00e1c2bc56d824acaae1a104d089fa927037a))
* **replication:** continue a long first copy after each 24-hour turn ([6a8e215](https://github.com/ffigoperdana/pluton/commit/6a8e21500ebc27dd5d0387426c2696eef122ad03))
* **replication:** continue a long first copy after each 24-hour turn ([38ce2f5](https://github.com/ffigoperdana/pluton/commit/38ce2f58331051e22b2153bcfaf007406bcc2f3f))
* **replication:** give Restic copies temporary space on the data volume ([4a43d8c](https://github.com/ffigoperdana/pluton/commit/4a43d8c29244bcc87e01d81f1564b28dd4f54bf1))
* **replication:** hide the mirror badge on unsuccessful backups ([eee78b2](https://github.com/ffigoperdana/pluton/commit/eee78b219b9aa84d3d72cfdded7cffcf81f837e2))
* **replication:** keep Restic temporary packs on the data volume in D… ([9573e30](https://github.com/ffigoperdana/pluton/commit/9573e30f92f26becc9016854c9abb75c30747d89))
* **replication:** keep Restic temporary packs on the data volume in Docker ([648e3b1](https://github.com/ffigoperdana/pluton/commit/648e3b1f53c459e67b8d32576286c7501610ec40))
* **replication:** stop stuck copies by progress instead of a fixed 30-minute limit ([b7e10e5](https://github.com/ffigoperdana/pluton/commit/b7e10e5e7e1361842a8700fc969e368af7ca05aa))
* **replication:** stop stuck copies by progress instead of a fixed 30… ([2a2d71d](https://github.com/ffigoperdana/pluton/commit/2a2d71d3dce74ef56728f601f4fd8a348e4be580))
* **restore:** stage snapshots with uncarried xattrs, show real counts, allow skipping links ([9d5820e](https://github.com/ffigoperdana/pluton/commit/9d5820e47f3b56d20fcf32699dbb3505751a964d))
* **schedule:** cancel a pending offline-Agent wait on pause, removal and test teardown ([57fd398](https://github.com/ffigoperdana/pluton/commit/57fd39850ad516125003fa5656b5eca432f43c5f))
* **schedule:** queue a Source Access plan behind the Agent's running backup ([2a950da](https://github.com/ffigoperdana/pluton/commit/2a950da1873eda9b96fca5a175e74677920814ff))
* **scheduler:** add explicit WIB timezone and safe backup dispatch ([5126fb7](https://github.com/ffigoperdana/pluton/commit/5126fb78e25d3f0314ba3987e804ca626e2ae634))
* **scheduler:** add explicit WIB timezone and safe backup dispatch ([ce314b8](https://github.com/ffigoperdana/pluton/commit/ce314b8d54d83c62611a085c71dcdcdb2253ff37))
* **schedule:** record a failed backup when a scheduled run cannot rea… ([a84f8d1](https://github.com/ffigoperdana/pluton/commit/a84f8d18bc345a85e3d47fa7e48ec0600118a62c))
* **schedule:** record a failed backup when a scheduled run cannot reach its Agent ([0cc4c03](https://github.com/ffigoperdana/pluton/commit/0cc4c03a7aaed0759403af5ffe2c9d61354caa90))
* **security:** pin Server and recovery worker to Node.js 24.22.1 ([0c74138](https://github.com/ffigoperdana/pluton/commit/0c741389194410e9424cb915f6b5103b78797af8))
* **security:** pin Server and recovery worker to Node.js 24.22.1 ([b200722](https://github.com/ffigoperdana/pluton/commit/b20072255ba8a091cf47594d9a7c9b0dcb12b57d))
* **snapshot-index:** start an index with 320 MiB free, not the whole 1 GiB cap ([23ad8df](https://github.com/ffigoperdana/pluton/commit/23ad8df8f960cf71de5311afb9a16c83f65880f6))
* stabilize reliable download progress and add pipeline diagnostics ([407b1ba](https://github.com/ffigoperdana/pluton/commit/407b1baf929a09ccec20c81756f974c0c0b5a1f8))
* stabilize reliable download progress and add pipeline diagnostics ([d843040](https://github.com/ffigoperdana/pluton/commit/d84304087da0d684e72593ac1c18d7c99fa4f9ff))
* **ui:** align MCP administration controls with Pluton fields and buttons ([8871270](https://github.com/ffigoperdana/pluton/commit/88712705c6ab08e1c68a6046c613975ebaccf407))
* **ui:** clarify Browse Snapshot and Snapshot Details hierarchy ([ba711db](https://github.com/ffigoperdana/pluton/commit/ba711dbfa9bbeeb785fa3072b2c184ed472a4a3a))
* **ui:** default Move destination to another SFTP Storage ([29a5d6b](https://github.com/ffigoperdana/pluton/commit/29a5d6bc868dacb9b3d9a8c39a7e46930d43d9c7))
* **ui:** frame assisted recovery in the Restore Wizard and show readable recovery values ([fb8af1f](https://github.com/ffigoperdana/pluton/commit/fb8af1fba5fbe5bcdf9ffa54c40c0e0e8fb626fc))
* **ui:** give Assisted Recovery and Mirror Details a clear, themed hierarchy ([0cb2475](https://github.com/ffigoperdana/pluton/commit/0cb2475a986e88c0579c6c543fdfe46dc897c1e4))
* **ui:** give native selects, fieldsets and disclosures a consistent themed look ([155b7f8](https://github.com/ffigoperdana/pluton/commit/155b7f844850dd769b6d0dc0385bb61776ce7442))
* **ui:** keep form controls from submitting forms and make them keyboard operable ([285272d](https://github.com/ffigoperdana/pluton/commit/285272d3e7253d796fe3b971db91babe03fcbc15))
* **ui:** keep toggles and status colors readable in both themes ([2d5821e](https://github.com/ffigoperdana/pluton/commit/2d5821ecb7d921c13454d0eaab280369fc1acf2b))
* **ui:** make a disabled RadioIconSelect read-only ([64f471c](https://github.com/ffigoperdana/pluton/commit/64f471cc490d22a6be3f1bfdacc5c6a1872b952b))
* **ui:** name icon-only buttons and reveal hover actions on focus ([270ed02](https://github.com/ffigoperdana/pluton/commit/270ed0270481cddf1aa7710e82145578f12a5fd0))
* **ui:** one open dropdown at a time and self-closing success toasts ([2dcf097](https://github.com/ffigoperdana/pluton/commit/2dcf0970bdb5703bea4c1d0d2f52333e2c167ac7))
* **ui:** one open dropdown at a time and self-closing success toasts ([5f065dc](https://github.com/ffigoperdana/pluton/commit/5f065dcfc0f7bee8949417c116fd20fbed48d6e6))
* **ui:** pad the local snapshot comparison status line ([7ace756](https://github.com/ffigoperdana/pluton/commit/7ace75614151c0c7d5212fc1dd790e08cb3a064e))
* verify HCP cleanup versioning and deadline evidence ([22516fe](https://github.com/ffigoperdana/pluton/commit/22516fe8c74445049c14fab150e691776c9f2034))
* verify HCP cleanup versioning and deadline evidence ([f1fe14a](https://github.com/ffigoperdana/pluton/commit/f1fe14abfb593ce0ae14def76d980c3472c09f47))
* verify HCP multipart completion response bodies ([90c4e90](https://github.com/ffigoperdana/pluton/commit/90c4e90483bfca47b5a90b03a08415c0f368ba3e))
* verify HCP multipart completion response bodies ([3180d8d](https://github.com/ffigoperdana/pluton/commit/3180d8da7cca939ca49c8ab797676dc2993fae7e))
* verify HCP semantic multipart conflict rejections ([65014f3](https://github.com/ffigoperdana/pluton/commit/65014f30f3808bc60d335a83bbef670e07e2d3f6))
* verify HCP semantic multipart conflict rejections ([0cdc95b](https://github.com/ffigoperdana/pluton/commit/0cdc95b8cbe0e7dec892938bcfd8b871f81ef74c))
* verify inert HCP export-prefix directory markers ([522299b](https://github.com/ffigoperdana/pluton/commit/522299bfcdbe2edddb9542b51cc0aa16cf4b840f))
* verify inert HCP export-prefix directory markers ([e346855](https://github.com/ffigoperdana/pluton/commit/e346855451ba28a34cb78523d351aa9e051624d2))
* **web:** stop the UI from tripping proxy bans and rate limits ([bcd4f46](https://github.com/ffigoperdana/pluton/commit/bcd4f469e03fc4a3ab833c8d74c3ae23d924abd3))
* **web:** stop the UI from tripping proxy bans and rate limits ([b3bf587](https://github.com/ffigoperdana/pluton/commit/b3bf587d30e80c2cba19a68d30d5829169bc6514))


### Documentation

* add form control accessibility to the UI polish report ([bf1a6db](https://github.com/ffigoperdana/pluton/commit/bf1a6db734c8a9a76031ed78974d784ecd13d019))
* add the MCP administration polish to the UI report ([5190c6a](https://github.com/ffigoperdana/pluton/commit/5190c6a44074c9bdeaaec76155ce96d6885d864c))
* add wire contract and stage 1 implementation plans for S3 Agent repositories ([36bc483](https://github.com/ffigoperdana/pluton/commit/36bc483a5854255f2213e8e7bc2c778103d5c2ee))
* **agent-s3:** align in-app articles with S3 Agent primaries ([55f2d93](https://github.com/ffigoperdana/pluton/commit/55f2d930b8a36a31099d49368212452954682d3e))
* **agent-s3:** correct key, enrollment and evidence statements ([94a3d8f](https://github.com/ffigoperdana/pluton/commit/94a3d8f24930b652164b2fd66bc3662424444bff))
* **agent-s3:** document S3 as a Managed Agent primary repository ([1fb990d](https://github.com/ffigoperdana/pluton/commit/1fb990d49da620df77f3f960ce3ddee5c2a234d8))
* **agent-s3:** report the S3 Agent repository server change ([f5c6623](https://github.com/ffigoperdana/pluton/commit/f5c662336a373fbecf85dcaeff9310cee5d045c6))
* **api:** record route audit and MCP delivery evidence ([0c0b29e](https://github.com/ffigoperdana/pluton/commit/0c0b29e7f312aeb37a8ed5f6ede099f5c953d668))
* design restore to an Agent host ([5b7ffcf](https://github.com/ffigoperdana/pluton/commit/5b7ffcfcfef27dc4b198cda27f06a04773c4f479))
* design S3 as a Managed Agent repository ([f2ada0c](https://github.com/ffigoperdana/pluton/commit/f2ada0c3ed0469c384fe0fdce6b294919fcaf068))
* **diagnostics:** correct the Agent S3 probe notes and operator safety steps ([bc48535](https://github.com/ffigoperdana/pluton/commit/bc48535fa6f77dc3790d65fdfd3fba37f70286db))
* **diagnostics:** explain how to run and read the Agent S3 probe ([b871b12](https://github.com/ffigoperdana/pluton/commit/b871b12e71e3af87785394849e64e30b29e099de))
* **diagnostics:** record the confirmed replica readback root cause ([2417cb7](https://github.com/ffigoperdana/pluton/commit/2417cb78c684f51d68bdb102d3757a99d3610166))
* docs/BACKUP_PRIORITY.md and the operations/backup-priority guide. ([ea5902c](https://github.com/ffigoperdana/pluton/commit/ea5902c41ec01be0adb02e3633fc0172e2d343dd))
* **enrollment:** name Debian 13 as a supported Agent host ([a014cb1](https://github.com/ffigoperdana/pluton/commit/a014cb105d133bf46eabe0a547eac414b43465dc))
* **enrollment:** name Debian 13 as a supported Agent host ([4e002dc](https://github.com/ffigoperdana/pluton/commit/4e002dcaa4cd768961d56c9a6e6b2d52c6fc91b3))
* long Managed Agent backups, busy Agents and Agent 0.8.1 ([2565300](https://github.com/ffigoperdana/pluton/commit/2565300a0d90154758dce8e171694ffdb13c6831))
* **mcp:** record v2 validation and staging acceptance gates ([c0e3cf1](https://github.com/ffigoperdana/pluton/commit/c0e3cf1a78513a8b1e0b4488591da227f8d51554))
* record the native control polish in the UI report ([12dfaa0](https://github.com/ffigoperdana/pluton/commit/12dfaa058a0e06d8d08b882ce5bbf8c62dd32f12))
* record the read-only disabled RadioIconSelect contract ([eac7d9b](https://github.com/ffigoperdana/pluton/commit/eac7d9b67b6c1db1f9eef02511054bb968e5914d))
* record the recovery follow-up and list every branch file in the UI report ([7ae26fb](https://github.com/ffigoperdana/pluton/commit/7ae26fbdda4696e906ad8093f022bc197be723ad))
* regenerate the API inventory after rebasing onto main ([ccaf75f](https://github.com/ffigoperdana/pluton/commit/ccaf75fbb7b3d2fcb4465744c488726f2ddad294))
* **relocation:** record local browser walkthrough ([0b1c7dc](https://github.com/ffigoperdana/pluton/commit/0b1c7dca5e0f989fd352daa539084b5635a56740))
* **relocation:** report, UAT and rollback for plan repository relocation ([11b5e70](https://github.com/ffigoperdana/pluton/commit/11b5e706ea0ef25f6e034e5b499df6624920dd4b))
* report the conservative UI/UX consistency polish ([e051898](https://github.com/ffigoperdana/pluton/commit/e051898ed98b0a0e36c018563fd790ad5382ebf2))
* seal database passwords in Agent payload version 5 ([3d241ea](https://github.com/ffigoperdana/pluton/commit/3d241ead06c5ae840cfa9d705054344a7e7ea66f))
* seal database passwords in the Agent 0.8.0 plan ([deae668](https://github.com/ffigoperdana/pluton/commit/deae668ac31cc64d8854b28b78da2c886ac72e1c))

## [0.18.0-alpha.1](https://github.com/ffigoperdana/pluton/compare/v0.17.0-alpha.1...v0.18.0-alpha.1) (2026-10-06)


### Features

* add ability to create new storage in Add plan screen. ([301d08f](https://github.com/ffigoperdana/pluton/commit/301d08fc75bd11d6a2ede9a2e2013dd079432246))
* add backup replication feature ([95fe103](https://github.com/ffigoperdana/pluton/commit/95fe1030a3a5e6261af8db0b4a2bfc6532290803))
* add better storage error handling ([7af1f7e](https://github.com/ffigoperdana/pluton/commit/7af1f7e9cd625527e4ede314994c7ab360c77b7a))
* add caching for snapshot data loading ([ac286fc](https://github.com/ffigoperdana/pluton/commit/ac286fc654d5e6afc97298131cbafcfdb4d55cf1))
* add dry run progress tracking ([e9008b1](https://github.com/ffigoperdana/pluton/commit/e9008b1aadecbfb26f492bc41bc7391b81a62da4))
* add new remote storage integrations ([fd12166](https://github.com/ffigoperdana/pluton/commit/fd121665b6558f5aceb89ee262616105ec1f3be7))
* add pre-backup free-space check on the destination ([e8d9baa](https://github.com/ffigoperdana/pluton/commit/e8d9baad7721c23900c8374b353193672382d263))
* add pre-restore free-space check on the destination ([83aaea4](https://github.com/ffigoperdana/pluton/commit/83aaea46fb9b835b4cab0a814a524a6fee8cdfaa))
* add the ability to browse storage files ([39314e9](https://github.com/ffigoperdana/pluton/commit/39314e948a5539d8794d79f689edbfe0d509ec43))
* adds discord and slack notification methods ([bdbf85d](https://github.com/ffigoperdana/pluton/commit/bdbf85dbb4798053df01d6702f416e05758ecef9))
* adds file stats trend graph ([a729d58](https://github.com/ffigoperdana/pluton/commit/a729d58847f18e195c057ad72172074885b67a21))
* adds password hashing for harden security ([fed43a2](https://github.com/ffigoperdana/pluton/commit/fed43a2fe3c7f063a514da11789a409cdba9a53f))
* adds password reset mechanism ([780ced1](https://github.com/ffigoperdana/pluton/commit/780ced1e9a761cbb4d86ef69c41391a058ba5e21))
* adds the ability to backup & restore pluton itself ([9eb13f4](https://github.com/ffigoperdana/pluton/commit/9eb13f49b1201bed80c6da38c4801981790c85d0))
* adds the ability to browse snapshot files ([d8313af](https://github.com/ffigoperdana/pluton/commit/d8313af6f2debd8100826348dc2688ef63f35b4c))
* adds the ability to check Backup Integrity ([165999b](https://github.com/ffigoperdana/pluton/commit/165999b1bd3f840ae91aa09c9e43e967148111d2))
* adds the ability to connect various drives directly without external rclone ([253c659](https://github.com/ffigoperdana/pluton/commit/253c659af549048f229834dbfdeb4bddbd565ed9))
* adds the ability to create S3 Compatible storage ([7e93171](https://github.com/ffigoperdana/pluton/commit/7e93171fb5b0bb6fb860305ca7437a1011edb28c))
* adds the ability to filter plans & persist sorting ([edb8769](https://github.com/ffigoperdana/pluton/commit/edb87694df71fabca6a99b4ebda95f71b4d7b856))
* adds the ability to get push notifications on backup events via ntfy ([27d81d2](https://github.com/ffigoperdana/pluton/commit/27d81d2cc9156ea2c74e88af3b880cf4e5aad037))
* adds the ability to repair repo issues from ui for some cases ([8fa84e5](https://github.com/ffigoperdana/pluton/commit/8fa84e51b96b5c69729c4a5ec2cacb0993ce3d71))
* adds the ability to run backups every x minutes ([fe69eed](https://github.com/ffigoperdana/pluton/commit/fe69eed5bb4e1014138c875b20a3335c367afed8))
* adds the ability to skip first backup run on plan creation ([b588885](https://github.com/ffigoperdana/pluton/commit/b58888527facc1b7f8996c92cdb7f2f0f5d34465))
* adds Two Factor Authentication ([ef9aaf6](https://github.com/ffigoperdana/pluton/commit/ef9aaf6f643933d9778c0d3cdcc82c7627077f88))
* adds version update notice in footer ([6c0b5ad](https://github.com/ffigoperdana/pluton/commit/6c0b5ad6cbead2dc40186f35760da4bfb1d521e0))
* enhance pruning mechanism. Thanks [@akleber](https://github.com/akleber) ([663d101](https://github.com/ffigoperdana/pluton/commit/663d10172c0977f8ed44a45f6410b868dc9e0cb5)), closes [#53](https://github.com/ffigoperdana/pluton/issues/53)
* sign windows installer ([2396692](https://github.com/ffigoperdana/pluton/commit/239669261861aefcc943ba1f66d22b85d4205552))


### Bug Fixes

* adds missing macOS build. ([342a33c](https://github.com/ffigoperdana/pluton/commit/342a33c94b60ad1c6afa0e57ef8e5d0f7ee62638))
* ambiguous storage field labels. ([e3413e8](https://github.com/ffigoperdana/pluton/commit/e3413e8ecf9aeb79e588f6eb0337a8f3d4f95edb))
* backup and restore success toast box appears twice. ([cc2a1e6](https://github.com/ffigoperdana/pluton/commit/cc2a1e6c628ca857c5234f7c13ce3b414d030926))
* backup cancel action sometimes in some cases ([113aefd](https://github.com/ffigoperdana/pluton/commit/113aefde9593edbc0a23e12c6b8c781cb95db210))
* broken ALLOW_FILE_BROWSER config ([ca01522](https://github.com/ffigoperdana/pluton/commit/ca015222a198cfc1037321b986d577ebf7c2e7c0))
* broken data removal functionality on plan deletion. ([02cbd67](https://github.com/ffigoperdana/pluton/commit/02cbd67db4a5c13d9de0d595419a41b2e905acee))
* broken links in notification emails. ([3a42910](https://github.com/ffigoperdana/pluton/commit/3a42910ff02590b5239b9597c158a4bc99f05a87))
* broken UI in some instance. ([7c144c2](https://github.com/ffigoperdana/pluton/commit/7c144c269c84ce4593525969c2332da8a10f120b))
* build failure due to missing environment value needed for secrets. ([8f5fed9](https://github.com/ffigoperdana/pluton/commit/8f5fed9b57047640950e14e0bd0100d9ed0835a7))
* clear interrupted backups and restores on startup ([4eebc84](https://github.com/ffigoperdana/pluton/commit/4eebc84d80b421158c0036e787b11de35920e67e))
* correct off-by-one in job retry counting ([13b2325](https://github.com/ffigoperdana/pluton/commit/13b232516443a910703c7da34d20b66e813ced71))
* docker build was not building arm64 build ([62b61dc](https://github.com/ffigoperdana/pluton/commit/62b61dc2cf9cb199ad64b1de38f43a53b01c8b56))
* don't require credentials input on re-install with data preserved on linux installation ([dee87c2](https://github.com/ffigoperdana/pluton/commit/dee87c24cb0d61ea7c60d3f3b993fd47e16d1cc8))
* download cleaning cron task ([6350866](https://github.com/ffigoperdana/pluton/commit/6350866a84dad88e46330c3ce7c14c98e7e5460c))
* fail a stuck backup instead of locking the job queue ([1ee6167](https://github.com/ffigoperdana/pluton/commit/1ee6167c45ee599865a45607c10257d750691f30))
* file owner name issue on linux in File Manager ([20a155e](https://github.com/ffigoperdana/pluton/commit/20a155ea79350615825c795691e6bd3109cfcb01))
* inaccessibility of windows keyring due to missing vcredist dependency. ([1b758f9](https://github.com/ffigoperdana/pluton/commit/1b758f9b2017ebc13e512b1126b9323f0c4bb015))
* incorrect cron schedule  for 12AM backup plans ([d10c022](https://github.com/ffigoperdana/pluton/commit/d10c02262cbf9d8eab07054695842227995d656b))
* incorrect version number in the ui. ([8aa8cea](https://github.com/ffigoperdana/pluton/commit/8aa8cea6bcdea29bab736f8cd8245b8fb2d22b7b))
* library build issue ([216db73](https://github.com/ffigoperdana/pluton/commit/216db73188baaa9de43275407eea808812d9a2b7))
* Minor Ui adjustments ([2645f16](https://github.com/ffigoperdana/pluton/commit/2645f16c17a388d893c256a367a23af986de0cd4))
* minor ui issue ([7cbe8dd](https://github.com/ffigoperdana/pluton/commit/7cbe8ddf9a3bf592a59038974a73c56c5dc03a1c))
* minor ui issues ([13da83a](https://github.com/ffigoperdana/pluton/commit/13da83a91c3e17d0fc4fe07567bbdc5a3ebdc9ff))
* minor ui issues ([8b6645b](https://github.com/ffigoperdana/pluton/commit/8b6645bd5d40ae927e824b09f01186f0c731088e))
* minor ui issues ([e47c602](https://github.com/ffigoperdana/pluton/commit/e47c602ed5f42f4a3ac0eb0ed7b333809186e354))
* minor ui issues. ([2f90765](https://github.com/ffigoperdana/pluton/commit/2f90765523938ff0f66b5d5a3e0bba4c5f0bc499))
* minor ui issues. ([59c1e92](https://github.com/ffigoperdana/pluton/commit/59c1e921cc84e545c9251d3a58ada13ce77107d0))
* missing content security policy ([bbb1f2d](https://github.com/ffigoperdana/pluton/commit/bbb1f2d61df7a23d359d6a077faf0ce68fc048dd))
* missing database migration. ([8596e10](https://github.com/ffigoperdana/pluton/commit/8596e10e8a8a45fe10928244aa92767f6c0a2c97))
* Missing device update input validation ([bb9b40a](https://github.com/ffigoperdana/pluton/commit/bb9b40a16849c4d91307d0dab7c827d816d65154))
* missing dry run error event processing ([a64ded5](https://github.com/ffigoperdana/pluton/commit/a64ded595be210fadd8815d328868fb84d90ee02))
* missing security headers ([6e5b153](https://github.com/ffigoperdana/pluton/commit/6e5b1535e8439961fc1231ad6d3129f5eaef99cf))
* plan description could not be updated ([87edc5a](https://github.com/ffigoperdana/pluton/commit/87edc5ad4cd704fb1916373a0cbbc0a3ba343434))
* possible memory leak issue ([f36deab](https://github.com/ffigoperdana/pluton/commit/f36deabe57633ffab7cb0978610476e60136819e))
* prevent duplicate instances on startup ([46b133b](https://github.com/ffigoperdana/pluton/commit/46b133bda733e81502f34af7aa846afe34205001))
* prevent encryption setting changes after plan creation ([67cffba](https://github.com/ffigoperdana/pluton/commit/67cffba561e965551c06a8aee9a09bc7cd24073f))
* remove confusing non-existent sync and rescue feature from the ui ([a1115e6](https://github.com/ffigoperdana/pluton/commit/a1115e622259265f88a269383f4746d4a051fe6c))
* resolve backup error overflow on backup status hover ([c0c410d](https://github.com/ffigoperdana/pluton/commit/c0c410dd46b7ca5f336c1e6b70044128cc70295b))
* resolve cloudflare R2 EU bucket storage connection issue ([2d44a10](https://github.com/ffigoperdana/pluton/commit/2d44a1080b3eb28a8892a113e2faa9daf16e5a4f))
* resolve Cloudflare R2 storage creation issue ([4598e0f](https://github.com/ffigoperdana/pluton/commit/4598e0f8eb8942d98dd719f2b6bffa014b2741c3))
* resolve incomplete restore process on windows build. ([df303eb](https://github.com/ffigoperdana/pluton/commit/df303ebd01ede4468cef5e903477e08d0097a601))
* resolve logs not appearing when log viewer is opened. ([75984f7](https://github.com/ffigoperdana/pluton/commit/75984f77dbbfdf4c507e0f74c7cb47b75baf79d6))
* resolve missing obfuscation on storage update ([4095c45](https://github.com/ffigoperdana/pluton/commit/4095c45e129ef02f1bbff5183ec4b7b0615f8197))
* resolve missing progress display in manual backup ([d80dbb0](https://github.com/ffigoperdana/pluton/commit/d80dbb05c1cf87042b35185e1f0fbfe1b74db9bb))
* resolve possible crashes caused by event failures ([d0905e2](https://github.com/ffigoperdana/pluton/commit/d0905e2871bfe2db1370104618cbdfb8956c836c))
* resolve replication frozen issue on stale lock ([5931b85](https://github.com/ffigoperdana/pluton/commit/5931b8579a15bf2970ef9f7033ba857985130173))
* resolve source & storage field resetting issue on plan creation screen ([8946878](https://github.com/ffigoperdana/pluton/commit/8946878da9b7581ed033f14c4a274bf7fa9142e7))
* resolves app crash on backup progress parsing ([962d11b](https://github.com/ffigoperdana/pluton/commit/962d11bf48fe49fe5a476e1d278677d93b344421))
* resolves auto logout issue ([a58f05c](https://github.com/ffigoperdana/pluton/commit/a58f05c9b70cd2e92b7aa18bad86d29fe5f4f13e))
* resolves blank screens issue when a docker instance is accessed with non-https url ([063a898](https://github.com/ffigoperdana/pluton/commit/063a8987e408be8596b55c08ed8071d46bc555fe))
* resolves blank screens issue when a docker instance is accessed with non-https url ([a395f2d](https://github.com/ffigoperdana/pluton/commit/a395f2d29e4e18fc4bdab27c640771cc54a1971f))
* resolves broken backup plans with disabled encryption ([342b97c](https://github.com/ffigoperdana/pluton/commit/342b97cbac8834d117fb6f548f678ebef30c3568))
* resolves broken build mechanism ([4b76616](https://github.com/ffigoperdana/pluton/commit/4b766169844913df1fc9d0e36e5e4a5e28dd8179))
* resolves broken device settings ([f05d704](https://github.com/ffigoperdana/pluton/commit/f05d704dcd8693eea2da1a8d594fb024e3c87961))
* resolves broken global restic and rclone settings. ([42d84c0](https://github.com/ffigoperdana/pluton/commit/42d84c0fe8379017ab5459ab363d0263ff463af4))
* resolves broken global tasks ([2519fff](https://github.com/ffigoperdana/pluton/commit/2519fffe3b1cbd67ad512754f10e79c20a5b73f2))
* resolves broken linux AppImage download link ([bfe90a1](https://github.com/ffigoperdana/pluton/commit/bfe90a14f7a656d27e69233c21bb4279f14a9dab))
* resolves broken local storage path for remote machines ([221e571](https://github.com/ffigoperdana/pluton/commit/221e571cb88fcd1e70f2d7c4ec57c94098cd31c9))
* resolves broken password-reset functionality ([22a57f1](https://github.com/ffigoperdana/pluton/commit/22a57f1f14c6c6d9ee98808f7d71826657c41c49))
* resolves broken proton drive connectivity for account with 2fa enabled. ([efff40a](https://github.com/ffigoperdana/pluton/commit/efff40a8c88f86c0eb54d2ce5fd304bbf334377e))
* resolves broken redirect on login page ([1ef076a](https://github.com/ffigoperdana/pluton/commit/1ef076a41d46ec00ddfe397e7ffc7b3c4399a7a0))
* resolves broken self-backup for local storage ([564c4a6](https://github.com/ffigoperdana/pluton/commit/564c4a63fd971f11f7b4ff0ba9fcaa0869368575))
* resolves broken smtp input fields ([b9c05ea](https://github.com/ffigoperdana/pluton/commit/b9c05ea4518478673a7f5d673086e1fb28011ab1))
* resolves broken storage update when there was no plan associated ([0b9417d](https://github.com/ffigoperdana/pluton/commit/0b9417d331c08266cccc02cff22a3ef3856aede8))
* resolves broken sync backups in pro ([977c8cf](https://github.com/ffigoperdana/pluton/commit/977c8cfe9c75a0d661e25600816cb8db6942ee39))
* resolves broken Wasabi integration due to invalid region endpoint ([317f3b8](https://github.com/ffigoperdana/pluton/commit/317f3b8ec58dae843fe0a8041b015049651561e8)), closes [#123](https://github.com/ffigoperdana/pluton/issues/123)
* resolves bug that prevents updating plan with x days interval ([88e1a90](https://github.com/ffigoperdana/pluton/commit/88e1a90059bbdccd8bd9e61856a861dc5cb5b732))
* resolves buggy interval labels in various places ([a9cd1af](https://github.com/ffigoperdana/pluton/commit/a9cd1af263402477bde881f877fd32c21cf02d5a))
* resolves disappearing progress bar issue when plan contains more than 90 backups ([7441e54](https://github.com/ffigoperdana/pluton/commit/7441e545017b9f7fe980a761585e8e8075f75199))
* resolves duplicate prune option ([8bbeaf7](https://github.com/ffigoperdana/pluton/commit/8bbeaf7442fb4ae90da54cf15e5aadb4efb610de))
* resolves duplicates in snapshot comparison viewer ([b744c77](https://github.com/ffigoperdana/pluton/commit/b744c77358dfe758df549aaa8150652cd5bc0fe7))
* resolves ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error when running behind reverse-proxy ([938b5ba](https://github.com/ffigoperdana/pluton/commit/938b5bab3e1aaec618d0ec99d072faf1aace7753))
* resolves failed backup issue even when restic succeeds ([f69ed18](https://github.com/ffigoperdana/pluton/commit/f69ed189d293719e739c11585a42d47a724b997b))
* resolves forever loading issue when sync now button was clicked ([6d5d3f6](https://github.com/ffigoperdana/pluton/commit/6d5d3f6feeff98c5f7d8d5294aca4042d9664f4e))
* resolves frontend rate-limit error due to frequent pending setup check ([6194d4e](https://github.com/ffigoperdana/pluton/commit/6194d4e2b5080936f669b79d5dd61aa184ec73eb))
* resolves inability to edit the sync source while creating sync plans ([4ab31e0](https://github.com/ffigoperdana/pluton/commit/4ab31e081ba32e09fa33d7be88845a9d85efbae5))
* resolves incorrect backup count display issue ([ff81a5a](https://github.com/ffigoperdana/pluton/commit/ff81a5aa658acf45a98b1a33157c89706c224cf2))
* resolves incorrect duration value in plan stats for pending backups ([f8b0f69](https://github.com/ffigoperdana/pluton/commit/f8b0f6903ab66cc8c84257a580a590cf42882393)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* resolves incorrect interval label on plans page ([9c2606a](https://github.com/ffigoperdana/pluton/commit/9c2606a6005c6f41254d20d89dcc9f017e84dd66))
* resolves incorrect password field types in Storage Auth settings ([d2ac938](https://github.com/ffigoperdana/pluton/commit/d2ac93802f873adc203dd63e72ece373ffd2b34d))
* resolves incorrect prune policy label issue ([4a6ee46](https://github.com/ffigoperdana/pluton/commit/4a6ee461a57cd7639c1a5e8b310dd1fdfdcb23cf))
* resolves incorrect serving of cached frontend on new release ([61fc5f8](https://github.com/ffigoperdana/pluton/commit/61fc5f81bdac4ce6a8b72af84787ae41c1e07e81))
* resolves incorrect sync source stats on failed syncs. ([d7b2155](https://github.com/ffigoperdana/pluton/commit/d7b2155c5d46ca1752b909e1508778085d192263))
* resolves incorrect timeout issue for user scripts ([bcc7054](https://github.com/ffigoperdana/pluton/commit/bcc70546e8511c75f04bf06b172b2fb3aa2dfce7)), closes [#45](https://github.com/ffigoperdana/pluton/issues/45)
* resolves insufficient memory issue . ([0c29177](https://github.com/ffigoperdana/pluton/commit/0c29177923f7f1bcf5e8f979803586279cf7f522))
* resolves integrity check cron issue ([f2a71c2](https://github.com/ffigoperdana/pluton/commit/f2a71c21d661822fe4684798a251485d0906851c))
* resolves issue that made validating email integration break the settings ([5319aac](https://github.com/ffigoperdana/pluton/commit/5319aacab29a62c54e9bb0e8a9fa40956bf87160))
* resolves JottaCloud connectivity issue ([644ded8](https://github.com/ffigoperdana/pluton/commit/644ded83a0bd7165075a5219b4ea02a88a0b3333))
* resolves Koofr storage connectivity issue ([9991568](https://github.com/ffigoperdana/pluton/commit/99915683097111de91a8cd16489ee9936c1158fa))
* resolves login form firing twice on submission ([41be0d0](https://github.com/ffigoperdana/pluton/commit/41be0d0fe0a1dcaad2029f36ad2950284968cd32))
* resolves long running backup freeze issue ([3705ded](https://github.com/ffigoperdana/pluton/commit/3705ded8c47145fd08b627798cb88d8938421257))
* resolves macOS build issue. ([2b5f9e6](https://github.com/ffigoperdana/pluton/commit/2b5f9e614eec04a373c74f9c5ef314e24944b1e8))
* resolves macos keychain issue on install ([1df22be](https://github.com/ffigoperdana/pluton/commit/1df22be37d83865c42b6f0a6aaf13413d225a764))
* resolves macOS restore/download issue ([6ba8083](https://github.com/ffigoperdana/pluton/commit/6ba808376d9f7c7da0903408621fd85154969162))
* resolves malicious command execution vulnerability ([2e0fb5f](https://github.com/ffigoperdana/pluton/commit/2e0fb5fe7e47a5fa623df9fd632fd5a90bfc4102))
* resolves minor UI issues ([5b9043d](https://github.com/ffigoperdana/pluton/commit/5b9043dfb10bdb7cdab24e14eaf3ba04e1768787))
* resolves minor UI issues ([28ae173](https://github.com/ffigoperdana/pluton/commit/28ae173a95e4970162c076b7eb780651316762e9))
* resolves missing app url on windows installer setup ([a38cd18](https://github.com/ffigoperdana/pluton/commit/a38cd182f869891778e0aef661565f5918932c0d))
* resolves missing drives in file manager on Windows 11 ([8a100de](https://github.com/ffigoperdana/pluton/commit/8a100de827d627b243baf2893a998b0440718fd7))
* resolves missing email error in plan notifications settings ([576459b](https://github.com/ffigoperdana/pluton/commit/576459bf49e9d36f504a859b8e3355cc615a3fdc))
* resolves missing empty storage warning on plan creation ([9a310fd](https://github.com/ffigoperdana/pluton/commit/9a310fde72d0e1f74aa2578b398273bab12dd944))
* resolves missing integrity error in plans page ([45e4407](https://github.com/ffigoperdana/pluton/commit/45e44078d6719322c3bfc0ae696e9c4cd6f35a67))
* resolves missing log for failed repo unlocks ([ecef6aa](https://github.com/ffigoperdana/pluton/commit/ecef6aa881dd227c351c7b26ce0693eecd12fc72))
* resolves missing sign_accept_encoding option in s3 storages. ([75f4363](https://github.com/ffigoperdana/pluton/commit/75f4363e273a6358c50341143fee396c0da206f0))
* resolves missing storage removal failure notice on plan removal ([fd5736c](https://github.com/ffigoperdana/pluton/commit/fd5736cecdccd633c170b7e3510278b914e598b7))
* resolves missing WebDav Server URL field ([1e231ec](https://github.com/ffigoperdana/pluton/commit/1e231ec713bcbeb2bcdb8c7242540dc46f990fe1))
* resolves multiple storage integration issues ([02dbe0d](https://github.com/ffigoperdana/pluton/commit/02dbe0dd0d2825f21fc93dcfd6b4871eec044507))
* resolves not respecting the remove data policy on plan removal ([3f49c42](https://github.com/ffigoperdana/pluton/commit/3f49c42713b303d3a2717450e23912cecd09cc11))
* resolves packet-size crash issue due to invalid formatting ([1da5538](https://github.com/ffigoperdana/pluton/commit/1da5538baab2999be81593b2171c369d69509288))
* resolves plans in db and cron schedule drifting issue ([88ff487](https://github.com/ffigoperdana/pluton/commit/88ff487d4503a8e8e19e8d3eeea60872496461d7)), closes [#69](https://github.com/ffigoperdana/pluton/issues/69)
* resolves post-backup freezing issue in some cases ([f970d00](https://github.com/ffigoperdana/pluton/commit/f970d00aeac78799d6937221443808f3df5a9457))
* resolves Proton Drive connectivity issue ([cd5ec6a](https://github.com/ffigoperdana/pluton/commit/cd5ec6a5e5853aad95886ace6e91f607615377c4))
* resolves rate limiting issue in the frontend ([efd1af0](https://github.com/ffigoperdana/pluton/commit/efd1af04affd3288646c3d17e6d3717c850ff1aa))
* resolves replication and restore failure for plans with local storages. ([52be0c1](https://github.com/ffigoperdana/pluton/commit/52be0c14bf23ff97bc42a7793ed61bd840640dc2))
* resolves sensitive data logging vulnerability ([30f5b54](https://github.com/ffigoperdana/pluton/commit/30f5b54b3a54e28ec364d079f04176af8eb4f0a8))
* resolves server installation issue ([15c10b9](https://github.com/ffigoperdana/pluton/commit/15c10b95fd59344ea1f60de83f24faf21c939be9)), closes [#37](https://github.com/ffigoperdana/pluton/issues/37)
* resolves SFTP & FTP port setting issue ([347638c](https://github.com/ffigoperdana/pluton/commit/347638ca9ddd1153bd94a85c103a37ef62a94af8)), closes [#118](https://github.com/ffigoperdana/pluton/issues/118)
* resolves stale app settings after validating SMTP ([aaf08f2](https://github.com/ffigoperdana/pluton/commit/aaf08f20579587672be5292b8cf813bbca8e021b))
* resolves storage auth options appearing twice while editing storage ([73e8d67](https://github.com/ffigoperdana/pluton/commit/73e8d67e7f47c4f45fe2d590ae9d6da6c5018e27))
* resolves stuck backup issue after previous backup cancellation ([4cd3217](https://github.com/ffigoperdana/pluton/commit/4cd3217a6642b7b8e54d580fd8a06762b17261a3))
* resolves stuck backup issues caused by failed dry run ([189356b](https://github.com/ffigoperdana/pluton/commit/189356b512e93fa53bd21394672cfa2dcda58894))
* resolves tag input fields not being applied ([d988e1a](https://github.com/ffigoperdana/pluton/commit/d988e1acdcc88d7c11a7cb94e83b87f5c62aed0b))
* resolves unnecessary logging ([e6806cb](https://github.com/ffigoperdana/pluton/commit/e6806cb03fc2d386b4ad5f546549c23384593973))
* resolves various mobile ui issues ([54b01ed](https://github.com/ffigoperdana/pluton/commit/54b01edd55af842764204bb0b14a414bc998f1dc))
* resolves various storage connectivity issue ([4eedb11](https://github.com/ffigoperdana/pluton/commit/4eedb11f79970b07d7191c280e47131a8bac9dc8))
* resolves various storage connectivity issues ([6232b9c](https://github.com/ffigoperdana/pluton/commit/6232b9c4ea76f3c41a61c164495fbbccc4482041))
* resolves window close issue on removing a storage ([d2fb005](https://github.com/ffigoperdana/pluton/commit/d2fb0056dc2ddaf6fca974f22c223a7b3a9ebfbe))
* resolves wrong duration & position of active backup in health bar ([0723a76](https://github.com/ffigoperdana/pluton/commit/0723a7692140c3b77a919f45106e4d939aec039a)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* Restore Wizard ui issues. ([791cb2d](https://github.com/ffigoperdana/pluton/commit/791cb2d07837b19987a277340ba51736bb8acdae))
* show missing concurrency limit message on backup now trigger ([5ecbab1](https://github.com/ffigoperdana/pluton/commit/5ecbab1479185ca044156e3ae6b7693a143de0ef))
* stop rclone leaking after a cancelled backup ([3ea4b59](https://github.com/ffigoperdana/pluton/commit/3ea4b59cb3d9bcb58b9a2b6740a00e6f4d7f7975))
* styling issues ([124f5fc](https://github.com/ffigoperdana/pluton/commit/124f5fc8dc4ed19c8d5f894c0c7847fdef597e9e))
* styling issues. ([94e4196](https://github.com/ffigoperdana/pluton/commit/94e4196fbd6733817c26e3d9c5fec4134425f104))
* unstyled email notifications in desktop installations. ([cc4a807](https://github.com/ffigoperdana/pluton/commit/cc4a807c68e736f59816901c1bd832f58d658787))
* unstyled notification email issue. ([a28017c](https://github.com/ffigoperdana/pluton/commit/a28017cbdaa577bbd411283ee24a44e3d9b7f1a6))
* update PlanService tests for remote strategy behavior ([ec3248f](https://github.com/ffigoperdana/pluton/commit/ec3248ffbfae25f3e416731b97eb4eb83d1bf716))
* update status styles to include inProgress state in Plans list ([e3c0bc4](https://github.com/ffigoperdana/pluton/commit/e3c0bc4c6fbde94a35634bbbeca4ac6bc8fa683f))
* various security issues. ([9d96362](https://github.com/ffigoperdana/pluton/commit/9d96362653a7249b0d45093512ae7f8a77764b92))
* various storage integration issues ([044a0d0](https://github.com/ffigoperdana/pluton/commit/044a0d0074967f515fc628af3b875acd42a1c1e6))
* viewing long running backup locks users with rate limit. ([7497df1](https://github.com/ffigoperdana/pluton/commit/7497df19aeee6d8ef2710bb71e4b8575c6b6668d))


### Dependencies

* bump rclone ([1123d35](https://github.com/ffigoperdana/pluton/commit/1123d3549601ddbc4c8eb74a3616f437d174d435))
* bump rclone to v1.75.1 ([f65f78e](https://github.com/ffigoperdana/pluton/commit/f65f78efe19eeb06a4848cffce5eec74e81481b8))
* bump rclone version ([895c1c9](https://github.com/ffigoperdana/pluton/commit/895c1c99ea055c79f78d2440e629e014046b3b97))
* bump rclone version to 1.74.1 ([37cfccf](https://github.com/ffigoperdana/pluton/commit/37cfccf20d6c19e6df9f4ae88d2ba105040a8124))
* bump restic and rclone versions ([3fc8cc7](https://github.com/ffigoperdana/pluton/commit/3fc8cc7be25e796659e2c08a8a4ba7119f5d3fe3))
* rclone version bump ([f947d6e](https://github.com/ffigoperdana/pluton/commit/f947d6e529c2986c3ab78049f86d9cca513a95ac))
* rclone version bump ([2dd3598](https://github.com/ffigoperdana/pluton/commit/2dd3598c98d1a417d57e6757f360f13c6c68d3b7))


### Miscellaneous Chores

* release 0.13.0 ([d8b2379](https://github.com/ffigoperdana/pluton/commit/d8b237923f1410816b539aeabab4432935ca66da))
* release 0.14.0 ([7bb3b62](https://github.com/ffigoperdana/pluton/commit/7bb3b6212865fb4ef98f99c3f3347ba8ae8e5bd5))
* release 0.17.0 ([b34a273](https://github.com/ffigoperdana/pluton/commit/b34a27347299216d68a7173e7f43c94eac4ed6be))


### Code Refactoring

* frontend library css export. ([9cf2dd4](https://github.com/ffigoperdana/pluton/commit/9cf2dd42c997062c571e5c19a0cbcaa78058a993))
* http polling agent communication instead of mqtt ([f3f7f4e](https://github.com/ffigoperdana/pluton/commit/f3f7f4e1c9636cfa69eb28bb9b3107468d144058))
* make linux installations run as a non-root pluton user ([42ad7a5](https://github.com/ffigoperdana/pluton/commit/42ad7a51146358f967b051d6b3b45c69cb7a568a))
* migrate from keychain usage for desktop installations ([fb1da3b](https://github.com/ffigoperdana/pluton/commit/fb1da3bfaaab24e87393a13e0f9dffa09dde4f08))
* remote storage selection ui in storage creation ui. ([a123951](https://github.com/ffigoperdana/pluton/commit/a1239518f1120c53017179670d5bd127f878f219))
* request singing method of agent/server communication ([e7ed295](https://github.com/ffigoperdana/pluton/commit/e7ed29546d793261bb91fc4c3582ec45f88953dd))
* snapshot file change count to only count files and not directories ([ea6e970](https://github.com/ffigoperdana/pluton/commit/ea6e97060dc81a0310897e59cb705a46209c7b07))


### Build System

* bump jsign version ([8318bf7](https://github.com/ffigoperdana/pluton/commit/8318bf75019831f592f79df3928993ac65d27680))
* fix issue that caused the rclone archive extraction to fail. ([fac65e4](https://github.com/ffigoperdana/pluton/commit/fac65e476d6e9abe0a9254bcf8372d76b8cca751))
* fix silent download failure ([8fec462](https://github.com/ffigoperdana/pluton/commit/8fec462fffbd0783837f079aab2b43ee0a1cb059))
* throw error on dangling restic/rclone downloads ([c1b7511](https://github.com/ffigoperdana/pluton/commit/c1b7511f5f2151305aed317c25a39eb0467f5546))

## [0.17.0-alpha.1](https://github.com/ffigoperdana/pluton/compare/pluton-v0.17.0...pluton-v0.17.0-alpha.1) (2026-09-23)


### Features

* add ability to create new storage in Add plan screen. ([301d08f](https://github.com/ffigoperdana/pluton/commit/301d08fc75bd11d6a2ede9a2e2013dd079432246))
* add ability to update backup title and description ([47a919b](https://github.com/ffigoperdana/pluton/commit/47a919b06eed6ee9d174ca337fb18e91826648fe))
* add backup replication feature ([95fe103](https://github.com/ffigoperdana/pluton/commit/95fe1030a3a5e6261af8db0b4a2bfc6532290803))
* add better storage error handling ([7af1f7e](https://github.com/ffigoperdana/pluton/commit/7af1f7e9cd625527e4ede314994c7ab360c77b7a))
* add caching for snapshot data loading ([ac286fc](https://github.com/ffigoperdana/pluton/commit/ac286fc654d5e6afc97298131cbafcfdb4d55cf1))
* add description field to plans ([f905b9a](https://github.com/ffigoperdana/pluton/commit/f905b9a2a213cbc83918d7627de99ff87b76d07c))
* add dry run progress tracking ([e9008b1](https://github.com/ffigoperdana/pluton/commit/e9008b1aadecbfb26f492bc41bc7391b81a62da4))
* add new remote storage integrations ([fd12166](https://github.com/ffigoperdana/pluton/commit/fd121665b6558f5aceb89ee262616105ec1f3be7))
* add pre-backup free-space check on the destination ([e8d9baa](https://github.com/ffigoperdana/pluton/commit/e8d9baad7721c23900c8374b353193672382d263))
* add pre-restore free-space check on the destination ([83aaea4](https://github.com/ffigoperdana/pluton/commit/83aaea46fb9b835b4cab0a814a524a6fee8cdfaa))
* add the ability to browse storage files ([39314e9](https://github.com/ffigoperdana/pluton/commit/39314e948a5539d8794d79f689edbfe0d509ec43))
* adds discord and slack notification methods ([bdbf85d](https://github.com/ffigoperdana/pluton/commit/bdbf85dbb4798053df01d6702f416e05758ecef9))
* adds file stats trend graph ([a729d58](https://github.com/ffigoperdana/pluton/commit/a729d58847f18e195c057ad72172074885b67a21))
* adds password hashing for harden security ([fed43a2](https://github.com/ffigoperdana/pluton/commit/fed43a2fe3c7f063a514da11789a409cdba9a53f))
* adds password reset mechanism ([780ced1](https://github.com/ffigoperdana/pluton/commit/780ced1e9a761cbb4d86ef69c41391a058ba5e21))
* adds the ability to backup & restore pluton itself ([9eb13f4](https://github.com/ffigoperdana/pluton/commit/9eb13f49b1201bed80c6da38c4801981790c85d0))
* adds the ability to browse snapshot files ([d8313af](https://github.com/ffigoperdana/pluton/commit/d8313af6f2debd8100826348dc2688ef63f35b4c))
* adds the ability to check Backup Integrity ([165999b](https://github.com/ffigoperdana/pluton/commit/165999b1bd3f840ae91aa09c9e43e967148111d2))
* adds the ability to connect various drives directly without external rclone ([253c659](https://github.com/ffigoperdana/pluton/commit/253c659af549048f229834dbfdeb4bddbd565ed9))
* adds the ability to create S3 Compatible storage ([7e93171](https://github.com/ffigoperdana/pluton/commit/7e93171fb5b0bb6fb860305ca7437a1011edb28c))
* adds the ability to filter plans & persist sorting ([edb8769](https://github.com/ffigoperdana/pluton/commit/edb87694df71fabca6a99b4ebda95f71b4d7b856))
* adds the ability to get push notifications on backup events via ntfy ([27d81d2](https://github.com/ffigoperdana/pluton/commit/27d81d2cc9156ea2c74e88af3b880cf4e5aad037))
* adds the ability to repair repo issues from ui for some cases ([8fa84e5](https://github.com/ffigoperdana/pluton/commit/8fa84e51b96b5c69729c4a5ec2cacb0993ce3d71))
* adds the ability to run backups every x minutes ([fe69eed](https://github.com/ffigoperdana/pluton/commit/fe69eed5bb4e1014138c875b20a3335c367afed8))
* adds the ability to skip first backup run on plan creation ([b588885](https://github.com/ffigoperdana/pluton/commit/b58888527facc1b7f8996c92cdb7f2f0f5d34465))
* adds Two Factor Authentication ([ef9aaf6](https://github.com/ffigoperdana/pluton/commit/ef9aaf6f643933d9778c0d3cdcc82c7627077f88))
* adds version update notice in footer ([6c0b5ad](https://github.com/ffigoperdana/pluton/commit/6c0b5ad6cbead2dc40186f35760da4bfb1d521e0))
* enhance pruning mechanism. Thanks [@akleber](https://github.com/akleber) ([663d101](https://github.com/ffigoperdana/pluton/commit/663d10172c0977f8ed44a45f6410b868dc9e0cb5)), closes [#53](https://github.com/ffigoperdana/pluton/issues/53)
* sign windows installer ([2396692](https://github.com/ffigoperdana/pluton/commit/239669261861aefcc943ba1f66d22b85d4205552))


### Bug Fixes

* adds missing macOS build. ([342a33c](https://github.com/ffigoperdana/pluton/commit/342a33c94b60ad1c6afa0e57ef8e5d0f7ee62638))
* ambiguous storage field labels. ([e3413e8](https://github.com/ffigoperdana/pluton/commit/e3413e8ecf9aeb79e588f6eb0337a8f3d4f95edb))
* backup and restore success toast box appears twice. ([cc2a1e6](https://github.com/ffigoperdana/pluton/commit/cc2a1e6c628ca857c5234f7c13ce3b414d030926))
* backup cancel action sometimes in some cases ([113aefd](https://github.com/ffigoperdana/pluton/commit/113aefde9593edbc0a23e12c6b8c781cb95db210))
* broken ALLOW_FILE_BROWSER config ([ca01522](https://github.com/ffigoperdana/pluton/commit/ca015222a198cfc1037321b986d577ebf7c2e7c0))
* broken data removal functionality on plan deletion. ([02cbd67](https://github.com/ffigoperdana/pluton/commit/02cbd67db4a5c13d9de0d595419a41b2e905acee))
* broken links in notification emails. ([3a42910](https://github.com/ffigoperdana/pluton/commit/3a42910ff02590b5239b9597c158a4bc99f05a87))
* broken UI in some instance. ([7c144c2](https://github.com/ffigoperdana/pluton/commit/7c144c269c84ce4593525969c2332da8a10f120b))
* build failure due to missing environment value needed for secrets. ([8f5fed9](https://github.com/ffigoperdana/pluton/commit/8f5fed9b57047640950e14e0bd0100d9ed0835a7))
* clear interrupted backups and restores on startup ([4eebc84](https://github.com/ffigoperdana/pluton/commit/4eebc84d80b421158c0036e787b11de35920e67e))
* correct off-by-one in job retry counting ([13b2325](https://github.com/ffigoperdana/pluton/commit/13b232516443a910703c7da34d20b66e813ced71))
* docker build was not building arm64 build ([62b61dc](https://github.com/ffigoperdana/pluton/commit/62b61dc2cf9cb199ad64b1de38f43a53b01c8b56))
* don't require credentials input on re-install with data preserved on linux installation ([dee87c2](https://github.com/ffigoperdana/pluton/commit/dee87c24cb0d61ea7c60d3f3b993fd47e16d1cc8))
* download cleaning cron task ([6350866](https://github.com/ffigoperdana/pluton/commit/6350866a84dad88e46330c3ce7c14c98e7e5460c))
* duplicate advanced storage option fields. ([00cdbaf](https://github.com/ffigoperdana/pluton/commit/00cdbaf816a98db1df3ac906659b00d8e021cc79))
* enhance SidePanel full width style & responsiveness ([79bf889](https://github.com/ffigoperdana/pluton/commit/79bf889003d45c3d21703bb1366e8dd27689806b))
* fail a stuck backup instead of locking the job queue ([1ee6167](https://github.com/ffigoperdana/pluton/commit/1ee6167c45ee599865a45607c10257d750691f30))
* file owner name issue on linux in File Manager ([20a155e](https://github.com/ffigoperdana/pluton/commit/20a155ea79350615825c795691e6bd3109cfcb01))
* inaccessibility of windows keyring due to missing vcredist dependency. ([1b758f9](https://github.com/ffigoperdana/pluton/commit/1b758f9b2017ebc13e512b1126b9323f0c4bb015))
* incorrect cron schedule  for 12AM backup plans ([d10c022](https://github.com/ffigoperdana/pluton/commit/d10c02262cbf9d8eab07054695842227995d656b))
* incorrect version number in the ui. ([8aa8cea](https://github.com/ffigoperdana/pluton/commit/8aa8cea6bcdea29bab736f8cd8245b8fb2d22b7b))
* library build issue ([216db73](https://github.com/ffigoperdana/pluton/commit/216db73188baaa9de43275407eea808812d9a2b7))
* Minor Ui adjustments ([2645f16](https://github.com/ffigoperdana/pluton/commit/2645f16c17a388d893c256a367a23af986de0cd4))
* minor ui issue ([7cbe8dd](https://github.com/ffigoperdana/pluton/commit/7cbe8ddf9a3bf592a59038974a73c56c5dc03a1c))
* minor ui issues ([13da83a](https://github.com/ffigoperdana/pluton/commit/13da83a91c3e17d0fc4fe07567bbdc5a3ebdc9ff))
* minor ui issues ([8b6645b](https://github.com/ffigoperdana/pluton/commit/8b6645bd5d40ae927e824b09f01186f0c731088e))
* minor ui issues ([e47c602](https://github.com/ffigoperdana/pluton/commit/e47c602ed5f42f4a3ac0eb0ed7b333809186e354))
* minor ui issues. ([2f90765](https://github.com/ffigoperdana/pluton/commit/2f90765523938ff0f66b5d5a3e0bba4c5f0bc499))
* minor ui issues. ([59c1e92](https://github.com/ffigoperdana/pluton/commit/59c1e921cc84e545c9251d3a58ada13ce77107d0))
* missing content security policy ([bbb1f2d](https://github.com/ffigoperdana/pluton/commit/bbb1f2d61df7a23d359d6a077faf0ce68fc048dd))
* missing database migration. ([8596e10](https://github.com/ffigoperdana/pluton/commit/8596e10e8a8a45fe10928244aa92767f6c0a2c97))
* Missing device update input validation ([bb9b40a](https://github.com/ffigoperdana/pluton/commit/bb9b40a16849c4d91307d0dab7c827d816d65154))
* missing dry run error event processing ([a64ded5](https://github.com/ffigoperdana/pluton/commit/a64ded595be210fadd8815d328868fb84d90ee02))
* missing error messages on some input fields. ([78d8bb4](https://github.com/ffigoperdana/pluton/commit/78d8bb477733ad87cbae949691e02d66d0929c33))
* missing security headers ([6e5b153](https://github.com/ffigoperdana/pluton/commit/6e5b1535e8439961fc1231ad6d3129f5eaef99cf))
* missing warning in Plan Creation UI for local storage with no path selection. ([95d770e](https://github.com/ffigoperdana/pluton/commit/95d770efa9cca5ddbef6910e043dae0ca6426261))
* notification toasts being hidden by modal backdrop ([9ac2a61](https://github.com/ffigoperdana/pluton/commit/9ac2a61470e47bade9ad5ddda79e5809410278f2))
* plan description could not be updated ([87edc5a](https://github.com/ffigoperdana/pluton/commit/87edc5ad4cd704fb1916373a0cbbc0a3ba343434))
* possible memory leak issue ([f36deab](https://github.com/ffigoperdana/pluton/commit/f36deabe57633ffab7cb0978610476e60136819e))
* prevent duplicate instances on startup ([46b133b](https://github.com/ffigoperdana/pluton/commit/46b133bda733e81502f34af7aa846afe34205001))
* prevent encryption setting changes after plan creation ([67cffba](https://github.com/ffigoperdana/pluton/commit/67cffba561e965551c06a8aee9a09bc7cd24073f))
* remove confusing non-existent sync and rescue feature from the ui ([a1115e6](https://github.com/ffigoperdana/pluton/commit/a1115e622259265f88a269383f4746d4a051fe6c))
* resolve backup error overflow on backup status hover ([c0c410d](https://github.com/ffigoperdana/pluton/commit/c0c410dd46b7ca5f336c1e6b70044128cc70295b))
* resolve cloudflare R2 EU bucket storage connection issue ([2d44a10](https://github.com/ffigoperdana/pluton/commit/2d44a1080b3eb28a8892a113e2faa9daf16e5a4f))
* resolve Cloudflare R2 storage creation issue ([4598e0f](https://github.com/ffigoperdana/pluton/commit/4598e0f8eb8942d98dd719f2b6bffa014b2741c3))
* resolve incomplete restore process on windows build. ([df303eb](https://github.com/ffigoperdana/pluton/commit/df303ebd01ede4468cef5e903477e08d0097a601))
* resolve logs not appearing when log viewer is opened. ([75984f7](https://github.com/ffigoperdana/pluton/commit/75984f77dbbfdf4c507e0f74c7cb47b75baf79d6))
* resolve missing obfuscation on storage update ([4095c45](https://github.com/ffigoperdana/pluton/commit/4095c45e129ef02f1bbff5183ec4b7b0615f8197))
* resolve missing progress display in manual backup ([d80dbb0](https://github.com/ffigoperdana/pluton/commit/d80dbb05c1cf87042b35185e1f0fbfe1b74db9bb))
* resolve possible crashes caused by event failures ([d0905e2](https://github.com/ffigoperdana/pluton/commit/d0905e2871bfe2db1370104618cbdfb8956c836c))
* resolve replication frozen issue on stale lock ([5931b85](https://github.com/ffigoperdana/pluton/commit/5931b8579a15bf2970ef9f7033ba857985130173))
* resolve source & storage field resetting issue on plan creation screen ([8946878](https://github.com/ffigoperdana/pluton/commit/8946878da9b7581ed033f14c4a274bf7fa9142e7))
* resolves app crash on backup progress parsing ([962d11b](https://github.com/ffigoperdana/pluton/commit/962d11bf48fe49fe5a476e1d278677d93b344421))
* resolves auto logout issue ([a58f05c](https://github.com/ffigoperdana/pluton/commit/a58f05c9b70cd2e92b7aa18bad86d29fe5f4f13e))
* resolves blank screens issue when a docker instance is accessed with non-https url ([063a898](https://github.com/ffigoperdana/pluton/commit/063a8987e408be8596b55c08ed8071d46bc555fe))
* resolves blank screens issue when a docker instance is accessed with non-https url ([a395f2d](https://github.com/ffigoperdana/pluton/commit/a395f2d29e4e18fc4bdab27c640771cc54a1971f))
* resolves broken backup plans with disabled encryption ([342b97c](https://github.com/ffigoperdana/pluton/commit/342b97cbac8834d117fb6f548f678ebef30c3568))
* resolves broken build mechanism ([4b76616](https://github.com/ffigoperdana/pluton/commit/4b766169844913df1fc9d0e36e5e4a5e28dd8179))
* resolves broken device settings ([f05d704](https://github.com/ffigoperdana/pluton/commit/f05d704dcd8693eea2da1a8d594fb024e3c87961))
* resolves broken global restic and rclone settings. ([42d84c0](https://github.com/ffigoperdana/pluton/commit/42d84c0fe8379017ab5459ab363d0263ff463af4))
* resolves broken global tasks ([2519fff](https://github.com/ffigoperdana/pluton/commit/2519fffe3b1cbd67ad512754f10e79c20a5b73f2))
* resolves broken linux AppImage download link ([bfe90a1](https://github.com/ffigoperdana/pluton/commit/bfe90a14f7a656d27e69233c21bb4279f14a9dab))
* resolves broken local storage path for remote machines ([221e571](https://github.com/ffigoperdana/pluton/commit/221e571cb88fcd1e70f2d7c4ec57c94098cd31c9))
* resolves broken password-reset functionality ([22a57f1](https://github.com/ffigoperdana/pluton/commit/22a57f1f14c6c6d9ee98808f7d71826657c41c49))
* resolves broken proton drive connectivity for account with 2fa enabled. ([efff40a](https://github.com/ffigoperdana/pluton/commit/efff40a8c88f86c0eb54d2ce5fd304bbf334377e))
* resolves broken redirect on login page ([1ef076a](https://github.com/ffigoperdana/pluton/commit/1ef076a41d46ec00ddfe397e7ffc7b3c4399a7a0))
* resolves broken self-backup for local storage ([564c4a6](https://github.com/ffigoperdana/pluton/commit/564c4a63fd971f11f7b4ff0ba9fcaa0869368575))
* resolves broken smtp input fields ([b9c05ea](https://github.com/ffigoperdana/pluton/commit/b9c05ea4518478673a7f5d673086e1fb28011ab1))
* resolves broken storage update when there was no plan associated ([0b9417d](https://github.com/ffigoperdana/pluton/commit/0b9417d331c08266cccc02cff22a3ef3856aede8))
* resolves broken sync backups in pro ([977c8cf](https://github.com/ffigoperdana/pluton/commit/977c8cfe9c75a0d661e25600816cb8db6942ee39))
* resolves broken Wasabi integration due to invalid region endpoint ([317f3b8](https://github.com/ffigoperdana/pluton/commit/317f3b8ec58dae843fe0a8041b015049651561e8)), closes [#123](https://github.com/ffigoperdana/pluton/issues/123)
* resolves bug that prevents updating plan with x days interval ([88e1a90](https://github.com/ffigoperdana/pluton/commit/88e1a90059bbdccd8bd9e61856a861dc5cb5b732))
* resolves buggy interval labels in various places ([a9cd1af](https://github.com/ffigoperdana/pluton/commit/a9cd1af263402477bde881f877fd32c21cf02d5a))
* resolves disappearing progress bar issue when plan contains more than 90 backups ([7441e54](https://github.com/ffigoperdana/pluton/commit/7441e545017b9f7fe980a761585e8e8075f75199))
* resolves duplicate prune option ([8bbeaf7](https://github.com/ffigoperdana/pluton/commit/8bbeaf7442fb4ae90da54cf15e5aadb4efb610de))
* resolves duplicates in snapshot comparison viewer ([b744c77](https://github.com/ffigoperdana/pluton/commit/b744c77358dfe758df549aaa8150652cd5bc0fe7))
* resolves ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error when running behind reverse-proxy ([938b5ba](https://github.com/ffigoperdana/pluton/commit/938b5bab3e1aaec618d0ec99d072faf1aace7753))
* resolves failed backup issue even when restic succeeds ([f69ed18](https://github.com/ffigoperdana/pluton/commit/f69ed189d293719e739c11585a42d47a724b997b))
* resolves forever loading issue when sync now button was clicked ([6d5d3f6](https://github.com/ffigoperdana/pluton/commit/6d5d3f6feeff98c5f7d8d5294aca4042d9664f4e))
* resolves frontend rate-limit error due to frequent pending setup check ([6194d4e](https://github.com/ffigoperdana/pluton/commit/6194d4e2b5080936f669b79d5dd61aa184ec73eb))
* resolves inability to edit the sync source while creating sync plans ([4ab31e0](https://github.com/ffigoperdana/pluton/commit/4ab31e081ba32e09fa33d7be88845a9d85efbae5))
* resolves incorrect backup count display issue ([ff81a5a](https://github.com/ffigoperdana/pluton/commit/ff81a5aa658acf45a98b1a33157c89706c224cf2))
* resolves incorrect duration value in plan stats for pending backups ([f8b0f69](https://github.com/ffigoperdana/pluton/commit/f8b0f6903ab66cc8c84257a580a590cf42882393)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* resolves incorrect interval label on plans page ([9c2606a](https://github.com/ffigoperdana/pluton/commit/9c2606a6005c6f41254d20d89dcc9f017e84dd66))
* resolves incorrect password field types in Storage Auth settings ([d2ac938](https://github.com/ffigoperdana/pluton/commit/d2ac93802f873adc203dd63e72ece373ffd2b34d))
* resolves incorrect prune policy label issue ([4a6ee46](https://github.com/ffigoperdana/pluton/commit/4a6ee461a57cd7639c1a5e8b310dd1fdfdcb23cf))
* resolves incorrect serving of cached frontend on new release ([61fc5f8](https://github.com/ffigoperdana/pluton/commit/61fc5f81bdac4ce6a8b72af84787ae41c1e07e81))
* resolves incorrect sync source stats on failed syncs. ([d7b2155](https://github.com/ffigoperdana/pluton/commit/d7b2155c5d46ca1752b909e1508778085d192263))
* resolves incorrect timeout issue for user scripts ([bcc7054](https://github.com/ffigoperdana/pluton/commit/bcc70546e8511c75f04bf06b172b2fb3aa2dfce7)), closes [#45](https://github.com/ffigoperdana/pluton/issues/45)
* resolves insufficient memory issue . ([0c29177](https://github.com/ffigoperdana/pluton/commit/0c29177923f7f1bcf5e8f979803586279cf7f522))
* resolves integrity check cron issue ([f2a71c2](https://github.com/ffigoperdana/pluton/commit/f2a71c21d661822fe4684798a251485d0906851c))
* resolves issue that made validating email integration break the settings ([5319aac](https://github.com/ffigoperdana/pluton/commit/5319aacab29a62c54e9bb0e8a9fa40956bf87160))
* resolves JottaCloud connectivity issue ([644ded8](https://github.com/ffigoperdana/pluton/commit/644ded83a0bd7165075a5219b4ea02a88a0b3333))
* resolves Koofr storage connectivity issue ([9991568](https://github.com/ffigoperdana/pluton/commit/99915683097111de91a8cd16489ee9936c1158fa))
* resolves login form firing twice on submission ([41be0d0](https://github.com/ffigoperdana/pluton/commit/41be0d0fe0a1dcaad2029f36ad2950284968cd32))
* resolves long running backup freeze issue ([3705ded](https://github.com/ffigoperdana/pluton/commit/3705ded8c47145fd08b627798cb88d8938421257))
* resolves macOS build issue. ([2b5f9e6](https://github.com/ffigoperdana/pluton/commit/2b5f9e614eec04a373c74f9c5ef314e24944b1e8))
* resolves macos keychain issue on install ([1df22be](https://github.com/ffigoperdana/pluton/commit/1df22be37d83865c42b6f0a6aaf13413d225a764))
* resolves macOS restore/download issue ([6ba8083](https://github.com/ffigoperdana/pluton/commit/6ba808376d9f7c7da0903408621fd85154969162))
* resolves malicious command execution vulnerability ([2e0fb5f](https://github.com/ffigoperdana/pluton/commit/2e0fb5fe7e47a5fa623df9fd632fd5a90bfc4102))
* resolves minor UI issues ([5b9043d](https://github.com/ffigoperdana/pluton/commit/5b9043dfb10bdb7cdab24e14eaf3ba04e1768787))
* resolves minor UI issues ([28ae173](https://github.com/ffigoperdana/pluton/commit/28ae173a95e4970162c076b7eb780651316762e9))
* resolves missing app url on windows installer setup ([a38cd18](https://github.com/ffigoperdana/pluton/commit/a38cd182f869891778e0aef661565f5918932c0d))
* resolves missing drives in file manager on Windows 11 ([8a100de](https://github.com/ffigoperdana/pluton/commit/8a100de827d627b243baf2893a998b0440718fd7))
* resolves missing email error in plan notifications settings ([576459b](https://github.com/ffigoperdana/pluton/commit/576459bf49e9d36f504a859b8e3355cc615a3fdc))
* resolves missing empty storage warning on plan creation ([9a310fd](https://github.com/ffigoperdana/pluton/commit/9a310fde72d0e1f74aa2578b398273bab12dd944))
* resolves missing integrity error in plans page ([45e4407](https://github.com/ffigoperdana/pluton/commit/45e44078d6719322c3bfc0ae696e9c4cd6f35a67))
* resolves missing log for failed repo unlocks ([ecef6aa](https://github.com/ffigoperdana/pluton/commit/ecef6aa881dd227c351c7b26ce0693eecd12fc72))
* resolves missing sign_accept_encoding option in s3 storages. ([75f4363](https://github.com/ffigoperdana/pluton/commit/75f4363e273a6358c50341143fee396c0da206f0))
* resolves missing storage removal failure notice on plan removal ([fd5736c](https://github.com/ffigoperdana/pluton/commit/fd5736cecdccd633c170b7e3510278b914e598b7))
* resolves missing WebDav Server URL field ([1e231ec](https://github.com/ffigoperdana/pluton/commit/1e231ec713bcbeb2bcdb8c7242540dc46f990fe1))
* resolves multiple storage integration issues ([02dbe0d](https://github.com/ffigoperdana/pluton/commit/02dbe0dd0d2825f21fc93dcfd6b4871eec044507))
* resolves not respecting the remove data policy on plan removal ([3f49c42](https://github.com/ffigoperdana/pluton/commit/3f49c42713b303d3a2717450e23912cecd09cc11))
* resolves packet-size crash issue due to invalid formatting ([1da5538](https://github.com/ffigoperdana/pluton/commit/1da5538baab2999be81593b2171c369d69509288))
* resolves plans in db and cron schedule drifting issue ([88ff487](https://github.com/ffigoperdana/pluton/commit/88ff487d4503a8e8e19e8d3eeea60872496461d7)), closes [#69](https://github.com/ffigoperdana/pluton/issues/69)
* resolves post-backup freezing issue in some cases ([f970d00](https://github.com/ffigoperdana/pluton/commit/f970d00aeac78799d6937221443808f3df5a9457))
* resolves Proton Drive connectivity issue ([cd5ec6a](https://github.com/ffigoperdana/pluton/commit/cd5ec6a5e5853aad95886ace6e91f607615377c4))
* resolves rate limiting issue in the frontend ([efd1af0](https://github.com/ffigoperdana/pluton/commit/efd1af04affd3288646c3d17e6d3717c850ff1aa))
* resolves replication and restore failure for plans with local storages. ([52be0c1](https://github.com/ffigoperdana/pluton/commit/52be0c14bf23ff97bc42a7793ed61bd840640dc2))
* resolves sensitive data logging vulnerability ([30f5b54](https://github.com/ffigoperdana/pluton/commit/30f5b54b3a54e28ec364d079f04176af8eb4f0a8))
* resolves server installation issue ([15c10b9](https://github.com/ffigoperdana/pluton/commit/15c10b95fd59344ea1f60de83f24faf21c939be9)), closes [#37](https://github.com/ffigoperdana/pluton/issues/37)
* resolves SFTP & FTP port setting issue ([347638c](https://github.com/ffigoperdana/pluton/commit/347638ca9ddd1153bd94a85c103a37ef62a94af8)), closes [#118](https://github.com/ffigoperdana/pluton/issues/118)
* resolves stale app settings after validating SMTP ([aaf08f2](https://github.com/ffigoperdana/pluton/commit/aaf08f20579587672be5292b8cf813bbca8e021b))
* resolves storage auth options appearing twice while editing storage ([73e8d67](https://github.com/ffigoperdana/pluton/commit/73e8d67e7f47c4f45fe2d590ae9d6da6c5018e27))
* resolves stuck backup issue after previous backup cancellation ([4cd3217](https://github.com/ffigoperdana/pluton/commit/4cd3217a6642b7b8e54d580fd8a06762b17261a3))
* resolves stuck backup issues caused by failed dry run ([189356b](https://github.com/ffigoperdana/pluton/commit/189356b512e93fa53bd21394672cfa2dcda58894))
* resolves tag input fields not being applied ([d988e1a](https://github.com/ffigoperdana/pluton/commit/d988e1acdcc88d7c11a7cb94e83b87f5c62aed0b))
* resolves unnecessary logging ([e6806cb](https://github.com/ffigoperdana/pluton/commit/e6806cb03fc2d386b4ad5f546549c23384593973))
* resolves various mobile ui issues ([54b01ed](https://github.com/ffigoperdana/pluton/commit/54b01edd55af842764204bb0b14a414bc998f1dc))
* resolves various storage connectivity issue ([4eedb11](https://github.com/ffigoperdana/pluton/commit/4eedb11f79970b07d7191c280e47131a8bac9dc8))
* resolves various storage connectivity issues ([6232b9c](https://github.com/ffigoperdana/pluton/commit/6232b9c4ea76f3c41a61c164495fbbccc4482041))
* resolves window close issue on removing a storage ([d2fb005](https://github.com/ffigoperdana/pluton/commit/d2fb0056dc2ddaf6fca974f22c223a7b3a9ebfbe))
* resolves wrong duration & position of active backup in health bar ([0723a76](https://github.com/ffigoperdana/pluton/commit/0723a7692140c3b77a919f45106e4d939aec039a)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* Restore Wizard ui issues. ([791cb2d](https://github.com/ffigoperdana/pluton/commit/791cb2d07837b19987a277340ba51736bb8acdae))
* show missing concurrency limit message on backup now trigger ([5ecbab1](https://github.com/ffigoperdana/pluton/commit/5ecbab1479185ca044156e3ae6b7693a143de0ef))
* Small UI Issues ([672be6d](https://github.com/ffigoperdana/pluton/commit/672be6d8cf2c608697bf011cd7ef9717af4927ab))
* stop rclone leaking after a cancelled backup ([3ea4b59](https://github.com/ffigoperdana/pluton/commit/3ea4b59cb3d9bcb58b9a2b6740a00e6f4d7f7975))
* styling issues ([124f5fc](https://github.com/ffigoperdana/pluton/commit/124f5fc8dc4ed19c8d5f894c0c7847fdef597e9e))
* styling issues. ([94e4196](https://github.com/ffigoperdana/pluton/commit/94e4196fbd6733817c26e3d9c5fec4134425f104))
* UI issues ([9d66d09](https://github.com/ffigoperdana/pluton/commit/9d66d09e5ddb0d28ecae651d73e4b74ded70401d))
* unstyled email notifications in desktop installations. ([cc4a807](https://github.com/ffigoperdana/pluton/commit/cc4a807c68e736f59816901c1bd832f58d658787))
* unstyled notification email issue. ([a28017c](https://github.com/ffigoperdana/pluton/commit/a28017cbdaa577bbd411283ee24a44e3d9b7f1a6))
* update status styles to include inProgress state in Plans list ([e3c0bc4](https://github.com/ffigoperdana/pluton/commit/e3c0bc4c6fbde94a35634bbbeca4ac6bc8fa683f))
* update terminology from "Snapshots" to "Backups" in Plan settings for clarity ([3dab5fa](https://github.com/ffigoperdana/pluton/commit/3dab5fa0a492c453aa79fc710770ed72ad7893ee))
* update UI elements and improve layout for Plan Creation. ([40ea0b0](https://github.com/ffigoperdana/pluton/commit/40ea0b003acc86592fbb10cf7cfa5d4c6dd26fa3))
* various security issues. ([9d96362](https://github.com/ffigoperdana/pluton/commit/9d96362653a7249b0d45093512ae7f8a77764b92))
* various storage integration issues ([044a0d0](https://github.com/ffigoperdana/pluton/commit/044a0d0074967f515fc628af3b875acd42a1c1e6))
* viewing long running backup locks users with rate limit. ([7497df1](https://github.com/ffigoperdana/pluton/commit/7497df19aeee6d8ef2710bb71e4b8575c6b6668d))


### Dependencies

* bump rclone ([1123d35](https://github.com/ffigoperdana/pluton/commit/1123d3549601ddbc4c8eb74a3616f437d174d435))
* bump rclone to v1.75.1 ([f65f78e](https://github.com/ffigoperdana/pluton/commit/f65f78efe19eeb06a4848cffce5eec74e81481b8))
* bump rclone version ([895c1c9](https://github.com/ffigoperdana/pluton/commit/895c1c99ea055c79f78d2440e629e014046b3b97))
* bump rclone version to 1.74.1 ([37cfccf](https://github.com/ffigoperdana/pluton/commit/37cfccf20d6c19e6df9f4ae88d2ba105040a8124))
* bump restic and rclone versions ([3fc8cc7](https://github.com/ffigoperdana/pluton/commit/3fc8cc7be25e796659e2c08a8a4ba7119f5d3fe3))
* rclone version bump ([f947d6e](https://github.com/ffigoperdana/pluton/commit/f947d6e529c2986c3ab78049f86d9cca513a95ac))
* rclone version bump ([2dd3598](https://github.com/ffigoperdana/pluton/commit/2dd3598c98d1a417d57e6757f360f13c6c68d3b7))


### Miscellaneous Chores

* release 0.13.0 ([d8b2379](https://github.com/ffigoperdana/pluton/commit/d8b237923f1410816b539aeabab4432935ca66da))
* release 0.14.0 ([7bb3b62](https://github.com/ffigoperdana/pluton/commit/7bb3b6212865fb4ef98f99c3f3347ba8ae8e5bd5))
* release 0.17.0 ([b34a273](https://github.com/ffigoperdana/pluton/commit/b34a27347299216d68a7173e7f43c94eac4ed6be))


### Code Refactoring

* frontend library css export. ([9cf2dd4](https://github.com/ffigoperdana/pluton/commit/9cf2dd42c997062c571e5c19a0cbcaa78058a993))
* http polling agent communication instead of mqtt ([f3f7f4e](https://github.com/ffigoperdana/pluton/commit/f3f7f4e1c9636cfa69eb28bb9b3107468d144058))
* make linux installations run as a non-root pluton user ([42ad7a5](https://github.com/ffigoperdana/pluton/commit/42ad7a51146358f967b051d6b3b45c69cb7a568a))
* migrate from keychain usage for desktop installations ([fb1da3b](https://github.com/ffigoperdana/pluton/commit/fb1da3bfaaab24e87393a13e0f9dffa09dde4f08))
* remote storage selection ui in storage creation ui. ([a123951](https://github.com/ffigoperdana/pluton/commit/a1239518f1120c53017179670d5bd127f878f219))
* request singing method of agent/server communication ([e7ed295](https://github.com/ffigoperdana/pluton/commit/e7ed29546d793261bb91fc4c3582ec45f88953dd))
* snapshot file change count to only count files and not directories ([ea6e970](https://github.com/ffigoperdana/pluton/commit/ea6e97060dc81a0310897e59cb705a46209c7b07))


### Build System

* bump jsign version ([8318bf7](https://github.com/ffigoperdana/pluton/commit/8318bf75019831f592f79df3928993ac65d27680))
* fix issue that caused the rclone archive extraction to fail. ([fac65e4](https://github.com/ffigoperdana/pluton/commit/fac65e476d6e9abe0a9254bcf8372d76b8cca751))
* fix silent download failure ([8fec462](https://github.com/ffigoperdana/pluton/commit/8fec462fffbd0783837f079aab2b43ee0a1cb059))
* throw error on dangling restic/rclone downloads ([c1b7511](https://github.com/ffigoperdana/pluton/commit/c1b7511f5f2151305aed317c25a39eb0467f5546))

## [0.17.0](https://github.com/ffigoperdana/pluton/compare/pluton-v0.20.0...pluton-v0.17.0) (2026-09-23)


### Features

* add ability to create new storage in Add plan screen. ([301d08f](https://github.com/ffigoperdana/pluton/commit/301d08fc75bd11d6a2ede9a2e2013dd079432246))
* add ability to update backup title and description ([47a919b](https://github.com/ffigoperdana/pluton/commit/47a919b06eed6ee9d174ca337fb18e91826648fe))
* add backup replication feature ([95fe103](https://github.com/ffigoperdana/pluton/commit/95fe1030a3a5e6261af8db0b4a2bfc6532290803))
* add better storage error handling ([7af1f7e](https://github.com/ffigoperdana/pluton/commit/7af1f7e9cd625527e4ede314994c7ab360c77b7a))
* add caching for snapshot data loading ([ac286fc](https://github.com/ffigoperdana/pluton/commit/ac286fc654d5e6afc97298131cbafcfdb4d55cf1))
* add description field to plans ([f905b9a](https://github.com/ffigoperdana/pluton/commit/f905b9a2a213cbc83918d7627de99ff87b76d07c))
* add dry run progress tracking ([e9008b1](https://github.com/ffigoperdana/pluton/commit/e9008b1aadecbfb26f492bc41bc7391b81a62da4))
* add new remote storage integrations ([fd12166](https://github.com/ffigoperdana/pluton/commit/fd121665b6558f5aceb89ee262616105ec1f3be7))
* add pre-backup free-space check on the destination ([e8d9baa](https://github.com/ffigoperdana/pluton/commit/e8d9baad7721c23900c8374b353193672382d263))
* add pre-restore free-space check on the destination ([83aaea4](https://github.com/ffigoperdana/pluton/commit/83aaea46fb9b835b4cab0a814a524a6fee8cdfaa))
* add the ability to browse storage files ([39314e9](https://github.com/ffigoperdana/pluton/commit/39314e948a5539d8794d79f689edbfe0d509ec43))
* adds discord and slack notification methods ([bdbf85d](https://github.com/ffigoperdana/pluton/commit/bdbf85dbb4798053df01d6702f416e05758ecef9))
* adds file stats trend graph ([a729d58](https://github.com/ffigoperdana/pluton/commit/a729d58847f18e195c057ad72172074885b67a21))
* adds password hashing for harden security ([fed43a2](https://github.com/ffigoperdana/pluton/commit/fed43a2fe3c7f063a514da11789a409cdba9a53f))
* adds password reset mechanism ([780ced1](https://github.com/ffigoperdana/pluton/commit/780ced1e9a761cbb4d86ef69c41391a058ba5e21))
* adds the ability to backup & restore pluton itself ([9eb13f4](https://github.com/ffigoperdana/pluton/commit/9eb13f49b1201bed80c6da38c4801981790c85d0))
* adds the ability to browse snapshot files ([d8313af](https://github.com/ffigoperdana/pluton/commit/d8313af6f2debd8100826348dc2688ef63f35b4c))
* adds the ability to check Backup Integrity ([165999b](https://github.com/ffigoperdana/pluton/commit/165999b1bd3f840ae91aa09c9e43e967148111d2))
* adds the ability to connect various drives directly without external rclone ([253c659](https://github.com/ffigoperdana/pluton/commit/253c659af549048f229834dbfdeb4bddbd565ed9))
* adds the ability to create S3 Compatible storage ([7e93171](https://github.com/ffigoperdana/pluton/commit/7e93171fb5b0bb6fb860305ca7437a1011edb28c))
* adds the ability to filter plans & persist sorting ([edb8769](https://github.com/ffigoperdana/pluton/commit/edb87694df71fabca6a99b4ebda95f71b4d7b856))
* adds the ability to get push notifications on backup events via ntfy ([27d81d2](https://github.com/ffigoperdana/pluton/commit/27d81d2cc9156ea2c74e88af3b880cf4e5aad037))
* adds the ability to repair repo issues from ui for some cases ([8fa84e5](https://github.com/ffigoperdana/pluton/commit/8fa84e51b96b5c69729c4a5ec2cacb0993ce3d71))
* adds the ability to run backups every x minutes ([fe69eed](https://github.com/ffigoperdana/pluton/commit/fe69eed5bb4e1014138c875b20a3335c367afed8))
* adds the ability to skip first backup run on plan creation ([b588885](https://github.com/ffigoperdana/pluton/commit/b58888527facc1b7f8996c92cdb7f2f0f5d34465))
* adds Two Factor Authentication ([ef9aaf6](https://github.com/ffigoperdana/pluton/commit/ef9aaf6f643933d9778c0d3cdcc82c7627077f88))
* adds version update notice in footer ([6c0b5ad](https://github.com/ffigoperdana/pluton/commit/6c0b5ad6cbead2dc40186f35760da4bfb1d521e0))
* enhance pruning mechanism. Thanks [@akleber](https://github.com/akleber) ([663d101](https://github.com/ffigoperdana/pluton/commit/663d10172c0977f8ed44a45f6410b868dc9e0cb5)), closes [#53](https://github.com/ffigoperdana/pluton/issues/53)
* sign windows installer ([2396692](https://github.com/ffigoperdana/pluton/commit/239669261861aefcc943ba1f66d22b85d4205552))


### Bug Fixes

* adds missing macOS build. ([342a33c](https://github.com/ffigoperdana/pluton/commit/342a33c94b60ad1c6afa0e57ef8e5d0f7ee62638))
* ambiguous storage field labels. ([e3413e8](https://github.com/ffigoperdana/pluton/commit/e3413e8ecf9aeb79e588f6eb0337a8f3d4f95edb))
* backup and restore success toast box appears twice. ([cc2a1e6](https://github.com/ffigoperdana/pluton/commit/cc2a1e6c628ca857c5234f7c13ce3b414d030926))
* backup cancel action sometimes in some cases ([113aefd](https://github.com/ffigoperdana/pluton/commit/113aefde9593edbc0a23e12c6b8c781cb95db210))
* broken ALLOW_FILE_BROWSER config ([ca01522](https://github.com/ffigoperdana/pluton/commit/ca015222a198cfc1037321b986d577ebf7c2e7c0))
* broken data removal functionality on plan deletion. ([02cbd67](https://github.com/ffigoperdana/pluton/commit/02cbd67db4a5c13d9de0d595419a41b2e905acee))
* broken links in notification emails. ([3a42910](https://github.com/ffigoperdana/pluton/commit/3a42910ff02590b5239b9597c158a4bc99f05a87))
* broken UI in some instance. ([7c144c2](https://github.com/ffigoperdana/pluton/commit/7c144c269c84ce4593525969c2332da8a10f120b))
* build failure due to missing environment value needed for secrets. ([8f5fed9](https://github.com/ffigoperdana/pluton/commit/8f5fed9b57047640950e14e0bd0100d9ed0835a7))
* clear interrupted backups and restores on startup ([4eebc84](https://github.com/ffigoperdana/pluton/commit/4eebc84d80b421158c0036e787b11de35920e67e))
* correct off-by-one in job retry counting ([13b2325](https://github.com/ffigoperdana/pluton/commit/13b232516443a910703c7da34d20b66e813ced71))
* docker build was not building arm64 build ([62b61dc](https://github.com/ffigoperdana/pluton/commit/62b61dc2cf9cb199ad64b1de38f43a53b01c8b56))
* don't require credentials input on re-install with data preserved on linux installation ([dee87c2](https://github.com/ffigoperdana/pluton/commit/dee87c24cb0d61ea7c60d3f3b993fd47e16d1cc8))
* download cleaning cron task ([6350866](https://github.com/ffigoperdana/pluton/commit/6350866a84dad88e46330c3ce7c14c98e7e5460c))
* duplicate advanced storage option fields. ([00cdbaf](https://github.com/ffigoperdana/pluton/commit/00cdbaf816a98db1df3ac906659b00d8e021cc79))
* enhance SidePanel full width style & responsiveness ([79bf889](https://github.com/ffigoperdana/pluton/commit/79bf889003d45c3d21703bb1366e8dd27689806b))
* fail a stuck backup instead of locking the job queue ([1ee6167](https://github.com/ffigoperdana/pluton/commit/1ee6167c45ee599865a45607c10257d750691f30))
* file owner name issue on linux in File Manager ([20a155e](https://github.com/ffigoperdana/pluton/commit/20a155ea79350615825c795691e6bd3109cfcb01))
* inaccessibility of windows keyring due to missing vcredist dependency. ([1b758f9](https://github.com/ffigoperdana/pluton/commit/1b758f9b2017ebc13e512b1126b9323f0c4bb015))
* incorrect cron schedule  for 12AM backup plans ([d10c022](https://github.com/ffigoperdana/pluton/commit/d10c02262cbf9d8eab07054695842227995d656b))
* incorrect version number in the ui. ([8aa8cea](https://github.com/ffigoperdana/pluton/commit/8aa8cea6bcdea29bab736f8cd8245b8fb2d22b7b))
* library build issue ([216db73](https://github.com/ffigoperdana/pluton/commit/216db73188baaa9de43275407eea808812d9a2b7))
* Minor Ui adjustments ([2645f16](https://github.com/ffigoperdana/pluton/commit/2645f16c17a388d893c256a367a23af986de0cd4))
* minor ui issue ([7cbe8dd](https://github.com/ffigoperdana/pluton/commit/7cbe8ddf9a3bf592a59038974a73c56c5dc03a1c))
* minor ui issues ([13da83a](https://github.com/ffigoperdana/pluton/commit/13da83a91c3e17d0fc4fe07567bbdc5a3ebdc9ff))
* minor ui issues ([8b6645b](https://github.com/ffigoperdana/pluton/commit/8b6645bd5d40ae927e824b09f01186f0c731088e))
* minor ui issues ([e47c602](https://github.com/ffigoperdana/pluton/commit/e47c602ed5f42f4a3ac0eb0ed7b333809186e354))
* minor ui issues. ([2f90765](https://github.com/ffigoperdana/pluton/commit/2f90765523938ff0f66b5d5a3e0bba4c5f0bc499))
* minor ui issues. ([59c1e92](https://github.com/ffigoperdana/pluton/commit/59c1e921cc84e545c9251d3a58ada13ce77107d0))
* missing content security policy ([bbb1f2d](https://github.com/ffigoperdana/pluton/commit/bbb1f2d61df7a23d359d6a077faf0ce68fc048dd))
* missing database migration. ([8596e10](https://github.com/ffigoperdana/pluton/commit/8596e10e8a8a45fe10928244aa92767f6c0a2c97))
* Missing device update input validation ([bb9b40a](https://github.com/ffigoperdana/pluton/commit/bb9b40a16849c4d91307d0dab7c827d816d65154))
* missing dry run error event processing ([a64ded5](https://github.com/ffigoperdana/pluton/commit/a64ded595be210fadd8815d328868fb84d90ee02))
* missing error messages on some input fields. ([78d8bb4](https://github.com/ffigoperdana/pluton/commit/78d8bb477733ad87cbae949691e02d66d0929c33))
* missing security headers ([6e5b153](https://github.com/ffigoperdana/pluton/commit/6e5b1535e8439961fc1231ad6d3129f5eaef99cf))
* missing warning in Plan Creation UI for local storage with no path selection. ([95d770e](https://github.com/ffigoperdana/pluton/commit/95d770efa9cca5ddbef6910e043dae0ca6426261))
* notification toasts being hidden by modal backdrop ([9ac2a61](https://github.com/ffigoperdana/pluton/commit/9ac2a61470e47bade9ad5ddda79e5809410278f2))
* plan description could not be updated ([87edc5a](https://github.com/ffigoperdana/pluton/commit/87edc5ad4cd704fb1916373a0cbbc0a3ba343434))
* possible memory leak issue ([f36deab](https://github.com/ffigoperdana/pluton/commit/f36deabe57633ffab7cb0978610476e60136819e))
* prevent duplicate instances on startup ([46b133b](https://github.com/ffigoperdana/pluton/commit/46b133bda733e81502f34af7aa846afe34205001))
* prevent encryption setting changes after plan creation ([67cffba](https://github.com/ffigoperdana/pluton/commit/67cffba561e965551c06a8aee9a09bc7cd24073f))
* remove confusing non-existent sync and rescue feature from the ui ([a1115e6](https://github.com/ffigoperdana/pluton/commit/a1115e622259265f88a269383f4746d4a051fe6c))
* resolve backup error overflow on backup status hover ([c0c410d](https://github.com/ffigoperdana/pluton/commit/c0c410dd46b7ca5f336c1e6b70044128cc70295b))
* resolve cloudflare R2 EU bucket storage connection issue ([2d44a10](https://github.com/ffigoperdana/pluton/commit/2d44a1080b3eb28a8892a113e2faa9daf16e5a4f))
* resolve Cloudflare R2 storage creation issue ([4598e0f](https://github.com/ffigoperdana/pluton/commit/4598e0f8eb8942d98dd719f2b6bffa014b2741c3))
* resolve incomplete restore process on windows build. ([df303eb](https://github.com/ffigoperdana/pluton/commit/df303ebd01ede4468cef5e903477e08d0097a601))
* resolve logs not appearing when log viewer is opened. ([75984f7](https://github.com/ffigoperdana/pluton/commit/75984f77dbbfdf4c507e0f74c7cb47b75baf79d6))
* resolve missing obfuscation on storage update ([4095c45](https://github.com/ffigoperdana/pluton/commit/4095c45e129ef02f1bbff5183ec4b7b0615f8197))
* resolve missing progress display in manual backup ([d80dbb0](https://github.com/ffigoperdana/pluton/commit/d80dbb05c1cf87042b35185e1f0fbfe1b74db9bb))
* resolve possible crashes caused by event failures ([d0905e2](https://github.com/ffigoperdana/pluton/commit/d0905e2871bfe2db1370104618cbdfb8956c836c))
* resolve replication frozen issue on stale lock ([5931b85](https://github.com/ffigoperdana/pluton/commit/5931b8579a15bf2970ef9f7033ba857985130173))
* resolve source & storage field resetting issue on plan creation screen ([8946878](https://github.com/ffigoperdana/pluton/commit/8946878da9b7581ed033f14c4a274bf7fa9142e7))
* resolves app crash on backup progress parsing ([962d11b](https://github.com/ffigoperdana/pluton/commit/962d11bf48fe49fe5a476e1d278677d93b344421))
* resolves auto logout issue ([a58f05c](https://github.com/ffigoperdana/pluton/commit/a58f05c9b70cd2e92b7aa18bad86d29fe5f4f13e))
* resolves blank screens issue when a docker instance is accessed with non-https url ([063a898](https://github.com/ffigoperdana/pluton/commit/063a8987e408be8596b55c08ed8071d46bc555fe))
* resolves blank screens issue when a docker instance is accessed with non-https url ([a395f2d](https://github.com/ffigoperdana/pluton/commit/a395f2d29e4e18fc4bdab27c640771cc54a1971f))
* resolves broken backup plans with disabled encryption ([342b97c](https://github.com/ffigoperdana/pluton/commit/342b97cbac8834d117fb6f548f678ebef30c3568))
* resolves broken build mechanism ([4b76616](https://github.com/ffigoperdana/pluton/commit/4b766169844913df1fc9d0e36e5e4a5e28dd8179))
* resolves broken device settings ([f05d704](https://github.com/ffigoperdana/pluton/commit/f05d704dcd8693eea2da1a8d594fb024e3c87961))
* resolves broken global restic and rclone settings. ([42d84c0](https://github.com/ffigoperdana/pluton/commit/42d84c0fe8379017ab5459ab363d0263ff463af4))
* resolves broken global tasks ([2519fff](https://github.com/ffigoperdana/pluton/commit/2519fffe3b1cbd67ad512754f10e79c20a5b73f2))
* resolves broken linux AppImage download link ([bfe90a1](https://github.com/ffigoperdana/pluton/commit/bfe90a14f7a656d27e69233c21bb4279f14a9dab))
* resolves broken local storage path for remote machines ([221e571](https://github.com/ffigoperdana/pluton/commit/221e571cb88fcd1e70f2d7c4ec57c94098cd31c9))
* resolves broken password-reset functionality ([22a57f1](https://github.com/ffigoperdana/pluton/commit/22a57f1f14c6c6d9ee98808f7d71826657c41c49))
* resolves broken proton drive connectivity for account with 2fa enabled. ([efff40a](https://github.com/ffigoperdana/pluton/commit/efff40a8c88f86c0eb54d2ce5fd304bbf334377e))
* resolves broken redirect on login page ([1ef076a](https://github.com/ffigoperdana/pluton/commit/1ef076a41d46ec00ddfe397e7ffc7b3c4399a7a0))
* resolves broken self-backup for local storage ([564c4a6](https://github.com/ffigoperdana/pluton/commit/564c4a63fd971f11f7b4ff0ba9fcaa0869368575))
* resolves broken smtp input fields ([b9c05ea](https://github.com/ffigoperdana/pluton/commit/b9c05ea4518478673a7f5d673086e1fb28011ab1))
* resolves broken storage update when there was no plan associated ([0b9417d](https://github.com/ffigoperdana/pluton/commit/0b9417d331c08266cccc02cff22a3ef3856aede8))
* resolves broken sync backups in pro ([977c8cf](https://github.com/ffigoperdana/pluton/commit/977c8cfe9c75a0d661e25600816cb8db6942ee39))
* resolves broken Wasabi integration due to invalid region endpoint ([317f3b8](https://github.com/ffigoperdana/pluton/commit/317f3b8ec58dae843fe0a8041b015049651561e8)), closes [#123](https://github.com/ffigoperdana/pluton/issues/123)
* resolves bug that prevents updating plan with x days interval ([88e1a90](https://github.com/ffigoperdana/pluton/commit/88e1a90059bbdccd8bd9e61856a861dc5cb5b732))
* resolves buggy interval labels in various places ([a9cd1af](https://github.com/ffigoperdana/pluton/commit/a9cd1af263402477bde881f877fd32c21cf02d5a))
* resolves disappearing progress bar issue when plan contains more than 90 backups ([7441e54](https://github.com/ffigoperdana/pluton/commit/7441e545017b9f7fe980a761585e8e8075f75199))
* resolves duplicate prune option ([8bbeaf7](https://github.com/ffigoperdana/pluton/commit/8bbeaf7442fb4ae90da54cf15e5aadb4efb610de))
* resolves duplicates in snapshot comparison viewer ([b744c77](https://github.com/ffigoperdana/pluton/commit/b744c77358dfe758df549aaa8150652cd5bc0fe7))
* resolves ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error when running behind reverse-proxy ([938b5ba](https://github.com/ffigoperdana/pluton/commit/938b5bab3e1aaec618d0ec99d072faf1aace7753))
* resolves failed backup issue even when restic succeeds ([f69ed18](https://github.com/ffigoperdana/pluton/commit/f69ed189d293719e739c11585a42d47a724b997b))
* resolves forever loading issue when sync now button was clicked ([6d5d3f6](https://github.com/ffigoperdana/pluton/commit/6d5d3f6feeff98c5f7d8d5294aca4042d9664f4e))
* resolves frontend rate-limit error due to frequent pending setup check ([6194d4e](https://github.com/ffigoperdana/pluton/commit/6194d4e2b5080936f669b79d5dd61aa184ec73eb))
* resolves inability to edit the sync source while creating sync plans ([4ab31e0](https://github.com/ffigoperdana/pluton/commit/4ab31e081ba32e09fa33d7be88845a9d85efbae5))
* resolves incorrect backup count display issue ([ff81a5a](https://github.com/ffigoperdana/pluton/commit/ff81a5aa658acf45a98b1a33157c89706c224cf2))
* resolves incorrect duration value in plan stats for pending backups ([f8b0f69](https://github.com/ffigoperdana/pluton/commit/f8b0f6903ab66cc8c84257a580a590cf42882393)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* resolves incorrect interval label on plans page ([9c2606a](https://github.com/ffigoperdana/pluton/commit/9c2606a6005c6f41254d20d89dcc9f017e84dd66))
* resolves incorrect password field types in Storage Auth settings ([d2ac938](https://github.com/ffigoperdana/pluton/commit/d2ac93802f873adc203dd63e72ece373ffd2b34d))
* resolves incorrect prune policy label issue ([4a6ee46](https://github.com/ffigoperdana/pluton/commit/4a6ee461a57cd7639c1a5e8b310dd1fdfdcb23cf))
* resolves incorrect serving of cached frontend on new release ([61fc5f8](https://github.com/ffigoperdana/pluton/commit/61fc5f81bdac4ce6a8b72af84787ae41c1e07e81))
* resolves incorrect sync source stats on failed syncs. ([d7b2155](https://github.com/ffigoperdana/pluton/commit/d7b2155c5d46ca1752b909e1508778085d192263))
* resolves incorrect timeout issue for user scripts ([bcc7054](https://github.com/ffigoperdana/pluton/commit/bcc70546e8511c75f04bf06b172b2fb3aa2dfce7)), closes [#45](https://github.com/ffigoperdana/pluton/issues/45)
* resolves insufficient memory issue . ([0c29177](https://github.com/ffigoperdana/pluton/commit/0c29177923f7f1bcf5e8f979803586279cf7f522))
* resolves integrity check cron issue ([f2a71c2](https://github.com/ffigoperdana/pluton/commit/f2a71c21d661822fe4684798a251485d0906851c))
* resolves issue that made validating email integration break the settings ([5319aac](https://github.com/ffigoperdana/pluton/commit/5319aacab29a62c54e9bb0e8a9fa40956bf87160))
* resolves JottaCloud connectivity issue ([644ded8](https://github.com/ffigoperdana/pluton/commit/644ded83a0bd7165075a5219b4ea02a88a0b3333))
* resolves Koofr storage connectivity issue ([9991568](https://github.com/ffigoperdana/pluton/commit/99915683097111de91a8cd16489ee9936c1158fa))
* resolves login form firing twice on submission ([41be0d0](https://github.com/ffigoperdana/pluton/commit/41be0d0fe0a1dcaad2029f36ad2950284968cd32))
* resolves long running backup freeze issue ([3705ded](https://github.com/ffigoperdana/pluton/commit/3705ded8c47145fd08b627798cb88d8938421257))
* resolves macOS build issue. ([2b5f9e6](https://github.com/ffigoperdana/pluton/commit/2b5f9e614eec04a373c74f9c5ef314e24944b1e8))
* resolves macos keychain issue on install ([1df22be](https://github.com/ffigoperdana/pluton/commit/1df22be37d83865c42b6f0a6aaf13413d225a764))
* resolves macOS restore/download issue ([6ba8083](https://github.com/ffigoperdana/pluton/commit/6ba808376d9f7c7da0903408621fd85154969162))
* resolves malicious command execution vulnerability ([2e0fb5f](https://github.com/ffigoperdana/pluton/commit/2e0fb5fe7e47a5fa623df9fd632fd5a90bfc4102))
* resolves minor UI issues ([5b9043d](https://github.com/ffigoperdana/pluton/commit/5b9043dfb10bdb7cdab24e14eaf3ba04e1768787))
* resolves minor UI issues ([28ae173](https://github.com/ffigoperdana/pluton/commit/28ae173a95e4970162c076b7eb780651316762e9))
* resolves missing app url on windows installer setup ([a38cd18](https://github.com/ffigoperdana/pluton/commit/a38cd182f869891778e0aef661565f5918932c0d))
* resolves missing drives in file manager on Windows 11 ([8a100de](https://github.com/ffigoperdana/pluton/commit/8a100de827d627b243baf2893a998b0440718fd7))
* resolves missing email error in plan notifications settings ([576459b](https://github.com/ffigoperdana/pluton/commit/576459bf49e9d36f504a859b8e3355cc615a3fdc))
* resolves missing empty storage warning on plan creation ([9a310fd](https://github.com/ffigoperdana/pluton/commit/9a310fde72d0e1f74aa2578b398273bab12dd944))
* resolves missing integrity error in plans page ([45e4407](https://github.com/ffigoperdana/pluton/commit/45e44078d6719322c3bfc0ae696e9c4cd6f35a67))
* resolves missing log for failed repo unlocks ([ecef6aa](https://github.com/ffigoperdana/pluton/commit/ecef6aa881dd227c351c7b26ce0693eecd12fc72))
* resolves missing sign_accept_encoding option in s3 storages. ([75f4363](https://github.com/ffigoperdana/pluton/commit/75f4363e273a6358c50341143fee396c0da206f0))
* resolves missing storage removal failure notice on plan removal ([fd5736c](https://github.com/ffigoperdana/pluton/commit/fd5736cecdccd633c170b7e3510278b914e598b7))
* resolves missing WebDav Server URL field ([1e231ec](https://github.com/ffigoperdana/pluton/commit/1e231ec713bcbeb2bcdb8c7242540dc46f990fe1))
* resolves multiple storage integration issues ([02dbe0d](https://github.com/ffigoperdana/pluton/commit/02dbe0dd0d2825f21fc93dcfd6b4871eec044507))
* resolves not respecting the remove data policy on plan removal ([3f49c42](https://github.com/ffigoperdana/pluton/commit/3f49c42713b303d3a2717450e23912cecd09cc11))
* resolves packet-size crash issue due to invalid formatting ([1da5538](https://github.com/ffigoperdana/pluton/commit/1da5538baab2999be81593b2171c369d69509288))
* resolves plans in db and cron schedule drifting issue ([88ff487](https://github.com/ffigoperdana/pluton/commit/88ff487d4503a8e8e19e8d3eeea60872496461d7)), closes [#69](https://github.com/ffigoperdana/pluton/issues/69)
* resolves post-backup freezing issue in some cases ([f970d00](https://github.com/ffigoperdana/pluton/commit/f970d00aeac78799d6937221443808f3df5a9457))
* resolves Proton Drive connectivity issue ([cd5ec6a](https://github.com/ffigoperdana/pluton/commit/cd5ec6a5e5853aad95886ace6e91f607615377c4))
* resolves rate limiting issue in the frontend ([efd1af0](https://github.com/ffigoperdana/pluton/commit/efd1af04affd3288646c3d17e6d3717c850ff1aa))
* resolves replication and restore failure for plans with local storages. ([52be0c1](https://github.com/ffigoperdana/pluton/commit/52be0c14bf23ff97bc42a7793ed61bd840640dc2))
* resolves sensitive data logging vulnerability ([30f5b54](https://github.com/ffigoperdana/pluton/commit/30f5b54b3a54e28ec364d079f04176af8eb4f0a8))
* resolves server installation issue ([15c10b9](https://github.com/ffigoperdana/pluton/commit/15c10b95fd59344ea1f60de83f24faf21c939be9)), closes [#37](https://github.com/ffigoperdana/pluton/issues/37)
* resolves SFTP & FTP port setting issue ([347638c](https://github.com/ffigoperdana/pluton/commit/347638ca9ddd1153bd94a85c103a37ef62a94af8)), closes [#118](https://github.com/ffigoperdana/pluton/issues/118)
* resolves stale app settings after validating SMTP ([aaf08f2](https://github.com/ffigoperdana/pluton/commit/aaf08f20579587672be5292b8cf813bbca8e021b))
* resolves storage auth options appearing twice while editing storage ([73e8d67](https://github.com/ffigoperdana/pluton/commit/73e8d67e7f47c4f45fe2d590ae9d6da6c5018e27))
* resolves stuck backup issue after previous backup cancellation ([4cd3217](https://github.com/ffigoperdana/pluton/commit/4cd3217a6642b7b8e54d580fd8a06762b17261a3))
* resolves stuck backup issues caused by failed dry run ([189356b](https://github.com/ffigoperdana/pluton/commit/189356b512e93fa53bd21394672cfa2dcda58894))
* resolves tag input fields not being applied ([d988e1a](https://github.com/ffigoperdana/pluton/commit/d988e1acdcc88d7c11a7cb94e83b87f5c62aed0b))
* resolves unnecessary logging ([e6806cb](https://github.com/ffigoperdana/pluton/commit/e6806cb03fc2d386b4ad5f546549c23384593973))
* resolves various mobile ui issues ([54b01ed](https://github.com/ffigoperdana/pluton/commit/54b01edd55af842764204bb0b14a414bc998f1dc))
* resolves various storage connectivity issue ([4eedb11](https://github.com/ffigoperdana/pluton/commit/4eedb11f79970b07d7191c280e47131a8bac9dc8))
* resolves various storage connectivity issues ([6232b9c](https://github.com/ffigoperdana/pluton/commit/6232b9c4ea76f3c41a61c164495fbbccc4482041))
* resolves window close issue on removing a storage ([d2fb005](https://github.com/ffigoperdana/pluton/commit/d2fb0056dc2ddaf6fca974f22c223a7b3a9ebfbe))
* resolves wrong duration & position of active backup in health bar ([0723a76](https://github.com/ffigoperdana/pluton/commit/0723a7692140c3b77a919f45106e4d939aec039a)), closes [#61](https://github.com/ffigoperdana/pluton/issues/61)
* Restore Wizard ui issues. ([791cb2d](https://github.com/ffigoperdana/pluton/commit/791cb2d07837b19987a277340ba51736bb8acdae))
* show missing concurrency limit message on backup now trigger ([5ecbab1](https://github.com/ffigoperdana/pluton/commit/5ecbab1479185ca044156e3ae6b7693a143de0ef))
* Small UI Issues ([672be6d](https://github.com/ffigoperdana/pluton/commit/672be6d8cf2c608697bf011cd7ef9717af4927ab))
* stop rclone leaking after a cancelled backup ([3ea4b59](https://github.com/ffigoperdana/pluton/commit/3ea4b59cb3d9bcb58b9a2b6740a00e6f4d7f7975))
* styling issues ([124f5fc](https://github.com/ffigoperdana/pluton/commit/124f5fc8dc4ed19c8d5f894c0c7847fdef597e9e))
* styling issues. ([94e4196](https://github.com/ffigoperdana/pluton/commit/94e4196fbd6733817c26e3d9c5fec4134425f104))
* UI issues ([9d66d09](https://github.com/ffigoperdana/pluton/commit/9d66d09e5ddb0d28ecae651d73e4b74ded70401d))
* unstyled email notifications in desktop installations. ([cc4a807](https://github.com/ffigoperdana/pluton/commit/cc4a807c68e736f59816901c1bd832f58d658787))
* unstyled notification email issue. ([a28017c](https://github.com/ffigoperdana/pluton/commit/a28017cbdaa577bbd411283ee24a44e3d9b7f1a6))
* update status styles to include inProgress state in Plans list ([e3c0bc4](https://github.com/ffigoperdana/pluton/commit/e3c0bc4c6fbde94a35634bbbeca4ac6bc8fa683f))
* update terminology from "Snapshots" to "Backups" in Plan settings for clarity ([3dab5fa](https://github.com/ffigoperdana/pluton/commit/3dab5fa0a492c453aa79fc710770ed72ad7893ee))
* update UI elements and improve layout for Plan Creation. ([40ea0b0](https://github.com/ffigoperdana/pluton/commit/40ea0b003acc86592fbb10cf7cfa5d4c6dd26fa3))
* various security issues. ([9d96362](https://github.com/ffigoperdana/pluton/commit/9d96362653a7249b0d45093512ae7f8a77764b92))
* various storage integration issues ([044a0d0](https://github.com/ffigoperdana/pluton/commit/044a0d0074967f515fc628af3b875acd42a1c1e6))
* viewing long running backup locks users with rate limit. ([7497df1](https://github.com/ffigoperdana/pluton/commit/7497df19aeee6d8ef2710bb71e4b8575c6b6668d))


### Dependencies

* bump rclone ([1123d35](https://github.com/ffigoperdana/pluton/commit/1123d3549601ddbc4c8eb74a3616f437d174d435))
* bump rclone to v1.75.1 ([f65f78e](https://github.com/ffigoperdana/pluton/commit/f65f78efe19eeb06a4848cffce5eec74e81481b8))
* bump rclone version ([895c1c9](https://github.com/ffigoperdana/pluton/commit/895c1c99ea055c79f78d2440e629e014046b3b97))
* bump rclone version to 1.74.1 ([37cfccf](https://github.com/ffigoperdana/pluton/commit/37cfccf20d6c19e6df9f4ae88d2ba105040a8124))
* bump restic and rclone versions ([3fc8cc7](https://github.com/ffigoperdana/pluton/commit/3fc8cc7be25e796659e2c08a8a4ba7119f5d3fe3))
* rclone version bump ([f947d6e](https://github.com/ffigoperdana/pluton/commit/f947d6e529c2986c3ab78049f86d9cca513a95ac))
* rclone version bump ([2dd3598](https://github.com/ffigoperdana/pluton/commit/2dd3598c98d1a417d57e6757f360f13c6c68d3b7))


### Miscellaneous Chores

* release 0.13.0 ([d8b2379](https://github.com/ffigoperdana/pluton/commit/d8b237923f1410816b539aeabab4432935ca66da))
* release 0.14.0 ([7bb3b62](https://github.com/ffigoperdana/pluton/commit/7bb3b6212865fb4ef98f99c3f3347ba8ae8e5bd5))
* release 0.17.0 ([b34a273](https://github.com/ffigoperdana/pluton/commit/b34a27347299216d68a7173e7f43c94eac4ed6be))


### Code Refactoring

* frontend library css export. ([9cf2dd4](https://github.com/ffigoperdana/pluton/commit/9cf2dd42c997062c571e5c19a0cbcaa78058a993))
* http polling agent communication instead of mqtt ([f3f7f4e](https://github.com/ffigoperdana/pluton/commit/f3f7f4e1c9636cfa69eb28bb9b3107468d144058))
* make linux installations run as a non-root pluton user ([42ad7a5](https://github.com/ffigoperdana/pluton/commit/42ad7a51146358f967b051d6b3b45c69cb7a568a))
* migrate from keychain usage for desktop installations ([fb1da3b](https://github.com/ffigoperdana/pluton/commit/fb1da3bfaaab24e87393a13e0f9dffa09dde4f08))
* remote storage selection ui in storage creation ui. ([a123951](https://github.com/ffigoperdana/pluton/commit/a1239518f1120c53017179670d5bd127f878f219))
* request singing method of agent/server communication ([e7ed295](https://github.com/ffigoperdana/pluton/commit/e7ed29546d793261bb91fc4c3582ec45f88953dd))
* snapshot file change count to only count files and not directories ([ea6e970](https://github.com/ffigoperdana/pluton/commit/ea6e97060dc81a0310897e59cb705a46209c7b07))


### Build System

* bump jsign version ([8318bf7](https://github.com/ffigoperdana/pluton/commit/8318bf75019831f592f79df3928993ac65d27680))
* fix issue that caused the rclone archive extraction to fail. ([fac65e4](https://github.com/ffigoperdana/pluton/commit/fac65e476d6e9abe0a9254bcf8372d76b8cca751))
* fix silent download failure ([8fec462](https://github.com/ffigoperdana/pluton/commit/8fec462fffbd0783837f079aab2b43ee0a1cb059))
* throw error on dangling restic/rclone downloads ([c1b7511](https://github.com/ffigoperdana/pluton/commit/c1b7511f5f2151305aed317c25a39eb0467f5546))

## [0.20.0](https://github.com/plutonhq/pluton/compare/pluton-v0.19.0...pluton-v0.20.0) (2026-09-09)


### Features

* add the ability to browse storage files ([39314e9](https://github.com/plutonhq/pluton/commit/39314e948a5539d8794d79f689edbfe0d509ec43))


### Bug Fixes

* resolves broken Wasabi integration due to invalid region endpoint ([317f3b8](https://github.com/plutonhq/pluton/commit/317f3b8ec58dae843fe0a8041b015049651561e8)), closes [#123](https://github.com/plutonhq/pluton/issues/123)
* resolves missing storage removal failure notice on plan removal ([fd5736c](https://github.com/plutonhq/pluton/commit/fd5736cecdccd633c170b7e3510278b914e598b7))
* resolves tag input fields not being applied ([d988e1a](https://github.com/plutonhq/pluton/commit/d988e1acdcc88d7c11a7cb94e83b87f5c62aed0b))


### Dependencies

* bump rclone to v1.75.1 ([f65f78e](https://github.com/plutonhq/pluton/commit/f65f78efe19eeb06a4848cffce5eec74e81481b8))

## [0.19.0](https://github.com/plutonhq/pluton/compare/pluton-v0.18.3...pluton-v0.19.0) (2026-08-30)


### Features

* add better storage error handling ([7af1f7e](https://github.com/plutonhq/pluton/commit/7af1f7e9cd625527e4ede314994c7ab360c77b7a))
* add pre-backup free-space check on the destination ([e8d9baa](https://github.com/plutonhq/pluton/commit/e8d9baad7721c23900c8374b353193672382d263))
* add pre-restore free-space check on the destination ([83aaea4](https://github.com/plutonhq/pluton/commit/83aaea46fb9b835b4cab0a814a524a6fee8cdfaa))


### Bug Fixes

* clear interrupted backups and restores on startup ([4eebc84](https://github.com/plutonhq/pluton/commit/4eebc84d80b421158c0036e787b11de35920e67e))
* correct off-by-one in job retry counting ([13b2325](https://github.com/plutonhq/pluton/commit/13b232516443a910703c7da34d20b66e813ced71))
* fail a stuck backup instead of locking the job queue ([1ee6167](https://github.com/plutonhq/pluton/commit/1ee6167c45ee599865a45607c10257d750691f30))
* prevent duplicate instances on startup ([46b133b](https://github.com/plutonhq/pluton/commit/46b133bda733e81502f34af7aa846afe34205001))
* resolve possible crashes caused by event failures ([d0905e2](https://github.com/plutonhq/pluton/commit/d0905e2871bfe2db1370104618cbdfb8956c836c))
* resolves login form firing twice on submission ([41be0d0](https://github.com/plutonhq/pluton/commit/41be0d0fe0a1dcaad2029f36ad2950284968cd32))
* resolves replication and restore failure for plans with local storages. ([52be0c1](https://github.com/plutonhq/pluton/commit/52be0c14bf23ff97bc42a7793ed61bd840640dc2))
* stop rclone leaking after a cancelled backup ([3ea4b59](https://github.com/plutonhq/pluton/commit/3ea4b59cb3d9bcb58b9a2b6740a00e6f4d7f7975))

## [0.18.3](https://github.com/plutonhq/pluton/compare/pluton-v0.18.2...pluton-v0.18.3) (2026-08-09)


### Bug Fixes

* resolve missing obfuscation on storage update ([4095c45](https://github.com/plutonhq/pluton/commit/4095c45e129ef02f1bbff5183ec4b7b0615f8197))
* resolves broken storage update when there was no plan associated ([0b9417d](https://github.com/plutonhq/pluton/commit/0b9417d331c08266cccc02cff22a3ef3856aede8))
* resolves multiple storage integration issues ([02dbe0d](https://github.com/plutonhq/pluton/commit/02dbe0dd0d2825f21fc93dcfd6b4871eec044507))
* resolves SFTP & FTP port setting issue ([347638c](https://github.com/plutonhq/pluton/commit/347638ca9ddd1153bd94a85c103a37ef62a94af8)), closes [#118](https://github.com/plutonhq/pluton/issues/118)

## [0.18.2](https://github.com/plutonhq/pluton/compare/pluton-v0.18.1...pluton-v0.18.2) (2026-07-31)


### Bug Fixes

* resolves broken self-backup for local storage ([564c4a6](https://github.com/plutonhq/pluton/commit/564c4a63fd971f11f7b4ff0ba9fcaa0869368575))

## [0.18.1](https://github.com/plutonhq/pluton/compare/pluton-v0.18.0...pluton-v0.18.1) (2026-07-28)


### Bug Fixes

* resolves ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error when running behind reverse-proxy ([938b5ba](https://github.com/plutonhq/pluton/commit/938b5bab3e1aaec618d0ec99d072faf1aace7753))
* resolves failed backup issue even when restic succeeds ([f69ed18](https://github.com/plutonhq/pluton/commit/f69ed189d293719e739c11585a42d47a724b997b))
* resolves missing email error in plan notifications settings ([576459b](https://github.com/plutonhq/pluton/commit/576459bf49e9d36f504a859b8e3355cc615a3fdc))
* resolves post-backup freezing issue in some cases ([f970d00](https://github.com/plutonhq/pluton/commit/f970d00aeac78799d6937221443808f3df5a9457))

## [0.18.0](https://github.com/plutonhq/pluton/compare/pluton-v0.17.1...pluton-v0.18.0) (2026-07-17)


### Features

* adds the ability to backup & restore pluton itself ([9eb13f4](https://github.com/plutonhq/pluton/commit/9eb13f49b1201bed80c6da38c4801981790c85d0))


### Bug Fixes

* resolves issue that made validating email integration break the settings ([5319aac](https://github.com/plutonhq/pluton/commit/5319aacab29a62c54e9bb0e8a9fa40956bf87160))


### Dependencies

* bump restic and rclone versions ([3fc8cc7](https://github.com/plutonhq/pluton/commit/3fc8cc7be25e796659e2c08a8a4ba7119f5d3fe3))

## [0.17.1](https://github.com/plutonhq/pluton/compare/pluton-v0.17.0...pluton-v0.17.1) (2026-07-05)


### Bug Fixes

* resolve Cloudflare R2 storage creation issue ([4598e0f](https://github.com/plutonhq/pluton/commit/4598e0f8eb8942d98dd719f2b6bffa014b2741c3))

## [0.17.0](https://github.com/plutonhq/pluton/compare/pluton-v0.16.6...pluton-v0.17.0) (2026-06-15)


### Bug Fixes

* resolve cloudflare R2 EU bucket storage connection issue ([2d44a10](https://github.com/plutonhq/pluton/commit/2d44a1080b3eb28a8892a113e2faa9daf16e5a4f))
* resolves duplicates in snapshot comparison viewer ([b744c77](https://github.com/plutonhq/pluton/commit/b744c77358dfe758df549aaa8150652cd5bc0fe7))
* resolves incorrect interval label on plans page ([9c2606a](https://github.com/plutonhq/pluton/commit/9c2606a6005c6f41254d20d89dcc9f017e84dd66))


### Miscellaneous Chores

* release 0.17.0 ([b34a273](https://github.com/plutonhq/pluton/commit/b34a27347299216d68a7173e7f43c94eac4ed6be))


### Code Refactoring

* snapshot file change count to only count files and not directories ([ea6e970](https://github.com/plutonhq/pluton/commit/ea6e97060dc81a0310897e59cb705a46209c7b07))

## [0.16.6](https://github.com/plutonhq/pluton/compare/pluton-v0.16.5...pluton-v0.16.6) (2026-06-04)


### Bug Fixes

* resolves integrity check cron issue ([f2a71c2](https://github.com/plutonhq/pluton/commit/f2a71c21d661822fe4684798a251485d0906851c))

## [0.16.5](https://github.com/plutonhq/pluton/compare/pluton-v0.16.4...pluton-v0.16.5) (2026-05-29)


### Build System

* fix issue that caused the rclone archive extraction to fail. ([fac65e4](https://github.com/plutonhq/pluton/commit/fac65e476d6e9abe0a9254bcf8372d76b8cca751))
* fix silent download failure ([8fec462](https://github.com/plutonhq/pluton/commit/8fec462fffbd0783837f079aab2b43ee0a1cb059))
* throw error on dangling restic/rclone downloads ([c1b7511](https://github.com/plutonhq/pluton/commit/c1b7511f5f2151305aed317c25a39eb0467f5546))

## [0.16.4](https://github.com/plutonhq/pluton/compare/pluton-v0.16.3...pluton-v0.16.4) (2026-05-29)


### Bug Fixes

* resolves broken build mechanism ([4b76616](https://github.com/plutonhq/pluton/commit/4b766169844913df1fc9d0e36e5e4a5e28dd8179))

## [0.16.3](https://github.com/plutonhq/pluton/compare/pluton-v0.16.2...pluton-v0.16.3) (2026-05-29)


### Bug Fixes

* resolves bug that prevents updating plan with x days interval ([88e1a90](https://github.com/plutonhq/pluton/commit/88e1a90059bbdccd8bd9e61856a861dc5cb5b732))
* resolves minor UI issues ([5b9043d](https://github.com/plutonhq/pluton/commit/5b9043dfb10bdb7cdab24e14eaf3ba04e1768787))

## [0.16.2](https://github.com/plutonhq/pluton/compare/pluton-v0.16.1...pluton-v0.16.2) (2026-05-27)


### Bug Fixes

* resolves long running backup freeze issue ([3705ded](https://github.com/plutonhq/pluton/commit/3705ded8c47145fd08b627798cb88d8938421257))
* update status styles to include inProgress state in Plans list ([e3c0bc4](https://github.com/plutonhq/pluton/commit/e3c0bc4c6fbde94a35634bbbeca4ac6bc8fa683f))

## [0.16.1](https://github.com/plutonhq/pluton/compare/pluton-v0.16.0...pluton-v0.16.1) (2026-05-12)


### Bug Fixes

* minor ui issues ([13da83a](https://github.com/plutonhq/pluton/commit/13da83a91c3e17d0fc4fe07567bbdc5a3ebdc9ff))
* resolves disappearing progress bar issue when plan contains more than 90 backups ([7441e54](https://github.com/plutonhq/pluton/commit/7441e545017b9f7fe980a761585e8e8075f75199))
* resolves packet-size crash issue due to invalid formatting ([1da5538](https://github.com/plutonhq/pluton/commit/1da5538baab2999be81593b2171c369d69509288))

## [0.16.0](https://github.com/plutonhq/pluton/compare/pluton-v0.15.2...pluton-v0.16.0) (2026-05-11)


### Features

* adds file stats trend graph ([a729d58](https://github.com/plutonhq/pluton/commit/a729d58847f18e195c057ad72172074885b67a21))
* adds the ability to filter plans & persist sorting ([edb8769](https://github.com/plutonhq/pluton/commit/edb87694df71fabca6a99b4ebda95f71b4d7b856))
* adds the ability to repair repo issues from ui for some cases ([8fa84e5](https://github.com/plutonhq/pluton/commit/8fa84e51b96b5c69729c4a5ec2cacb0993ce3d71))
* adds the ability to skip first backup run on plan creation ([b588885](https://github.com/plutonhq/pluton/commit/b58888527facc1b7f8996c92cdb7f2f0f5d34465))


### Bug Fixes

* minor ui issue ([7cbe8dd](https://github.com/plutonhq/pluton/commit/7cbe8ddf9a3bf592a59038974a73c56c5dc03a1c))


### Dependencies

* bump rclone version to 1.74.1 ([37cfccf](https://github.com/plutonhq/pluton/commit/37cfccf20d6c19e6df9f4ae88d2ba105040a8124))

## [0.15.2](https://github.com/plutonhq/pluton/compare/pluton-v0.15.1...pluton-v0.15.2) (2026-05-06)


### Bug Fixes

* resolve backup error overflow on backup status hover ([c0c410d](https://github.com/plutonhq/pluton/commit/c0c410dd46b7ca5f336c1e6b70044128cc70295b))
* resolves stuck backup issue after previous backup cancellation ([4cd3217](https://github.com/plutonhq/pluton/commit/4cd3217a6642b7b8e54d580fd8a06762b17261a3))


### Dependencies

* bump rclone version ([895c1c9](https://github.com/plutonhq/pluton/commit/895c1c99ea055c79f78d2440e629e014046b3b97))

## [0.15.1](https://github.com/plutonhq/pluton/compare/pluton-v0.15.0...pluton-v0.15.1) (2026-05-04)


### Bug Fixes

* docker build was not building arm64 build ([62b61dc](https://github.com/plutonhq/pluton/commit/62b61dc2cf9cb199ad64b1de38f43a53b01c8b56))

## [0.15.0](https://github.com/plutonhq/pluton/compare/pluton-v0.14.1...pluton-v0.15.0) (2026-05-01)


### Features

* add dry run progress tracking ([e9008b1](https://github.com/plutonhq/pluton/commit/e9008b1aadecbfb26f492bc41bc7391b81a62da4))


### Bug Fixes

* backup cancel action sometimes in some cases ([113aefd](https://github.com/plutonhq/pluton/commit/113aefde9593edbc0a23e12c6b8c781cb95db210))
* don't require credentials input on re-install with data preserved on linux installation ([dee87c2](https://github.com/plutonhq/pluton/commit/dee87c24cb0d61ea7c60d3f3b993fd47e16d1cc8))
* file owner name issue on linux in File Manager ([20a155e](https://github.com/plutonhq/pluton/commit/20a155ea79350615825c795691e6bd3109cfcb01))
* missing dry run error event processing ([a64ded5](https://github.com/plutonhq/pluton/commit/a64ded595be210fadd8815d328868fb84d90ee02))
* possible memory leak issue ([f36deab](https://github.com/plutonhq/pluton/commit/f36deabe57633ffab7cb0978610476e60136819e))
* resolve source & storage field resetting issue on plan creation screen ([8946878](https://github.com/plutonhq/pluton/commit/8946878da9b7581ed033f14c4a274bf7fa9142e7))
* resolves broken device settings ([f05d704](https://github.com/plutonhq/pluton/commit/f05d704dcd8693eea2da1a8d594fb024e3c87961))
* resolves missing integrity error in plans page ([45e4407](https://github.com/plutonhq/pluton/commit/45e44078d6719322c3bfc0ae696e9c4cd6f35a67))


### Code Refactoring

* make linux installations run as a non-root pluton user ([42ad7a5](https://github.com/plutonhq/pluton/commit/42ad7a51146358f967b051d6b3b45c69cb7a568a))

## [0.14.1](https://github.com/plutonhq/pluton/compare/pluton-v0.14.0...pluton-v0.14.1) (2026-04-24)


### Bug Fixes

* incorrect cron schedule  for 12AM backup plans ([d10c022](https://github.com/plutonhq/pluton/commit/d10c02262cbf9d8eab07054695842227995d656b))
* prevent encryption setting changes after plan creation ([67cffba](https://github.com/plutonhq/pluton/commit/67cffba561e965551c06a8aee9a09bc7cd24073f))
* resolve replication frozen issue on stale lock ([5931b85](https://github.com/plutonhq/pluton/commit/5931b8579a15bf2970ef9f7033ba857985130173))
* resolves broken backup plans with disabled encryption ([342b97c](https://github.com/plutonhq/pluton/commit/342b97cbac8834d117fb6f548f678ebef30c3568))
* show missing concurrency limit message on backup now trigger ([5ecbab1](https://github.com/plutonhq/pluton/commit/5ecbab1479185ca044156e3ae6b7693a143de0ef))


### Dependencies

* bump rclone ([1123d35](https://github.com/plutonhq/pluton/commit/1123d3549601ddbc4c8eb74a3616f437d174d435))

## [0.14.0](https://github.com/plutonhq/pluton/compare/pluton-v0.13.1...pluton-v0.14.0) (2026-04-21)


### Miscellaneous Chores

* release 0.14.0 ([7bb3b62](https://github.com/plutonhq/pluton/commit/7bb3b6212865fb4ef98f99c3f3347ba8ae8e5bd5))


### Code Refactoring

* migrate from keychain usage for desktop installations ([fb1da3b](https://github.com/plutonhq/pluton/commit/fb1da3bfaaab24e87393a13e0f9dffa09dde4f08))

## [0.13.1](https://github.com/plutonhq/pluton/compare/pluton-v0.13.0...pluton-v0.13.1) (2026-04-18)


### Bug Fixes

* resolves plans in db and cron schedule drifting issue ([88ff487](https://github.com/plutonhq/pluton/commit/88ff487d4503a8e8e19e8d3eeea60872496461d7)), closes [#69](https://github.com/plutonhq/pluton/issues/69)
* resolves wrong duration & position of active backup in health bar ([0723a76](https://github.com/plutonhq/pluton/commit/0723a7692140c3b77a919f45106e4d939aec039a)), closes [#61](https://github.com/plutonhq/pluton/issues/61)

## [0.13.0](https://github.com/plutonhq/pluton/compare/pluton-v0.12.0...pluton-v0.13.0) (2026-04-17)


### Features

* adds the ability to run backups every x minutes ([fe69eed](https://github.com/plutonhq/pluton/commit/fe69eed5bb4e1014138c875b20a3335c367afed8))


### Bug Fixes

* minor ui issues ([8b6645b](https://github.com/plutonhq/pluton/commit/8b6645bd5d40ae927e824b09f01186f0c731088e))
* resolves broken global tasks ([2519fff](https://github.com/plutonhq/pluton/commit/2519fffe3b1cbd67ad512754f10e79c20a5b73f2))
* resolves broken password-reset functionality ([22a57f1](https://github.com/plutonhq/pluton/commit/22a57f1f14c6c6d9ee98808f7d71826657c41c49))
* resolves buggy interval labels in various places ([a9cd1af](https://github.com/plutonhq/pluton/commit/a9cd1af263402477bde881f877fd32c21cf02d5a))
* resolves duplicate prune option ([8bbeaf7](https://github.com/plutonhq/pluton/commit/8bbeaf7442fb4ae90da54cf15e5aadb4efb610de))
* resolves inability to edit the sync source while creating sync plans ([4ab31e0](https://github.com/plutonhq/pluton/commit/4ab31e081ba32e09fa33d7be88845a9d85efbae5))
* resolves incorrect backup count display issue ([ff81a5a](https://github.com/plutonhq/pluton/commit/ff81a5aa658acf45a98b1a33157c89706c224cf2))
* resolves incorrect duration value in plan stats for pending backups ([f8b0f69](https://github.com/plutonhq/pluton/commit/f8b0f6903ab66cc8c84257a580a590cf42882393)), closes [#61](https://github.com/plutonhq/pluton/issues/61)
* resolves incorrect sync source stats on failed syncs. ([d7b2155](https://github.com/plutonhq/pluton/commit/d7b2155c5d46ca1752b909e1508778085d192263))
* resolves missing app url on windows installer setup ([a38cd18](https://github.com/plutonhq/pluton/commit/a38cd182f869891778e0aef661565f5918932c0d))
* resolves not respecting the remove data policy on plan removal ([3f49c42](https://github.com/plutonhq/pluton/commit/3f49c42713b303d3a2717450e23912cecd09cc11))
* resolves various mobile ui issues ([54b01ed](https://github.com/plutonhq/pluton/commit/54b01edd55af842764204bb0b14a414bc998f1dc))


### Miscellaneous Chores

* release 0.13.0 ([d8b2379](https://github.com/plutonhq/pluton/commit/d8b237923f1410816b539aeabab4432935ca66da))

## [0.12.0](https://github.com/plutonhq/pluton/compare/pluton-v0.11.0...pluton-v0.12.0) (2026-04-11)


### Features

* enhance pruning mechanism. Thanks [@akleber](https://github.com/akleber) ([663d101](https://github.com/plutonhq/pluton/commit/663d10172c0977f8ed44a45f6410b868dc9e0cb5)), closes [#53](https://github.com/plutonhq/pluton/issues/53)


### Bug Fixes

* resolves missing log for failed repo unlocks ([ecef6aa](https://github.com/plutonhq/pluton/commit/ecef6aa881dd227c351c7b26ce0693eecd12fc72))
* resolves stuck backup issues caused by failed dry run ([189356b](https://github.com/plutonhq/pluton/commit/189356b512e93fa53bd21394672cfa2dcda58894))

## [0.11.0](https://github.com/plutonhq/pluton/compare/pluton-v0.10.0...pluton-v0.11.0) (2026-04-09)


### Features

* adds the ability to browse snapshot files ([d8313af](https://github.com/plutonhq/pluton/commit/d8313af6f2debd8100826348dc2688ef63f35b4c))


### Bug Fixes

* resolves broken proton drive connectivity for account with 2fa enabled. ([efff40a](https://github.com/plutonhq/pluton/commit/efff40a8c88f86c0eb54d2ce5fd304bbf334377e))
* resolves broken sync backups in pro ([977c8cf](https://github.com/plutonhq/pluton/commit/977c8cfe9c75a0d661e25600816cb8db6942ee39))
* resolves forever loading issue when sync now button was clicked ([6d5d3f6](https://github.com/plutonhq/pluton/commit/6d5d3f6feeff98c5f7d8d5294aca4042d9664f4e))
* resolves unnecessary logging ([e6806cb](https://github.com/plutonhq/pluton/commit/e6806cb03fc2d386b4ad5f546549c23384593973))

## [0.10.0](https://github.com/plutonhq/pluton/compare/pluton-v0.9.0...pluton-v0.10.0) (2026-04-06)


### Features

* adds the ability to get push notifications on backup events via ntfy ([27d81d2](https://github.com/plutonhq/pluton/commit/27d81d2cc9156ea2c74e88af3b880cf4e5aad037))


### Bug Fixes

* resolves incorrect timeout issue for user scripts ([bcc7054](https://github.com/plutonhq/pluton/commit/bcc70546e8511c75f04bf06b172b2fb3aa2dfce7)), closes [#45](https://github.com/plutonhq/pluton/issues/45)
* resolves missing sign_accept_encoding option in s3 storages. ([75f4363](https://github.com/plutonhq/pluton/commit/75f4363e273a6358c50341143fee396c0da206f0))
* resolves Proton Drive connectivity issue ([cd5ec6a](https://github.com/plutonhq/pluton/commit/cd5ec6a5e5853aad95886ace6e91f607615377c4))
* resolves storage auth options appearing twice while editing storage ([73e8d67](https://github.com/plutonhq/pluton/commit/73e8d67e7f47c4f45fe2d590ae9d6da6c5018e27))
* resolves various storage connectivity issues ([6232b9c](https://github.com/plutonhq/pluton/commit/6232b9c4ea76f3c41a61c164495fbbccc4482041))

## [0.9.0](https://github.com/plutonhq/pluton/compare/pluton-v0.8.0...pluton-v0.9.0) (2026-04-05)


### Features

* adds discord and slack notification methods ([bdbf85d](https://github.com/plutonhq/pluton/commit/bdbf85dbb4798053df01d6702f416e05758ecef9))
* adds the ability to create S3 Compatible storage ([7e93171](https://github.com/plutonhq/pluton/commit/7e93171fb5b0bb6fb860305ca7437a1011edb28c))


### Bug Fixes

* Minor Ui adjustments ([2645f16](https://github.com/plutonhq/pluton/commit/2645f16c17a388d893c256a367a23af986de0cd4))
* resolves broken linux AppImage download link ([bfe90a1](https://github.com/plutonhq/pluton/commit/bfe90a14f7a656d27e69233c21bb4279f14a9dab))
* resolves incorrect prune policy label issue ([4a6ee46](https://github.com/plutonhq/pluton/commit/4a6ee461a57cd7639c1a5e8b310dd1fdfdcb23cf))
* resolves JottaCloud connectivity issue ([644ded8](https://github.com/plutonhq/pluton/commit/644ded83a0bd7165075a5219b4ea02a88a0b3333))
* resolves missing drives in file manager on Windows 11 ([8a100de](https://github.com/plutonhq/pluton/commit/8a100de827d627b243baf2893a998b0440718fd7))
* resolves stale app settings after validating SMTP ([aaf08f2](https://github.com/plutonhq/pluton/commit/aaf08f20579587672be5292b8cf813bbca8e021b))

## [0.8.0](https://github.com/plutonhq/pluton/compare/pluton-v0.7.4...pluton-v0.8.0) (2026-04-03)


### Features

* adds the ability to connect various drives directly without external rclone ([253c659](https://github.com/plutonhq/pluton/commit/253c659af549048f229834dbfdeb4bddbd565ed9))


### Bug Fixes

* resolves Koofr storage connectivity issue ([9991568](https://github.com/plutonhq/pluton/commit/99915683097111de91a8cd16489ee9936c1158fa))
* resolves server installation issue ([15c10b9](https://github.com/plutonhq/pluton/commit/15c10b95fd59344ea1f60de83f24faf21c939be9)), closes [#37](https://github.com/plutonhq/pluton/issues/37)

## [0.7.4](https://github.com/plutonhq/pluton/compare/pluton-v0.7.3...pluton-v0.7.4) (2026-04-02)


### Bug Fixes

* resolves various storage connectivity issue ([4eedb11](https://github.com/plutonhq/pluton/commit/4eedb11f79970b07d7191c280e47131a8bac9dc8))
* resolves window close issue on removing a storage ([d2fb005](https://github.com/plutonhq/pluton/commit/d2fb0056dc2ddaf6fca974f22c223a7b3a9ebfbe))

## [0.7.3](https://github.com/plutonhq/pluton/compare/pluton-v0.7.2...pluton-v0.7.3) (2026-04-01)


### Bug Fixes

* resolves blank screens issue when a docker instance is accessed with non-https url ([063a898](https://github.com/plutonhq/pluton/commit/063a8987e408be8596b55c08ed8071d46bc555fe))

## [0.7.2](https://github.com/plutonhq/pluton/compare/pluton-v0.7.1...pluton-v0.7.2) (2026-04-01)


### Bug Fixes

* resolves incorrect password field types in Storage Auth settings ([d2ac938](https://github.com/plutonhq/pluton/commit/d2ac93802f873adc203dd63e72ece373ffd2b34d))
* resolves missing WebDav Server URL field ([1e231ec](https://github.com/plutonhq/pluton/commit/1e231ec713bcbeb2bcdb8c7242540dc46f990fe1))

## [0.7.1](https://github.com/plutonhq/pluton/compare/pluton-v0.7.0...pluton-v0.7.1) (2026-04-01)


### Bug Fixes

* resolves blank screens issue when a docker instance is accessed with non-https url ([a395f2d](https://github.com/plutonhq/pluton/commit/a395f2d29e4e18fc4bdab27c640771cc54a1971f))
* various storage integration issues ([044a0d0](https://github.com/plutonhq/pluton/commit/044a0d0074967f515fc628af3b875acd42a1c1e6))


### Dependencies

* rclone version bump ([f947d6e](https://github.com/plutonhq/pluton/commit/f947d6e529c2986c3ab78049f86d9cca513a95ac))

## [0.7.0](https://github.com/plutonhq/pluton/compare/pluton-v0.6.0...pluton-v0.7.0) (2026-03-31)


### Features

* adds the ability to check Backup Integrity ([165999b](https://github.com/plutonhq/pluton/commit/165999b1bd3f840ae91aa09c9e43e967148111d2))
* adds Two Factor Authentication ([ef9aaf6](https://github.com/plutonhq/pluton/commit/ef9aaf6f643933d9778c0d3cdcc82c7627077f88))
* adds version update notice in footer ([6c0b5ad](https://github.com/plutonhq/pluton/commit/6c0b5ad6cbead2dc40186f35760da4bfb1d521e0))


### Bug Fixes

* library build issue ([216db73](https://github.com/plutonhq/pluton/commit/216db73188baaa9de43275407eea808812d9a2b7))
* remove confusing non-existent sync and rescue feature from the ui ([a1115e6](https://github.com/plutonhq/pluton/commit/a1115e622259265f88a269383f4746d4a051fe6c))

## [0.6.0](https://github.com/plutonhq/pluton/compare/pluton-v0.5.4...pluton-v0.6.0) (2026-03-15)


### Features

* add backup replication feature ([95fe103](https://github.com/plutonhq/pluton/commit/95fe1030a3a5e6261af8db0b4a2bfc6532290803))


### Bug Fixes

* resolves app crash on backup progress parsing ([962d11b](https://github.com/plutonhq/pluton/commit/962d11bf48fe49fe5a476e1d278677d93b344421))
* resolves auto logout issue ([a58f05c](https://github.com/plutonhq/pluton/commit/a58f05c9b70cd2e92b7aa18bad86d29fe5f4f13e))
* resolves broken local storage path for remote machines ([221e571](https://github.com/plutonhq/pluton/commit/221e571cb88fcd1e70f2d7c4ec57c94098cd31c9))
* resolves broken redirect on login page ([1ef076a](https://github.com/plutonhq/pluton/commit/1ef076a41d46ec00ddfe397e7ffc7b3c4399a7a0))
* resolves broken smtp input fields ([b9c05ea](https://github.com/plutonhq/pluton/commit/b9c05ea4518478673a7f5d673086e1fb28011ab1))
* resolves frontend rate-limit error due to frequent pending setup check ([6194d4e](https://github.com/plutonhq/pluton/commit/6194d4e2b5080936f669b79d5dd61aa184ec73eb))
* resolves incorrect serving of cached frontend on new release ([61fc5f8](https://github.com/plutonhq/pluton/commit/61fc5f81bdac4ce6a8b72af84787ae41c1e07e81))
* resolves missing empty storage warning on plan creation ([9a310fd](https://github.com/plutonhq/pluton/commit/9a310fde72d0e1f74aa2578b398273bab12dd944))
* resolves sensitive data logging vulnerability ([30f5b54](https://github.com/plutonhq/pluton/commit/30f5b54b3a54e28ec364d079f04176af8eb4f0a8))


### Dependencies

* rclone version bump ([2dd3598](https://github.com/plutonhq/pluton/commit/2dd3598c98d1a417d57e6757f360f13c6c68d3b7))

## [0.5.4](https://github.com/plutonhq/pluton/compare/pluton-v0.5.3...pluton-v0.5.4) (2026-03-03)


### Bug Fixes

* resolves macOS restore/download issue ([6ba8083](https://github.com/plutonhq/pluton/commit/6ba808376d9f7c7da0903408621fd85154969162))
* resolves minor UI issues ([28ae173](https://github.com/plutonhq/pluton/commit/28ae173a95e4970162c076b7eb780651316762e9))

## [0.5.3](https://github.com/plutonhq/pluton/compare/pluton-v0.5.2...pluton-v0.5.3) (2026-02-22)


### Bug Fixes

* resolves insufficient memory issue . ([0c29177](https://github.com/plutonhq/pluton/commit/0c29177923f7f1bcf5e8f979803586279cf7f522))
* resolves macos keychain issue on install ([1df22be](https://github.com/plutonhq/pluton/commit/1df22be37d83865c42b6f0a6aaf13413d225a764))

## [0.5.2](https://github.com/plutonhq/pluton/compare/pluton-v0.5.1...pluton-v0.5.2) (2026-02-22)


### Bug Fixes

* resolves macOS build issue. ([2b5f9e6](https://github.com/plutonhq/pluton/commit/2b5f9e614eec04a373c74f9c5ef314e24944b1e8))

## [0.5.1](https://github.com/plutonhq/pluton/compare/pluton-v0.5.0...pluton-v0.5.1) (2026-02-22)


### Bug Fixes

* adds missing macOS build. ([342a33c](https://github.com/plutonhq/pluton/commit/342a33c94b60ad1c6afa0e57ef8e5d0f7ee62638))

## [0.5.0](https://github.com/plutonhq/pluton/compare/pluton-v0.4.0...pluton-v0.5.0) (2026-02-21)


### Features

* adds password hashing for harden security ([fed43a2](https://github.com/plutonhq/pluton/commit/fed43a2fe3c7f063a514da11789a409cdba9a53f))
* adds password reset mechanism ([780ced1](https://github.com/plutonhq/pluton/commit/780ced1e9a761cbb4d86ef69c41391a058ba5e21))


### Bug Fixes

* broken ALLOW_FILE_BROWSER config ([ca01522](https://github.com/plutonhq/pluton/commit/ca015222a198cfc1037321b986d577ebf7c2e7c0))
* missing content security policy ([bbb1f2d](https://github.com/plutonhq/pluton/commit/bbb1f2d61df7a23d359d6a077faf0ce68fc048dd))
* Missing device update input validation ([bb9b40a](https://github.com/plutonhq/pluton/commit/bb9b40a16849c4d91307d0dab7c827d816d65154))
* missing security headers ([6e5b153](https://github.com/plutonhq/pluton/commit/6e5b1535e8439961fc1231ad6d3129f5eaef99cf))
* resolves broken global restic and rclone settings. ([42d84c0](https://github.com/plutonhq/pluton/commit/42d84c0fe8379017ab5459ab363d0263ff463af4))
* resolves malicious command execution vulnerability ([2e0fb5f](https://github.com/plutonhq/pluton/commit/2e0fb5fe7e47a5fa623df9fd632fd5a90bfc4102))
* resolves rate limiting issue in the frontend ([efd1af0](https://github.com/plutonhq/pluton/commit/efd1af04affd3288646c3d17e6d3717c850ff1aa))
* various security issues. ([9d96362](https://github.com/plutonhq/pluton/commit/9d96362653a7249b0d45093512ae7f8a77764b92))


### Code Refactoring

* request singing method of agent/server communication ([e7ed295](https://github.com/plutonhq/pluton/commit/e7ed29546d793261bb91fc4c3582ec45f88953dd))

## [0.4.0](https://github.com/plutonhq/pluton/compare/pluton-v0.3.1...pluton-v0.4.0) (2026-02-15)


### Features

* add new remote storage integrations ([fd12166](https://github.com/plutonhq/pluton/commit/fd121665b6558f5aceb89ee262616105ec1f3be7))


### Bug Fixes

* ambiguous storage field labels. ([e3413e8](https://github.com/plutonhq/pluton/commit/e3413e8ecf9aeb79e588f6eb0337a8f3d4f95edb))
* minor ui issues. ([2f90765](https://github.com/plutonhq/pluton/commit/2f90765523938ff0f66b5d5a3e0bba4c5f0bc499))


### Code Refactoring

* remote storage selection ui in storage creation ui. ([a123951](https://github.com/plutonhq/pluton/commit/a1239518f1120c53017179670d5bd127f878f219))

## [0.3.1](https://github.com/plutonhq/pluton/compare/pluton-v0.3.0...pluton-v0.3.1) (2026-02-08)


### Bug Fixes

* download cleaning cron task ([6350866](https://github.com/plutonhq/pluton/commit/6350866a84dad88e46330c3ce7c14c98e7e5460c))
* minor ui issues ([e47c602](https://github.com/plutonhq/pluton/commit/e47c602ed5f42f4a3ac0eb0ed7b333809186e354))


### Code Refactoring

* http polling agent communication instead of mqtt ([f3f7f4e](https://github.com/plutonhq/pluton/commit/f3f7f4e1c9636cfa69eb28bb9b3107468d144058))

## [0.3.0](https://github.com/plutonhq/pluton/compare/pluton-v0.2.2...pluton-v0.3.0) (2026-02-02)


### Features

* add ability to create new storage in Add plan screen. ([301d08f](https://github.com/plutonhq/pluton/commit/301d08fc75bd11d6a2ede9a2e2013dd079432246))
* add caching for snapshot data loading ([ac286fc](https://github.com/plutonhq/pluton/commit/ac286fc654d5e6afc97298131cbafcfdb4d55cf1))


### Bug Fixes

* backup and restore success toast box appears twice. ([cc2a1e6](https://github.com/plutonhq/pluton/commit/cc2a1e6c628ca857c5234f7c13ce3b414d030926))
* broken links in notification emails. ([3a42910](https://github.com/plutonhq/pluton/commit/3a42910ff02590b5239b9597c158a4bc99f05a87))
* inaccessibility of windows keyring due to missing vcredist dependency. ([1b758f9](https://github.com/plutonhq/pluton/commit/1b758f9b2017ebc13e512b1126b9323f0c4bb015))
* incorrect version number in the ui. ([8aa8cea](https://github.com/plutonhq/pluton/commit/8aa8cea6bcdea29bab736f8cd8245b8fb2d22b7b))
* minor ui issues. ([59c1e92](https://github.com/plutonhq/pluton/commit/59c1e921cc84e545c9251d3a58ada13ce77107d0))
* missing database migration. ([8596e10](https://github.com/plutonhq/pluton/commit/8596e10e8a8a45fe10928244aa92767f6c0a2c97))
* plan description could not be updated ([87edc5a](https://github.com/plutonhq/pluton/commit/87edc5ad4cd704fb1916373a0cbbc0a3ba343434))
* resolve incomplete restore process on windows build. ([df303eb](https://github.com/plutonhq/pluton/commit/df303ebd01ede4468cef5e903477e08d0097a601))
* resolve logs not appearing when log viewer is opened. ([75984f7](https://github.com/plutonhq/pluton/commit/75984f77dbbfdf4c507e0f74c7cb47b75baf79d6))
* resolve missing progress display in manual backup ([d80dbb0](https://github.com/plutonhq/pluton/commit/d80dbb05c1cf87042b35185e1f0fbfe1b74db9bb))
* Restore Wizard ui issues. ([791cb2d](https://github.com/plutonhq/pluton/commit/791cb2d07837b19987a277340ba51736bb8acdae))
* unstyled email notifications in desktop installations. ([cc4a807](https://github.com/plutonhq/pluton/commit/cc4a807c68e736f59816901c1bd832f58d658787))
* unstyled notification email issue. ([a28017c](https://github.com/plutonhq/pluton/commit/a28017cbdaa577bbd411283ee24a44e3d9b7f1a6))
* viewing long running backup locks users with rate limit. ([7497df1](https://github.com/plutonhq/pluton/commit/7497df19aeee6d8ef2710bb71e4b8575c6b6668d))


### Code Refactoring

* frontend library css export. ([9cf2dd4](https://github.com/plutonhq/pluton/commit/9cf2dd42c997062c571e5c19a0cbcaa78058a993))

## [0.2.2](https://github.com/plutonhq/pluton/compare/pluton-v0.2.1...pluton-v0.2.2) (2026-01-21)


### Bug Fixes

* broken UI in some instance. ([7c144c2](https://github.com/plutonhq/pluton/commit/7c144c269c84ce4593525969c2332da8a10f120b))
* styling issues. ([94e4196](https://github.com/plutonhq/pluton/commit/94e4196fbd6733817c26e3d9c5fec4134425f104))


### Build System

* bump jsign version ([8318bf7](https://github.com/plutonhq/pluton/commit/8318bf75019831f592f79df3928993ac65d27680))

## [0.2.1](https://github.com/plutonhq/pluton/compare/pluton-v0.2.0...pluton-v0.2.1) (2026-01-05)


### Bug Fixes

* build failure due to missing environment value needed for secrets. ([8f5fed9](https://github.com/plutonhq/pluton/commit/8f5fed9b57047640950e14e0bd0100d9ed0835a7))

## [0.2.0](https://github.com/plutonhq/pluton/compare/pluton-v0.1.0...pluton-v0.2.0) (2026-01-05)


### Features

* sign windows installer ([2396692](https://github.com/plutonhq/pluton/commit/239669261861aefcc943ba1f66d22b85d4205552))

## [0.1.0](https://github.com/plutonhq/pluton/compare/pluton-v0.0.9...pluton-v0.1.0) (2026-01-02)


### Features

* add ability to update backup title and description ([47a919b](https://github.com/plutonhq/pluton/commit/47a919b06eed6ee9d174ca337fb18e91826648fe))
* add description field to plans ([f905b9a](https://github.com/plutonhq/pluton/commit/f905b9a2a213cbc83918d7627de99ff87b76d07c))


### Bug Fixes

* broken data removal functionality on plan deletion. ([02cbd67](https://github.com/plutonhq/pluton/commit/02cbd67db4a5c13d9de0d595419a41b2e905acee))
* duplicate advanced storage option fields. ([00cdbaf](https://github.com/plutonhq/pluton/commit/00cdbaf816a98db1df3ac906659b00d8e021cc79))
* enhance SidePanel full width style & responsiveness ([79bf889](https://github.com/plutonhq/pluton/commit/79bf889003d45c3d21703bb1366e8dd27689806b))
* missing error messages on some input fields. ([78d8bb4](https://github.com/plutonhq/pluton/commit/78d8bb477733ad87cbae949691e02d66d0929c33))
* missing warning in Plan Creation UI for local storage with no path selection. ([95d770e](https://github.com/plutonhq/pluton/commit/95d770efa9cca5ddbef6910e043dae0ca6426261))
* notification toasts being hidden by modal backdrop ([9ac2a61](https://github.com/plutonhq/pluton/commit/9ac2a61470e47bade9ad5ddda79e5809410278f2))
* Small UI Issues ([672be6d](https://github.com/plutonhq/pluton/commit/672be6d8cf2c608697bf011cd7ef9717af4927ab))
* styling issues ([124f5fc](https://github.com/plutonhq/pluton/commit/124f5fc8dc4ed19c8d5f894c0c7847fdef597e9e))
* UI issues ([9d66d09](https://github.com/plutonhq/pluton/commit/9d66d09e5ddb0d28ecae651d73e4b74ded70401d))
* update terminology from "Snapshots" to "Backups" in Plan settings for clarity ([3dab5fa](https://github.com/plutonhq/pluton/commit/3dab5fa0a492c453aa79fc710770ed72ad7893ee))
* update UI elements and improve layout for Plan Creation. ([40ea0b0](https://github.com/plutonhq/pluton/commit/40ea0b003acc86592fbb10cf7cfa5d4c6dd26fa3))
