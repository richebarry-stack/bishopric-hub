-- A phone number a hub admin typed in for a ward member (the LCR sync owns phone and
-- never touches these). phone_kept_over is the LCR number an admin chose to keep the hub
-- number over, so that choice isn't asked again until LCR's number changes.
ALTER TABLE ward_members ADD COLUMN manual_phone TEXT;
ALTER TABLE ward_members ADD COLUMN phone_kept_over TEXT;
