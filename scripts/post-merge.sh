#!/bin/bash
set -e
npm install
# drizzle-kit push prompts when adding a unique constraint to a table that
# already contains rows (e.g. pending_attributions_session_id_unique). The
# safe default is the first option ("No, add the constraint without
# truncating the table"); piping a newline accepts it non-interactively
# so post-merge setup never hangs on the prompt.
printf '\n' | npm run db:push
