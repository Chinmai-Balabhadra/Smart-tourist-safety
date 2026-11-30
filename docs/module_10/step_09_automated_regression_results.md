# Step 10.9 — Complete Automated Regression Results

All automated checks ran after the final application code edit (`9e38df0` / `e3a78e6`):

- **Backend (`pytest backend\tests -v`):** **80 passed, 0 failed, 0 skipped** in `20.41s` (1 non-blocking `FutureWarning` from `sentence-transformers` `get_sentence_embedding_dimension`).
- **Frontend (`npm.cmd test`):** **26 passed, 0 failed, 0 skipped** in `939.90 ms`.
- **Total Automated Tests:** **106 passed, 0 failed**.
- **Frontend Production Build (`npm.cmd run build`):** Passed (`288` modules transformed, built in `6.55s`).
- **Database Migrations:** `alembic current` = `0008_add_notifications (head)`; `alembic check` = `No new upgrade operations detected.`
- **Python Dependencies:** `pip check` = `No broken requirements found.`
