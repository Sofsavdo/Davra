-- CreateIndex
CREATE INDEX "users_signup_src_status_idx" ON "users"("signup_src", "status");

-- CreateIndex
CREATE INDEX "users_signup_ref_user_id_idx" ON "users"("signup_ref_user_id");

-- CreateIndex
CREATE INDEX "quiz_answers_user_id_created_at_idx" ON "quiz_answers"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "quiz_answers_created_at_idx" ON "quiz_answers"("created_at");

-- CreateIndex
CREATE INDEX "data_requests_user_id_idx" ON "data_requests"("user_id");

-- CreateIndex
CREATE INDEX "channel_subscriptions_user_id_idx" ON "channel_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "duel_plays_user_id_idx" ON "duel_plays"("user_id");

-- CreateIndex
CREATE INDEX "league_members_user_id_idx" ON "league_members"("user_id");

-- CreateIndex
CREATE INDEX "league_results_user_id_idx" ON "league_results"("user_id");

-- CreateIndex
CREATE INDEX "group_challenges_creator_id_idx" ON "group_challenges"("creator_id");

-- CreateIndex
CREATE INDEX "group_challenge_members_user_id_idx" ON "group_challenge_members"("user_id");

-- CreateIndex
CREATE INDEX "rooms_owner_id_idx" ON "rooms"("owner_id");

-- CreateIndex
CREATE INDEX "room_members_user_id_idx" ON "room_members"("user_id");

-- CreateIndex
CREATE INDEX "prediction_picks_user_id_idx" ON "prediction_picks"("user_id");

