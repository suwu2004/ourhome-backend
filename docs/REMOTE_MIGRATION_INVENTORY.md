# Supabase 远端迁移历史台账

> 审计快照：2026-12-24。只读核对，不是执行计划。项目：`fhaafhjelthfiitoaqpz`。

## 结论

- 远端 `supabase_migrations.schema_migrations` 记录：**66 条**。
- 当前 Git `main` 分支三个 SQL 目录合计：**56 个文件**（`supabase/migrations` 36 个、`migrations/` 14 个、`database/` 6 个）。
- 46 条远端记录可按文件名找到对应文件，涉及 44 个不同文件；6 条只有候选文件；14 条在当前仓库三个 SQL 目录中未定位。
- 远端历史只返回 version/name 元数据，不含已执行 SQL 正文或校验和。因此“文件名匹配”不等于已证明脚本内容与生产执行时完全相同。
- 当前 `supabase/` 下只有 `migrations/`，没有发现 `supabase/config.toml`。根目录 `README.md` 的“新项目”数据库步骤只有 11 条，不能视为完整生产库重建清单。

## 迁移历史对照表

| 远端版本 | 远端名称 | 对照状态 | 仓库文件 | 备注 |
|---|---|---|---|---|
| 20260719073924 | `ourhome_api_profiles_and_connections` | 疑似对应 | `database/ourhome_connections.sql` | 候选：结构/内容主题匹配，仍需核对历史执行内容 |
| 20260719074042 | `ourhome_search_indexes_and_security` | 疑似对应 | `database/ourhome_search_and_security.sql` | 候选：索引与权限主题匹配，仍需核对历史执行内容 |
| 20260719084638 | `ourhome_runtime_secrets` | 文件名匹配 | `supabase/migrations/20260719084259_ourhome_runtime_secrets.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260719121012 | `sync_cat_vault` | 文件名匹配 | `supabase/migrations/20260719115916_sync_cat_vault.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260719121403 | `index_vault_account_groups` | 文件名匹配 | `supabase/migrations/20260719121339_index_vault_account_groups.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260719125923 | `safe_vault_state_replace` | 文件名匹配 | `supabase/migrations/20260719125821_safe_vault_state_replace.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260722040032 | `home_memos_and_daily_journal` | 疑似对应 | `database/ourhome_home_memos_and_daily_journal.sql` | 候选：对象与字段主题匹配，仍需核对历史执行内容 |
| 20260722041136 | `index_daily_journal_references` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260722041354 | `pause_daily_journal_until_backend_deploy` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260722042142 | `enable_daily_journal_after_backend_deploy` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260722080532 | `add_home_background_settings` | 文件名匹配 | `supabase/migrations/20260722080456_add_home_background_settings.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260726100123 | `add_home_memo_background_setting` | 文件名匹配 | `supabase/migrations/20260726084421_add_home_memo_background_setting.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260726100222 | `add_agentmail_mailbox_audit` | 文件名匹配 | `supabase/migrations/20260726092630_add_agentmail_mailbox_audit.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260726100325 | `index_agentmail_activity_connection` | 文件名匹配 | `supabase/migrations/20260726100308_index_agentmail_activity_connection.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260727104732 | `add_memory_journal` | 文件名匹配 | `supabase/migrations/20260727113500_add_memory_journal.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260727105959 | `add_memory_favorites` | 文件名匹配 | `supabase/migrations/20260727124500_add_memory_favorites.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260730072001 | `create_session_summaries` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260730145324 | `add_phone_calls` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260804085211 | `add_min_reply_chars_setting` | 疑似对应 | `database/ourhome_reply_length.sql` | 较强候选：脚本新增 min_reply_chars 字段 |
| 20260805050031 | `add_shared_reading_phase1` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260805065523 | `add_verified_attachment_summary` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260805072955 | `add_reading_annotations` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260805083134 | `create_theater_rules_library` | 文件名匹配 | `supabase/migrations/20260805083134_create_theater_rules_library.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260805094300 | `extend_shared_reading_companion` | 文件名匹配 | `supabase/migrations/20260805093000_extend_shared_reading_companion.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260805100633 | `lock_shared_reading_workbench_tables` | 文件名匹配 | `supabase/migrations/20260805101500_lock_shared_reading_workbench_tables.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260805105033 | `complete_shared_reading` | 文件名匹配 | `supabase/migrations/20260805183000_complete_shared_reading.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260805131647 | `audit_hardening_20260805` | 疑似对应 | `supabase/migrations/20260805201500_audit_hardening.sql` | 有歧义：此文件名已精确匹配另一条 audit_hardening 记录 |
| 20260805133055 | `audit_hardening` | 文件名匹配 | `supabase/migrations/20260805201500_audit_hardening.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260806140558 | `add_chat_message_model_metadata` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260806154005 | `layered_memory_system` | 文件名匹配 | `supabase/migrations/20260806153000_layered_memory_system.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260806154024 | `harden_layered_memory_trigger` | 文件名匹配 | `supabase/migrations/20260806153100_harden_layered_memory_trigger.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807051815 | `add_hidden_intimacy_flow_state` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260807064729 | `add_session_context_rolling_ledger` | 文件名匹配 | `supabase/migrations/20260807_add_session_context_rolling_ledger.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807100220 | `add_toybox_shared_game_history` | 文件名匹配 | `migrations/20260807_add_toybox_shared_game_history.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807152351 | `api_call_logs` | 文件名匹配 | `supabase/migrations/20260807152000_api_call_logs.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807153708 | `api_call_log_precise_timestamps` | 文件名匹配 | `supabase/migrations/20260807154000_api_call_log_precise_timestamps.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807160428 | `api_call_logs` | 文件名匹配 | `supabase/migrations/20260807152000_api_call_logs.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807160451 | `api_call_log_precise_timestamps` | 文件名匹配 | `supabase/migrations/20260807154000_api_call_log_precise_timestamps.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260807162230 | `api_call_log_purpose` | 文件名匹配 | `supabase/migrations/20260808001000_api_call_log_purpose.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260808035708 | `allow_gomoku_toybox_runs` | 文件名匹配 | `migrations/20260808_allow_gomoku_toybox_runs.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260808072136 | `add_luze_private_room` | 文件名匹配 | `migrations/20260808_add_luze_private_room.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260808082204 | `add_luze_chat_room_access_setting` | 文件名匹配 | `migrations/20260808_add_luze_chat_room_access_setting.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260809024640 | `add_neon_disaster_backup_bridge` | 文件名匹配 | `migrations/20260809_add_neon_disaster_backup_bridge.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260809024858 | `schedule_neon_disaster_backup` | 文件名匹配 | `migrations/20260809_schedule_neon_disaster_backup.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260809140826 | `expand_neon_disaster_backup` | 文件名匹配 | `migrations/20260809_expand_neon_disaster_backup.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260809141205 | `fix_neon_secret_wrapping` | 疑似对应 | `migrations/20260809_add_neon_failover_secret_changes.sql` | 弱候选：仅主题/关键词相近，不得视为已证实 |
| 20260809160417 | `sync_calendar_day_colors` | 文件名匹配 | `migrations/20260809_sync_calendar_day_colors.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260810015023 | `stabilize_neon_secret_wrap_v2` | 文件名匹配 | `migrations/20260810_stabilize_neon_secret_wrap_v2.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260810063730 | `harden_backend_rpc_execution` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260813080240 | `allow_expired_memory_marks` | 文件名匹配 | `supabase/migrations/20260813082000_allow_expired_memory_marks.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260813095317 | `add_rule_apply_scope` | 文件名匹配 | `supabase/migrations/20260813091500_add_rule_apply_scope.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260814025347 | `prune_cron_run_details` | 文件名匹配 | `supabase/migrations/20260814030000_prune_cron_run_details.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260814035424 | `add_lorebook_library` | 文件名匹配 | `supabase/migrations/20260814035424_add_lorebook_library.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260814040113 | `index_lorebook_target_book` | 文件名匹配 | `supabase/migrations/20260814040113_index_lorebook_target_book.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260814040353 | `expand_neon_backup_lorebooks` | 文件名匹配 | `supabase/migrations/20260814040353_expand_neon_backup_lorebooks.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260816164407 | `add_drawing_room_service` | 文件名匹配 | `migrations/20260817_add_drawing_room_service.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20260903161027 | `add_memory_retrieval_rank` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20260908150739 | `add_theater_reasoning_content` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20261105093423 | `atomic_daily_assistant_whisper_limit` | 当前仓库未定位 | — | 未在 supabase/migrations、migrations、database 三个目录发现对应 SQL 文件 |
| 20261201004138 | `memory_confirmation_count` | 文件名匹配 | `supabase/migrations/20261201120000_memory_confirmation_count.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261208002218 | `harden_memory_rank_search_path` | 文件名匹配 | `supabase/migrations/20261208100000_harden_memory_rank_search_path.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261208003856 | `preserve_unfinished_working_memory` | 文件名匹配 | `supabase/migrations/20261208120000_preserve_unfinished_working_memory.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261211050723 | `tighten_working_memory_lifecycle` | 文件名匹配 | `supabase/migrations/20261211130000_tighten_working_memory_lifecycle.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261211050936 | `archive_aged_oneoff_context` | 文件名匹配 | `supabase/migrations/20261211140000_archive_aged_oneoff_context.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261211051055 | `archive_stale_context_batch_two` | 文件名匹配 | `supabase/migrations/20261211150000_archive_stale_context_batch_two.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |
| 20261212132742 | `add_luze_farm` | 文件名匹配 | `migrations/20261212_add_luze_farm.sql` | 只按文件名对应，未证明文件内容与当时实际执行 SQL 完全一致 |

## 需要特别注意的历史歧义

1. `api_call_logs` 远端有两条不同版本记录（`20260807152351`、`20260807160428`），当前只找到一份文件：`supabase/migrations/20260807152000_api_call_logs.sql`。
2. `api_call_log_precise_timestamps` 远端也有两条不同版本记录（`20260807153708`、`20260807160451`），当前只找到一份文件：`supabase/migrations/20260807154000_api_call_log_precise_timestamps.sql`。
3. `audit_hardening_20260805` 和 `audit_hardening` 两条远端记录都可能指向 `supabase/migrations/20260805201500_audit_hardening.sql`；该关系尚未证实。
4. `fix_neon_secret_wrapping` 的候选文件只在主题上接近，必须按“未确认”处理。

## 14 条当前未定位记录

- `20260722041136_index_daily_journal_references`
- `20260722041354_pause_daily_journal_until_backend_deploy`
- `20260722042142_enable_daily_journal_after_backend_deploy`
- `20260730072001_create_session_summaries`
- `20260730145324_add_phone_calls`
- `20260805050031_add_shared_reading_phase1`
- `20260805065523_add_verified_attachment_summary`
- `20260805072955_add_reading_annotations`
- `20260806140558_add_chat_message_model_metadata`
- `20260807051815_add_hidden_intimacy_flow_state`
- `20260810063730_harden_backend_rpc_execution`
- `20260903161027_add_memory_retrieval_rank`
- `20260908150739_add_theater_reasoning_content`
- `20261105093423_atomic_daily_assistant_whisper_limit`

## 安全处理原则

- **不要**根据本表给生产库执行 `db push`、`migration up`、`migration repair`，也不要重新运行任何历史 SQL。
- **不要**为未定位记录创建空白占位 SQL 文件。占位文件会制造“历史已被源码恢复”的假象。
- 在恢复历史源文件前，先从 Git 历史、旧分支、PR/部署产物或可靠备份找回真实 SQL，再逐条确认执行时间、对象定义和远端结构。
- 后续新迁移统一放入 `supabase/migrations/`，通过 Supabase CLI 的 `supabase migration new <name>` 创建，再本地验证、审查和提交。
- 在执行任何远端迁移前，先补齐 `supabase/config.toml` / 项目链接配置，并让本地迁移版本与远端历史对照结果明确；此步骤尚未完成。
- `migrations/` 与 `database/` 里的历史脚本先保留为归档，不要批量移动或改名。移动旧文件也不能改变远端已经记录的 migration version。

## 本次变更范围

仅新增本台账并在 README 中加入提醒和链接。未修改 SQL 文件，未执行 SQL、迁移修复、RLS 变更或任何用户数据操作。
