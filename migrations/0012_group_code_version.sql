-- Lets a group's leader replace a leaked join code. The code is derived from the group id and this
-- number, so it is still never stored. No personal data is added.
ALTER TABLE group_ ADD COLUMN code_version INTEGER NOT NULL DEFAULT 0;
