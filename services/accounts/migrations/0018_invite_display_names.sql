-- Only newly issued personal invitations carry a name into registration.
ALTER TABLE invites ADD COLUMN registration_display_name TEXT
  CHECK (registration_display_name IS NULL OR (max_uses = 1 AND length(registration_display_name) BETWEEN 1 AND 60));

-- Copy existing account names where the invitation identifies exactly one user.
-- A zero timestamp keeps invitations without original metadata marked as historical.
INSERT INTO admin_invite_metadata(invite_hash, label, created_at, created_by)
SELECT invite_hash, TRIM(MAX(display_name)), 0, 'migration:invite-display-name'
FROM users
GROUP BY invite_hash
HAVING COUNT(*) = 1 AND NULLIF(TRIM(MAX(display_name)), '') IS NOT NULL
ON CONFLICT(invite_hash) DO UPDATE SET label = excluded.label
WHERE admin_invite_metadata.label <> excluded.label;
